"""Account discovery, expiring home passes and family approval."""

import secrets
from datetime import timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import Field
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from .auth import Auth, account, digest, username_ok
from .core import DB, Input, Label, check, now
from .families import Target, cancel, invite, member_ids, permit
from .models import Audit, Family, HomeLink, Invite, JoinRequest, Member, User
from .rate import check_rate

router = APIRouter(prefix="/sharing")


class Identity(Input):
    username: str = Field(min_length=3, max_length=24)
    discoverable: bool
    by_email: bool


class Address(Input):
    address: str = Field(min_length=3, max_length=254)


class Options(Input):
    reusable: Literal[False] = False
    replace: UUID | None = None


class Secret(Input):
    secret: str = Field(pattern=r"^(?:[0-9]{6}|[A-Za-z0-9_-]{43})$")


class Application(Input):
    proof: str = Field(min_length=64, max_length=64)
    relationship: Label


@router.patch("/identity")
async def identity(body: Identity, db: DB, s: Auth):
    user = await db.get(User, s.user_id, with_for_update=True)
    handle = body.username.lower()
    check(username_ok(handle), 422, "invalid_username")
    check(not body.by_email or user.email_lookup, 409, "unconfirmed_email")
    user.username = handle
    user.discoverable = body.discoverable
    user.by_email = body.by_email
    await db.flush()
    return account(user)


@router.post("/homes/{fid}/direct")
async def direct(fid: UUID, body: Address, db: DB, s: Auth):
    await permit(db, fid, s.user_id, "administrator", True)
    check(await check_rate(("direct", s.user_id), 20, 900), 429, "rate_limit")
    address = body.address.lower().removeprefix("@")
    email = "@" in address
    if email:
        key = digest("email:" + address)
        users = (
            await db.scalars(
                select(User.id).where(User.email_lookup == key, User.by_email.is_(True)).limit(2)
            )
        ).all()
        uid = users[0] if len(users) == 1 else None
    else:
        check(username_ok(address), 422, "invalid_username")
        uid = await db.scalar(
            select(User.id).where(User.username == address, User.discoverable.is_(True))
        )
        check(uid, 404, "unavailable")
    if uid and not await db.get(Member, (fid, uid)):
        existing = await db.scalar(
            select(Invite.id).where(
                Invite.family_id == fid,
                Invite.recipient == uid,
                Invite.address_hash == (key if email else None),
                Invite.state == "pending",
                Invite.expires > now(),
            )
        )
        if not existing:
            item = await invite(fid, Target(recipient=uid), db, s)
            if email:
                item.address_hash = key
    elif not email:
        check(False, 409, "already_joined")
    return True


# Never list matching email invitations in manage. Revoke by the original
# address with the same response even if no account opted in.
@router.post("/homes/{fid}/cancel-email")
async def cancel_email(fid: UUID, body: Address, db: DB, s: Auth):
    await permit(db, fid, s.user_id, "administrator", True)
    check(await check_rate(("cancel-email", s.user_id), 20, 900), 429, "rate_limit")
    recipients = await db.scalars(
        update(Invite)
        .where(
            Invite.family_id == fid,
            Invite.state == "pending",
            Invite.address_hash == digest("email:" + body.address.lower()),
        )
        .values(state="revoke")
        .returning(Invite.recipient)
    )
    db.info.setdefault("home_updates", set()).update(recipients)
    return True


@router.post("/homes/{fid}/links", status_code=201)
async def create_link(fid: UUID, body: Options, db: DB, s: Auth):
    await permit(db, fid, s.user_id, "administrator", True)
    check(await check_rate(("issue", s.user_id), 20, 900), 429, "rate_limit")
    old = None
    if body.replace:
        old = await db.get(HomeLink, body.replace)
        check(old and old.family_id == fid, 404, "not_found")
        active(old)
    expires = now() + timedelta(hours=24)
    await db.execute(
        update(HomeLink)
        .where(HomeLink.code_hash.is_not(None), HomeLink.expires <= now())
        .values(code_hash=None)
    )
    for _ in range(12):
        code = f"{secrets.randbelow(1000000):06d}"
        token = secrets.token_urlsafe(32)
        lid = await db.scalar(
            insert(HomeLink)
            .values(
                family_id=fid,
                issuer=s.user_id,
                expires=expires,
                reusable=body.reusable,
                code_hash=digest("code:" + code),
                token_hash=digest("link:" + token),
            )
            .on_conflict_do_nothing()
            .returning(HomeLink.id)
        )
        if lid:
            # Keep the old code reserved until a distinct replacement exists.
            if old:
                await close_link(db, old, s)
            db.add(Audit(actor=s.user_id, action="link.create", target=lid))
            return {
                "id": lid,
                "code": code,
                "token": token,
                "expires": expires,
                "reusable": body.reusable,
            }
    check(False, 503, "try_again")


