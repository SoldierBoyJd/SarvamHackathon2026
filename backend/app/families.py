from datetime import datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Query
from sqlalchemy import delete, select, update

from .auth import Auth, Profile, Rename
from .cache import cache_delete, cache_get, cache_set
from .core import DB, Input, Label, check, now
from .models import (
    Answer,
    Attachment,
    Audit,
    Call,
    CallSeat,
    Conversation,
    Delivery,
    Device,
    Entry,
    Family,
    FamilyKeyBox,
    HomeLink,
    Invite,
    JoinRequest,
    Link,
    Member,
    Message,
    Operation,
    Revision,
    User,
)

router = APIRouter()
Role = Literal["owner", "administrator", "member"]
PageLimit = Annotated[int, Query(ge=1, le=100)]
PageOffset = Annotated[int, Query(ge=0)]


class Membership(Profile):
    role: Role
    relationship: str | None


class Target(Input):
    recipient: UUID


class Invitation(Target):
    id: UUID
    family_id: UUID
    state: str
    expires: datetime


class InboxInvitation(Invitation):
    family_name: str


class Change(Input):
    role: Role


class Relationship(Input):
    relationship: Label | None


async def member_ids(db, fid):
    return set(await db.scalars(select(Member.user_id).where(Member.family_id == fid)))


async def permit(db, fid, uid, level="member", lock=False):
    family = await db.get(Family, fid, with_for_update=True if lock else None)
    m = await db.get(Member, (fid, uid))
    check(family and m, 404, "not_found")
    check(
        m.role
        in {
            "owner": {"owner"},
            "administrator": {"administrator", "owner"},
            "member": {"owner", "administrator", "member"},
        }[level]
    )
    return family


@router.post("/families", status_code=201)
async def create(body: Rename, db: DB, s: Auth) -> Profile:
    family = Family(name=body.name)
    db.add(family)
    await db.flush()
    db.add(Member(family_id=family.id, user_id=s.user_id, role="owner"))
    return family


