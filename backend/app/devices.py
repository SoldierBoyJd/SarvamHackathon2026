import base64
import hashlib
import json
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import AfterValidator, Field
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from .auth import Auth, Rename
from .core import DB, Input, Label, check, now
from .families import PageLimit, PageOffset, permit
from .models import Audit, Device, FamilyKeyBox, Member, Package, PushSubscription, Session

router = APIRouter()


def canonical(value):
    data = base64.b64decode(value, validate=True)
    if len(data) < 32 or base64.b64encode(data).decode() != value:
        raise ValueError("invalid binary")
    return value


Binary = Annotated[str, Field(max_length=90000), AfterValidator(canonical)]


class Envelope(Input):
    protocol: Literal["mls10"]
    ciphertext: Binary


class Registration(Rename):
    platform: Label
    public_identity: Annotated[
        str,
        Field(min_length=44, max_length=44, pattern=r"^[A-Za-z0-9+/]{43}=$"),
        AfterValidator(canonical),
    ]


class Public(Registration):
    id: UUID
    user_id: UUID


class KeyPackage(Input):
    protocol: Literal["mls10"]
    data: Binary


def bound(s):
    check(s.device_id, 403, "register_device")
    return s.device_id


@router.post("/devices/register", status_code=201)
async def register(body: Registration, s: Auth, db: DB) -> Public:
    locked = await db.get(Session, s.id, with_for_update=True, populate_existing=True)
    check(not locked.device_id and not locked.revoked, 409, "already_bound")
    device = Device(user_id=s.user_id, **body.model_dump())
    db.add(device)
    await db.flush()
    s.device_id = device.id
    db.add(Audit(actor=s.user_id, action="register", target=device.id))
    return device


@router.get("/devices/current")
async def current_device(s: Auth, db: DB) -> Public | None:
    if not s.device_id:
        return None
    device = await db.get(Device, s.device_id)
    check(device and device.user_id == s.user_id and not device.revoked_at, 401, "revoked")
    return device