# Only "active" accepts the shared credentials. The remaining live states let
# the first visitor finish signing in, submit once and await admin review.
LIVE_LINKS = ("active", "reserved", "opened", "requested")


def active(link):
    check(link and link.state in LIVE_LINKS and link.expires > now(), 410, "closed")


def proof(link, s):
    return digest(f"request:{link.token_hash}:{s.user_id}:{s.id}")


class LinkSecret(Input):
    secret: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


def unused():
    # Older versions left submitted requests and reusable links active.
    return ~select(JoinRequest.id).where(JoinRequest.link_id == HomeLink.id).exists()


@router.post("/open")
async def open_invitation(body: LinkSecret, request: Request, db: DB):
    # The browser posts the URL fragment. A plain GET from a link preview has
    # no fragment. No family data or short-code lookup is exposed to guests.
    ip = request.client.host if request.client else "unknown"
    check(await check_rate(("open-link", ip), 60, 900), 429, "rate_limit")
    receipt = secrets.token_urlsafe(32)
    claimed = await db.scalar(
        update(HomeLink)
        .where(
            HomeLink.token_hash == digest("link:" + body.secret),
            HomeLink.state == "active",
            HomeLink.expires > now(),
            unused(),
        )
        .values(state="reserved", reusable=False, token_hash=digest("receipt:" + receipt))
        .returning(HomeLink.id)
        .execution_options(synchronize_session=False)
    )
    check(claimed, 410, "closed")
    return {"receipt": receipt}


@router.post("/preview")
async def preview(body: Secret, request: Request, db: DB, s: Auth):
    ip = request.client.host if request.client else "unknown"
    check(await check_rate(("lookup-ip", ip), 60, 900), 429, "rate_limit")
    if len(body.secret) == 6:
        check(await check_rate(("lookup", s.user_id), 5, 900), 429, "rate_limit")
        condition = (HomeLink.state == "active") & (
            HomeLink.code_hash == digest("code:" + body.secret)
        )
    else:
        condition = (
            (HomeLink.state == "active") & (HomeLink.token_hash == digest("link:" + body.secret))
        ) | (
            (HomeLink.state == "reserved")
            & (HomeLink.token_hash == digest("receipt:" + body.secret))
        )
    link = await db.scalar(select(HomeLink).where(condition, unused()).with_for_update())
    active(link)
    family = await permit(db, link.family_id, link.issuer, "administrator")
    check(not await db.get(Member, (family.id, s.user_id)), 409, "already_joined")
    # Keep the six digits reserved until expiry. Rotate the token so that no
    # earlier preview or sign-in receipt can be used to submit a request.
    link.state = "opened"
    link.reusable = False
    link.token_hash = digest("opened:" + secrets.token_urlsafe(32))
    issuer = await db.get(User, link.issuer)
    return {
        "id": link.id,
        "family_name": family.name,
        "inviter": issuer.name or "Family administrator",
        "proof": proof(link, s),
        "expires": link.expires,
    }


@router.post("/links/{lid}/request", status_code=201)
async def apply(lid: UUID, body: Application, db: DB, s: Auth):
    link = await db.get(HomeLink, lid)
    active(link)
    check(link.state == "opened", 410, "closed")
    check(secrets.compare_digest(body.proof.encode(), proof(link, s).encode()))
    fid = link.family_id
    await permit(db, fid, link.issuer, "administrator", True)
    await db.refresh(link, with_for_update=True)
    active(link)
    check(link.state == "opened", 410, "closed")
    check(not await db.get(Member, (fid, s.user_id)), 409, "already_joined")
    previous = await db.scalar(
        select(JoinRequest.id)
        .join(HomeLink)
        .where(
            HomeLink.family_id == fid,
            HomeLink.expires > now(),
            HomeLink.state.in_(LIVE_LINKS),
            JoinRequest.applicant == s.user_id,
            JoinRequest.state == "pending",
        )
    )
    check(not previous, 409, "already_requested")
    link.state = "requested"
    item = JoinRequest(link_id=lid, applicant=s.user_id, relationship=body.relationship)
    db.add(item)
    await db.flush()
    admins = await db.scalars(
        select(Member.user_id).where(
            Member.family_id == fid, Member.role.in_(["owner", "administrator"])
        )
    )
    db.info.setdefault("home_updates", set()).update(admins)
    db.add(Audit(actor=s.user_id, action="join.request", target=item.id))
    return {"id": item.id}


