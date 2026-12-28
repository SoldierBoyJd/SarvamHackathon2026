import hashlib
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Query
from pydantic import AwareDatetime, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import aliased

from .auth import Auth
from .core import DB, Input, check
from .devices import Envelope, bound
from .families import PageLimit, PageOffset, permit
from .models import Conversation, Delivery, Device, Member, Message, Operation, Participant
from .push import message_alert
from .realtime import notify

router = APIRouter()
Limit = Annotated[int, Query(ge=1, le=50)]


class Create(Input):
    family_id: UUID
    kind: Literal["direct", "group", "circle"]
    participant_ids: list[UUID] = Field(min_length=2, max_length=50)


class Chat(Input):
    id: UUID
    family_id: UUID
    kind: str
    archived: bool
    participant_ids: list[UUID]


class Send(Input):
    operation_id: UUID
    device_id: UUID
    operation_type: Literal["message.send"]
    resource_id: UUID
    payload: Envelope
    client_timestamp: AwareDatetime
    schema_version: Literal[1]


class Item(Envelope):
    id: UUID
    conversation_id: UUID
    sender_id: UUID
    device_id: UUID
    operation_id: UUID
    sequence: int
    created_at: datetime


class Page(Input):
    items: list[Item]
    cursor: int


class Ack(Input):
    state: Literal["delivered", "read"]


class Receipt(Ack):
    device_id: UUID


async def access(db, s, cid, lock=False):
    bound(s)
    p = await db.get(Participant, (cid, s.user_id))
    check(p, 404, "not_found")
    family = await permit(db, p.family_id, s.user_id, lock=lock)
    if lock:
        check(await db.get(Participant, (cid, s.user_id), populate_existing=True), 404, "not_found")
    return family


async def audience(db, cid):
    return (
        await db.scalars(select(Participant.user_id).where(Participant.conversation_id == cid))
    ).all()


@router.post("/conversations", status_code=201)
async def create(body: Create, db: DB, s: Auth) -> Chat:
    bound(s)
    ids = set(body.participant_ids)
    check(
        len(ids) == len(body.participant_ids)
        and s.user_id in ids
        and (body.kind != "direct" or len(ids) == 2),
        422,
        "participants",
    )
    await permit(db, body.family_id, s.user_id, lock=True)
    found = (
        await db.scalars(
            select(Member.user_id).where(
                Member.family_id == body.family_id, Member.user_id.in_(ids)
            )
        )
    ).all()
    check(len(found) == len(ids))
    if body.kind == "direct":
        # The family lock above serializes simultaneous opens from either end.
        other = aliased(Participant)
        peer = next(uid for uid in ids if uid != s.user_id)
        existing = await db.scalar(
            select(Participant)
            .join(Conversation, Conversation.id == Participant.conversation_id)
            .join(other, other.conversation_id == Conversation.id)
            .where(
                Conversation.kind == "direct",
                Conversation.family_id == body.family_id,
                Participant.user_id == s.user_id,
                other.user_id == peer,
            )
            .order_by(Participant.archived, Conversation.created_at.desc(), Conversation.id)
            .limit(1)
        )
        if existing:
            existing.archived = False
            return Chat(id=existing.conversation_id, archived=False, **body.model_dump())
    chat = Conversation(family_id=body.family_id, kind=body.kind)
    db.add(chat)
    await db.flush()
    db.add_all(
        Participant(conversation_id=chat.id, family_id=body.family_id, user_id=u) for u in ids
    )
    return Chat(id=chat.id, archived=False, **body.model_dump())