@router.get("/families")
async def families(db: DB, s: Auth, limit: PageLimit = 50, offset: PageOffset = 0) -> list[Profile]:
    return (
        await db.scalars(
            select(Family)
            .join(Member)
            .where(Member.user_id == s.user_id)
            .order_by(Family.created_at, Family.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()


@router.get("/families/{fid}")
async def get(fid: UUID, db: DB, s: Auth) -> Profile:
    family = await permit(db, fid, s.user_id)
    key = f"family:{fid}:meta"
    cached = await cache_get(key)
    if cached is not None:
        return Profile(id=UUID(cached["id"]), name=cached["name"])
    await cache_set(key, {"id": str(family.id), "name": family.name}, ttl_seconds=60)
    return family


@router.patch("/families/{fid}")
async def rename(fid: UUID, body: Rename, db: DB, s: Auth) -> Profile:
    f = await permit(db, fid, s.user_id, "administrator", True)
    f.name = body.name
    db.info["directory_updates"] = await member_ids(db, fid)
    await cache_delete(f"family:{fid}:meta")
    return f


@router.delete("/families/{fid}")
async def delete_family(fid: UUID, db: DB, s: Auth, tasks: BackgroundTasks) -> bool:
    family = await permit(db, fid, s.user_id, "owner", True)
    db.info["directory_updates"] = await member_ids(db, fid)
    db.info["disconnect"] = {"family": fid}
    # Delete dependents first, in the same transaction as the home. Accounts,
    # devices, audit history and any other families remain independent.
    passes = select(HomeLink.id).where(HomeLink.family_id == fid)
    applicants = await db.scalars(
        delete(JoinRequest).where(JoinRequest.link_id.in_(passes)).returning(JoinRequest.applicant)
    )
    recipients = await db.scalars(
        delete(Invite).where(Invite.family_id == fid).returning(Invite.recipient)
    )
    db.info["home_updates"] = set(applicants) | set(recipients)
    await db.execute(delete(HomeLink).where(HomeLink.family_id == fid))

    chats = select(Conversation.id).where(Conversation.family_id == fid)
    messages = select(Message.id).where(Message.conversation_id.in_(chats))
    await db.execute(delete(Delivery).where(Delivery.message_id.in_(messages)))
    await db.execute(delete(Message).where(Message.conversation_id.in_(chats)))
    await db.execute(delete(Operation).where(Operation.family_id == fid))
    await db.execute(delete(Call).where(Call.conversation_id.in_(chats)))  # cascades call seats
    await db.execute(delete(Member).where(Member.family_id == fid))  # cascades participants
    await db.execute(delete(Conversation).where(Conversation.family_id == fid))

    entries = select(Entry.id).where(Entry.family_id == fid)
    for model in (Answer, Link, Revision):
        await db.execute(delete(model).where(model.entry_id.in_(entries)))
    await db.execute(delete(Entry).where(Entry.family_id == fid))
    attachments = (
        await db.scalars(
            delete(Attachment).where(Attachment.family_id == fid).returning(Attachment.id)
        )
    ).all()
    if attachments:
        from .media import delete_objects

        tasks.add_task(delete_objects, fid, attachments)
    await db.delete(family)
    db.add(Audit(actor=s.user_id, action="family.delete", target=fid))
    await cache_delete(f"family:{fid}:meta")
    return True


@router.get("/families/{fid}/members")
async def members(
    fid: UUID, db: DB, s: Auth, limit: PageLimit = 50, offset: PageOffset = 0
) -> list[Membership]:
    await permit(db, fid, s.user_id)
    return (
        await db.execute(
            select(User.id, User.name, Member.role, Member.relationship)
            .join(Member)
            .where(Member.family_id == fid)
            .order_by(User.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()


@router.post("/families/{fid}/invitations")
async def invite(fid: UUID, body: Target, db: DB, s: Auth) -> Invitation:
    await permit(db, fid, s.user_id, "administrator", True)
    check(not await db.get(Member, (fid, body.recipient)), 409, "already_joined")
    invitation = Invite(
        family_id=fid,
        recipient=body.recipient,
        issuer=s.user_id,
        expires=now() + timedelta(hours=24),
    )
    db.add(invitation)
    await db.flush()
    db.add(Audit(actor=s.user_id, action="invite", target=invitation.id))
    db.info.setdefault("home_updates", set()).add(body.recipient)
    return invitation


@router.get("/invitations")
async def inbox(
    db: DB, s: Auth, limit: PageLimit = 50, offset: PageOffset = 0
) -> list[InboxInvitation]:
    return (
        await db.execute(
            select(
                Invite.id,
                Invite.family_id,
                Invite.recipient,
                Invite.state,
                Invite.expires,
                Family.name.label("family_name"),
            )
            .join(Family, Family.id == Invite.family_id)
            .where(Invite.recipient == s.user_id, Invite.state == "pending", Invite.expires > now())
            .order_by(Invite.created_at.desc(), Invite.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()


@router.post("/invitations/{iid}/{decision}")
async def decide(
    iid: UUID, decision: Literal["accept", "reject", "revoke"], db: DB, s: Auth
) -> Invitation:
    fid = await db.scalar(select(Invite.family_id).where(Invite.id == iid))
    check(fid, 404, "not_found")
    check(await db.get(Family, fid, with_for_update=True), 404, "not_found")
    i = await db.get(Invite, iid, with_for_update=True)
    if decision == "revoke":
        await permit(db, fid, s.user_id, "administrator")
    else:
        check(i.recipient == s.user_id, 404, "not_found")
    check(i.state == "pending" and i.expires > now(), 409, "closed")
    if decision == "accept":
        await permit(db, fid, i.issuer, "administrator")
        check(not await db.get(Member, (fid, s.user_id)), 409, "already_joined")
        db.add(Member(family_id=fid, user_id=s.user_id, role="member"))
        await cancel(db, fid, s.user_id)
        db.info.setdefault("home_updates", set()).update(await member_ids(db, fid))
    i.state = decision
    db.info.setdefault("home_updates", set()).update([i.issuer, i.recipient])
    db.add(Audit(actor=s.user_id, action=decision, target=i.id))
    return i


async def cancel(db, fid, uid):
    await db.execute(
        update(HomeLink)
        .where(
            HomeLink.family_id == fid,
            HomeLink.issuer == uid,
            HomeLink.state.in_(("active", "reserved", "opened", "requested")),
        )
        .values(state="revoked", code_hash=None)
    )
    await db.execute(
        update(JoinRequest)
        .where(
            JoinRequest.applicant == uid,
            JoinRequest.state == "pending",
            JoinRequest.link_id.in_(select(HomeLink.id).where(HomeLink.family_id == fid)),
        )
        .values(state="closed")
    )
    await db.execute(
        update(Invite)
        .where(
            Invite.family_id == fid,
            Invite.state == "pending",
            (Invite.recipient == uid) | (Invite.issuer == uid),
        )
        .values(state="revoke")
    )


@router.patch("/families/{fid}/members/{uid}")
async def change(fid: UUID, uid: UUID, body: Change | Relationship, db: DB, s: Auth) -> bool:
    await permit(db, fid, s.user_id, "owner", True)
    target = await db.get(Member, (fid, uid))
    check(target, 404, "not_found")
    db.info["home_updates"] = await member_ids(db, fid)
    if isinstance(body, Relationship):
        target.relationship = body.relationship
        db.add(Audit(actor=s.user_id, action="relationship.change", target=uid))
        return True
    check(uid != s.user_id)
    if body.role == "owner":
        (await db.get(Member, (fid, s.user_id))).role = "administrator"
        await db.flush()
    if body.role == "member":
        await cancel(db, fid, uid)
    target.role = body.role
    db.add(Audit(actor=s.user_id, action="role." + body.role, target=uid))
    return True


@router.delete("/families/{fid}/members/{uid}")
async def remove(fid: UUID, uid: UUID, db: DB, s: Auth) -> bool:
    await permit(db, fid, s.user_id, "administrator", True)
    target = await db.get(Member, (fid, uid))
    check(target and target.role != "owner")
    if target.role == "administrator":
        await permit(db, fid, s.user_id, "owner")
    await cancel(db, fid, uid)
    db.info["home_updates"] = (await member_ids(db, fid)) - {uid}
    db.info["directory_updates"] = {uid}
    db.info["disconnect"] = {"family": fid, "user": uid}
    await db.execute(
        delete(FamilyKeyBox).where(
            FamilyKeyBox.family_id == fid,
            FamilyKeyBox.device_id.in_(select(Device.id).where(Device.user_id == uid)),
        )
    )
    await db.execute(
        update(CallSeat)
        .where(
            CallSeat.user_id == uid,
            CallSeat.state.in_(["incoming", "joined"]),
            CallSeat.call_id.in_(
                select(Call.id).join(Conversation).where(Conversation.family_id == fid)
            ),
        )
        .values(state="left", departed=now())
    )
    await db.delete(target)
    db.add(Audit(actor=s.user_id, action="remove", target=uid))
    return True