@router.get("/requests")
async def my_requests(db: DB, s: Auth):
    rows = await db.execute(
        select(JoinRequest, HomeLink, Family.name)
        .join(HomeLink, JoinRequest.link_id == HomeLink.id)
        .join(Family, Family.id == HomeLink.family_id)
        .where(JoinRequest.applicant == s.user_id)
        .order_by(JoinRequest.created_at.desc())
        .limit(50)
    )
    result = []
    for item, link, name in rows:
        state = item.state
        if state == "pending" and (link.state not in LIVE_LINKS or link.expires <= now()):
            state = "closed"
        result.append(
            {
                "id": item.id,
                "family_name": name,
                "state": state,
                "family_id": link.family_id if state == "approved" else None,
            }
        )
    return result


@router.get("/homes/{fid}/manage")
async def manage(fid: UUID, db: DB, s: Auth):
    await permit(db, fid, s.user_id, "administrator")
    valid = (HomeLink.family_id == fid, HomeLink.state.in_(LIVE_LINKS), HomeLink.expires > now())
    links = await db.scalars(select(HomeLink).where(*valid).order_by(HomeLink.created_at.desc()))
    pending = await db.execute(
        select(JoinRequest, User)
        .join(HomeLink, JoinRequest.link_id == HomeLink.id)
        .join(User, User.id == JoinRequest.applicant)
        .where(*valid, JoinRequest.state == "pending")
        .order_by(JoinRequest.created_at)
    )
    sent = await db.scalars(
        select(Invite)
        .where(
            Invite.family_id == fid,
            Invite.address_hash.is_(None),
            Invite.state == "pending",
            Invite.expires > now(),
        )
        .order_by(Invite.created_at.desc())
    )
    return {
        "links": [
            {
                "id": l.id,
                "reusable": False,
                "opened": l.state != "active",
                "expires": l.expires,
                "created": l.created_at,
            }
            for l in links
        ],
        "requests": [
            {"id": r.id, "name": u.name, "username": u.username, "relationship": r.relationship}
            for r, u in pending
        ],
        "direct": [{"id": i.id, "expires": i.expires, "created": i.created_at} for i in sent],
    }


async def close_link(db, link, s):
    link.state = "revoked"
    applicants = await db.scalars(
        select(JoinRequest.applicant).where(
            JoinRequest.link_id == link.id, JoinRequest.state == "pending"
        )
    )
    db.info.setdefault("home_updates", set()).update(applicants)
    db.add(Audit(actor=s.user_id, action="link.revoke", target=link.id))


@router.post("/links/{lid}/revoke")
async def revoke(lid: UUID, db: DB, s: Auth):
    fid = await db.scalar(select(HomeLink.family_id).where(HomeLink.id == lid))
    check(fid, 404, "not_found")
    await permit(db, fid, s.user_id, "administrator", True)
    link = await db.get(HomeLink, lid)
    active(link)
    await close_link(db, link, s)
    return True


@router.post("/requests/{rid}/{decision}")
async def decide(rid: UUID, decision: Literal["approve", "decline"], db: DB, s: Auth):
    fid = await db.scalar(select(HomeLink.family_id).join(JoinRequest).where(JoinRequest.id == rid))
    check(fid, 404, "not_found")
    await permit(db, fid, s.user_id, "administrator", True)
    item = await db.get(JoinRequest, rid)
    link = await db.get(HomeLink, item.link_id)
    active(link)
    check(item.state == "pending", 409, "closed")
    uid = item.applicant
    if decision == "approve":
        await permit(db, fid, link.issuer, "administrator")
        check(not await db.get(Member, (fid, uid)), 409, "already_joined")
        db.add(Member(family_id=fid, user_id=uid, role="member", relationship=item.relationship))
        await cancel(db, fid, uid)
    link.state = "used" if decision == "approve" else "declined"
    item.state = "approved" if decision == "approve" else "declined"
    if decision == "approve":
        db.info.setdefault("home_updates", set()).update(await member_ids(db, fid))
    db.info.setdefault("home_updates", set()).add(uid)
    db.add(Audit(actor=s.user_id, action="join." + decision, target=rid))
    return True