@router.get("/devices")
async def devices(
    s: Auth, db: DB, limit: PageLimit = 50, offset: PageOffset = 0
) -> list[Public]:
    return (
        await db.scalars(
            select(Device)
            .where(Device.user_id == s.user_id, Device.revoked_at.is_(None))
            .order_by(Device.created_at, Device.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()


@router.get("/families/{fid}/devices/{uid}")
async def directory(
    fid: UUID,
    uid: UUID,
    s: Auth,
    db: DB,
    limit: PageLimit = 50,
    offset: PageOffset = 0,
) -> list[Public]:
    bound(s)
    await permit(db, fid, s.user_id)
    await permit(db, fid, uid)
    return (
        await db.scalars(
            select(Device)
            .where(Device.user_id == uid, Device.revoked_at.is_(None))
            .order_by(Device.created_at, Device.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()


@router.patch("/devices/{did}")
async def rename(did: UUID, body: Rename, s: Auth, db: DB) -> Public:
    check(bound(s) == did)
    d = await db.get(Device, did)
    d.name = body.name
    return d


@router.post("/devices/{did}/revoke")
async def revoke(did: UUID, s: Auth, db: DB) -> bool:
    device = await db.get(Device, did, with_for_update=True)
    check(device and device.user_id == s.user_id, 404, "not_found")
    device.revoked_at = now()
    db.info["disconnect"] = {"device": did}
    await db.execute(delete(PushSubscription).where(PushSubscription.device_id == did))
    await db.execute(update(Session).where(Session.device_id == did).values(revoked=True))
    db.add(Audit(actor=s.user_id, action="revoke_device", target=did))
    return True


@router.post("/devices/{did}/key-packages")
async def publish(did: UUID, body: KeyPackage, s: Auth, db: DB) -> bool:
    check(bound(s) == did)
    db.add(
        Package(
            device_id=did,
            data=body.data,
            fingerprint=hashlib.sha256(body.data.encode()).hexdigest(),
        )
    )
    return True


@router.post("/families/{fid}/devices/{did}/claim")
async def claim(fid: UUID, did: UUID, s: Auth, db: DB) -> KeyPackage:
    bound(s)
    await permit(db, fid, s.user_id)
    device = await db.get(Device, did, with_for_update=True)
    check(device and not device.revoked_at, 404, "not_found")
    await permit(db, fid, device.user_id)
    pkg = await db.scalar(
        select(Package)
        .where(Package.device_id == did, Package.consumed.is_(False))
        .with_for_update()
        .limit(1)
    )
    check(pkg, 404, "empty")
    pkg.consumed = True
    return KeyPackage(protocol="mls10", data=pkg.data)


def validate_public_jwk(value: str) -> str:
    try:
        parsed = json.loads(value)
    except ValueError as exc:
        raise ValueError("invalid jwk") from exc
    if (
        not isinstance(parsed, dict)
        or parsed.get("kty") != "EC"
        or parsed.get("crv") != "P-256"
        or not isinstance(parsed.get("x"), str)
        or not isinstance(parsed.get("y"), str)
        or "d" in parsed
        or set(parsed.keys()) - {"kty", "crv", "x", "y", "ext", "key_ops"}
    ):
        raise ValueError("only public P-256 JWK allowed")
    return json.dumps(
        {"kty": "EC", "crv": "P-256", "x": parsed["x"], "y": parsed["y"]},
        separators=(",", ":"),
    )


PublicJwk = Annotated[str, Field(min_length=32, max_length=512), AfterValidator(validate_public_jwk)]
KeyId = Annotated[str, Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")]


class EncKeyUpload(Input):
    enc_public_key: PublicJwk


class KeyBoxUpload(Input):
    device_id: UUID
    key_id: KeyId
    sender_pub_jwk: PublicJwk
    wrapped_key: Annotated[str, Field(min_length=32, max_length=1024), AfterValidator(canonical)]


class KeyBoxBatch(Input):
    boxes: list[KeyBoxUpload] = Field(min_length=1, max_length=100)


class DeviceEncPublic(Input):
    id: UUID
    user_id: UUID
    enc_public_key: str


class KeyBoxOut(Input):
    key_id: str
    sender_device_id: UUID
    sender_pub_jwk: str
    wrapped_key: str


class ExistingKeyPair(Input):
    device_id: UUID
    key_id: str


class KeyExchangeState(Input):
    devices: list[DeviceEncPublic]
    boxes: list[KeyBoxOut]
    existing: list[ExistingKeyPair]


@router.post("/devices/{did}/encryption-key")
async def publish_enc_key(did: UUID, body: EncKeyUpload, s: Auth, db: DB) -> bool:
    check(bound(s) == did)
    device = await db.get(Device, did)
    check(device and not device.revoked_at, 404, "not_found")
    previous = device.enc_public_key
    changed = previous != body.enc_public_key
    device.enc_public_key = body.enc_public_key
    if changed:
        # Boxes encrypted to a replaced browser identity cannot be opened
        # by the new identity. Let authorized peers republish them.
        if previous:
            await db.execute(delete(FamilyKeyBox).where(FamilyKeyBox.device_id == did))
        fids = (
            await db.scalars(select(Member.family_id).where(Member.user_id == s.user_id))
        ).all()
        if fids:
            peers_ids = set(
                (
                    await db.scalars(select(Member.user_id).where(Member.family_id.in_(fids)))
                ).all()
            )
            # Include the same account's other signed-in devices.
            if peers_ids:
                db.info.setdefault("key_updates", set()).update(peers_ids)
    return True


@router.get("/families/{fid}/key-exchange")
async def key_exchange(fid: UUID, s: Auth, db: DB) -> KeyExchangeState:
    did = bound(s)
    await permit(db, fid, s.user_id)
    dev_rows = (
        await db.execute(
            select(Device.id, Device.user_id, Device.enc_public_key)
            .join(Member, Member.user_id == Device.user_id)
            .where(
                Member.family_id == fid,
                Device.revoked_at.is_(None),
                Device.enc_public_key.is_not(None),
            )
        )
    ).all()
    box_rows = (
        await db.scalars(
            select(FamilyKeyBox).where(
                FamilyKeyBox.family_id == fid, FamilyKeyBox.device_id == did
            )
        )
    ).all()
    existing_rows = (
        await db.execute(
            select(FamilyKeyBox.device_id, FamilyKeyBox.key_id).where(
                FamilyKeyBox.family_id == fid
            )
        )
    ).all()
    return KeyExchangeState(
        devices=[
            DeviceEncPublic(id=r.id, user_id=r.user_id, enc_public_key=r.enc_public_key)
            for r in dev_rows
        ],
        boxes=[
            KeyBoxOut(
                key_id=b.key_id,
                sender_device_id=b.sender_device_id,
                sender_pub_jwk=b.sender_pub_jwk,
                wrapped_key=b.wrapped_key,
            )
            for b in box_rows
        ],
        existing=[ExistingKeyPair(device_id=d, key_id=k) for d, k in existing_rows],
    )


@router.post("/families/{fid}/key-boxes")
async def upload_key_boxes(fid: UUID, body: KeyBoxBatch, s: Auth, db: DB) -> int:
    sender_did = bound(s)
    await permit(db, fid, s.user_id)
    target_ids = {box.device_id for box in body.boxes}
    allowed_devices = dict(
        (
            await db.execute(
                select(Device.id, Device.user_id)
                .join(Member, Member.user_id == Device.user_id)
                .where(
                    Member.family_id == fid,
                    Device.id.in_(target_ids),
                    Device.revoked_at.is_(None),
                )
            )
        ).all()
    )
    check(len(allowed_devices) == len(target_ids), 403, "invalid_device")
    inserted = 0
    notify_users: set[UUID] = set()
    for box in body.boxes:
        stmt = (
            insert(FamilyKeyBox)
            .values(
                family_id=fid,
                device_id=box.device_id,
                sender_device_id=sender_did,
                key_id=box.key_id,
                sender_pub_jwk=box.sender_pub_jwk,
                wrapped_key=box.wrapped_key,
            )
            .on_conflict_do_nothing(index_elements=["family_id", "device_id", "key_id"])
        )
        res = await db.execute(stmt)
        if res.rowcount:
            inserted += res.rowcount
            notify_users.add(allowed_devices[box.device_id])
    if notify_users:
        db.info.setdefault("key_updates", set()).update(notify_users)
    return inserted