@router.get("/conversations")
async def chats(
    family_id: UUID,
    db: DB,
    s: Auth,
    limit: PageLimit = 50,
    offset: PageOffset = 0,
) -> list[Chat]:
    bound(s)
    await permit(db, family_id, s.user_id)
    rows = (
        await db.execute(
            select(Conversation, Participant.archived)
            .join(Participant)
            .where(Participant.user_id == s.user_id, Participant.family_id == family_id)
            .order_by(Conversation.created_at.desc(), Conversation.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    if not rows:
        return []
    people = {c.id: [] for c, _ in rows}
    for cid, uid in await db.execute(
        select(Participant.conversation_id, Participant.user_id).where(
            Participant.conversation_id.in_(people.keys())
        )
    ):
        people[cid].append(uid)
    return [
        Chat(id=c.id, family_id=family_id, kind=c.kind, archived=a, participant_ids=people[c.id])
        for c, a in rows
    ]


@router.patch("/conversations/{cid}")
async def archive(cid: UUID, archived: bool, s: Auth, db: DB) -> bool:
    await access(db, s, cid)
    (await db.get(Participant, (cid, s.user_id))).archived = archived
    return True


def item(m, op, uid):
    return Item(
        id=m.id,
        conversation_id=m.conversation_id,
        sender_id=uid,
        device_id=op.device_id,
        operation_id=op.operation_id,
        sequence=m.sequence,
        created_at=m.created_at,
        protocol="mls10",
        ciphertext=m.ciphertext,
    )


@router.post("/sync/push")
async def push(body: Send, db: DB, s: Auth, tasks: BackgroundTasks) -> Item:
    check(body.device_id == bound(s))
    family = await access(db, s, body.resource_id, True)
    fingerprint = hashlib.sha256(body.model_dump_json().encode()).hexdigest()
    op = await db.scalar(
        select(Operation).where(
            Operation.device_id == s.device_id, Operation.operation_id == body.operation_id
        )
    )
    if op:
        check(op.fingerprint == fingerprint, 409, "operation_reused")
        m = await db.scalar(select(Message).where(Message.receipt_id == op.id))
        return item(m, op, s.user_id)
    # Serialize per family so a higher cursor cannot commit ahead of a lower one.
    family.sequence += 1
    op = Operation(
        device_id=s.device_id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
        family_id=family.id,
        sequence=family.sequence,
    )
    db.add(op)
    await db.flush()
    m = Message(
        conversation_id=body.resource_id,
        receipt_id=op.id,
        ciphertext=body.payload.ciphertext,
        sequence=family.sequence,
    )
    db.add(m)
    await db.flush()
    result = item(m, op, s.user_id)
    users = await audience(db, m.conversation_id)
    await db.commit()
    recipients = [uid for uid in users if uid != s.user_id]
    notify([s.user_id], m.conversation_id)
    notify(
        recipients,
        m.conversation_id,
        {
            "type": "message",
            "thread": str(m.conversation_id),
            "id": str(m.id),
        },
    )
    tasks.add_task(message_alert, recipients, m.conversation_id, m.id)
    return result


@router.post("/conversations/{cid}/messages")
async def send(cid: UUID, body: Send, db: DB, s: Auth, tasks: BackgroundTasks) -> Item:
    check(body.resource_id == cid, 422, "mismatch")
    return await push(body, db, s, tasks)


@router.get("/sync/status")
async def status(family_id: UUID, db: DB, s: Auth) -> dict[str, int]:
    bound(s)
    return {"sequence": (await permit(db, family_id, s.user_id)).sequence}


@router.get("/sync/pull")
async def pull(
    family_id: UUID,
    db: DB,
    s: Auth,
    cursor: Annotated[int, Query(ge=0)] = 0,
    limit: Limit = 30,
    conversation_id: UUID | None = None,
) -> Page:
    bound(s)
    family = await permit(db, family_id, s.user_id)
    if conversation_id:
        participant = await db.get(Participant, (conversation_id, s.user_id))
        check(participant and participant.family_id == family_id, 404, "not_found")
    return await message_page(db, s, family, cursor, limit, conversation_id)


async def message_page(db, s, family, cursor, limit, conversation_id):
    family_id = family.id
    check(cursor <= family.sequence, 409, "cursor_ahead")
    query = (
        select(Message, Operation, Device.user_id)
        .join(Operation, Message.receipt_id == Operation.id)
        .join(Device, Device.id == Operation.device_id)
        .join(Participant, Participant.conversation_id == Message.conversation_id)
        .where(
            Participant.user_id == s.user_id,
            Operation.family_id == family_id,
            Operation.sequence > cursor,
            Operation.sequence <= family.sequence,
        )
    )
    if conversation_id:
        query = query.where(Message.conversation_id == conversation_id)
    rows = await db.execute(query.order_by(Operation.sequence).limit(limit))
    items = [item(*row) for row in rows]
    return Page(items=items, cursor=items[-1].sequence if len(items) == limit else family.sequence)


@router.get("/conversations/{cid}/messages")
async def history(
    cid: UUID, db: DB, s: Auth, cursor: Annotated[int, Query(ge=0)] = 0, limit: Limit = 30
) -> Page:
    family = await access(db, s, cid)
    return await message_page(db, s, family, cursor, limit, cid)


async def message_access(db, s, mid):
    m = await db.get(Message, mid)
    check(m, 404, "not_found")
    await access(db, s, m.conversation_id)
    return m


@router.post("/messages/{mid}/receipts")
async def ack(mid: UUID, body: Ack, s: Auth, db: DB) -> bool:
    m = await message_access(db, s, mid)
    stmt = insert(Delivery).values(message_id=mid, device_id=s.device_id, state=body.state)
    await db.execute(
        stmt.on_conflict_do_update(
            index_elements=["message_id", "device_id"],
            set_={"state": body.state},
            where=Delivery.state != "read",
        )
    )
    users = await audience(db, m.conversation_id)
    await db.commit()
    notify(users, m.conversation_id)
    return True


@router.get("/messages/{mid}/receipts")
async def receipts(
    mid: UUID, s: Auth, db: DB, limit: PageLimit = 50, offset: PageOffset = 0
) -> list[Receipt]:
    await message_access(db, s, mid)
    return (
        await db.scalars(
            select(Delivery)
            .where(Delivery.message_id == mid)
            .order_by(Delivery.device_id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
