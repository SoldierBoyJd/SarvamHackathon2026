import base64
import hashlib
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import AfterValidator, Field
from sqlalchemy import select, update

from .auth import Auth, Rename
from .core import DB, Input, Label, check, now
from .families import PageLimit, PageOffset, permit
from .models import Audit, Device, Package, Session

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
