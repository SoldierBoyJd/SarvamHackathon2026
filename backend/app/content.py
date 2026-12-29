from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import delete as sql_delete
from sqlalchemy import select, tuple_

from .auth import Auth
from .cache import cache_get, cache_set
from .core import DB, check, now
from .devices import Envelope, bound
from .families import permit
from .messages import Limit
from .models import Answer, Attachment, Entry, Link, Member, Revision

router = APIRouter()
Section = Literal["memories", "activities", "events", "roots"]
kinds = {
    "roots": [
        "profile", "person", "connection", "binding", "theme", "origin",
        "tradition", "recipe", "question", "story", "milestone",
    ],
    "memories": ["milestones", "voice_stories", "recipes", "everyday", "travel"],
    "activities": ["daily_question", "photo_challenge", "trivia", "recipe_swap"],
    "events": ["birthday", "anniversary", "gathering", "milestone"],
}


class Draft(Envelope):
    kind: str = Field(max_length=32)
    day: date
    attachment_ids: list[UUID] = Field(default_factory=list, max_length=20)


class Edit(Envelope):
    version: int = Field(ge=1)
    day: date
    kind: str = Field(max_length=32)
    attachment_ids: list[UUID] | None = Field(default=None, max_length=20)


class View(Draft):
    id: UUID
    author_id: UUID
    version: int
    completed_at: datetime | None
    has_responses: bool
    created_at: datetime


class Response(Envelope):
    id: UUID
    author_id: UUID
    created_at: datetime


class EntryResponse(Response):
    entry_id: UUID


async def lookup(db, s, section, eid, lock=False):
    bound(s)
    e = await db.get(Entry, eid, with_for_update=True if lock else None)
    check(e and e.section == section, 404, "not_found")
    await permit(db, e.family_id, s.user_id)
    return e


async def views(db, entries):
    if not entries:
        return []
    ids = [e.id for e in entries]
    answered = set(
        await db.scalars(select(Answer.entry_id).where(Answer.entry_id.in_(ids)).distinct())
    )
    media = {i: [] for i in ids}
    for i, a in await db.execute(
        select(Link.entry_id, Link.attachment_id).where(Link.entry_id.in_(ids))
    ):
        media[i].append(a)
    versions = dict(
        (
            await db.execute(
                select(Revision.entry_id, Revision.ciphertext).where(
                    tuple_(Revision.entry_id, Revision.version).in_(
                        [(e.id, e.version) for e in entries]
                    )
                )
            )
        ).all()
    )
    return [
        View(
            id=e.id,
            author_id=e.author_id,
            created_at=e.created_at,
            version=e.version,
            completed_at=e.completed_at,
            has_responses=e.id in answered,
            kind=e.kind,
            day=e.day,
            protocol="mls10",
            ciphertext=versions[e.id],
            attachment_ids=media[e.id],
        )
        for e in entries
    ]


@router.get("/activity-templates")
async def templates(s: Auth) -> list[str]:
    key = "activity_templates:v1"
    cached = await cache_get(key)
    if cached is not None:
        return cached
    data = kinds["activities"]
    await cache_set(key, data, ttl_seconds=3600)
    return data


async def validate_media(db, fid, ids):
    if ids:
        valid = await db.scalars(
            select(Attachment.id).where(
                Attachment.id.in_(ids), Attachment.family_id == fid, Attachment.finalized.is_(True)
            )
        )
        check(len(valid.all()) == len(ids), 422, "invalid_media")


async def roots_changed(db, fid, uid):
    # Notify other members after commit. The writer already has the saved version.
    users = await db.scalars(
        select(Member.user_id).where(Member.family_id == fid, Member.user_id != uid)
    )
    db.info["roots_updates"] = (set(users), str(fid))


@router.post("/families/{fid}/{section}", status_code=201)
async def create(fid: UUID, section: Section, body: Draft, db: DB, s: Auth) -> View:
    bound(s)
    roots = section == "roots"
    singleton = roots and body.kind in {"theme", "profile"}
    admin = roots and body.kind in {"theme", "binding"}
    await permit(db, fid, s.user_id, "administrator" if admin else "member", lock=singleton)
    check(body.kind in kinds[section], 422, "kind")
    if singleton:
        q = select(Entry.id).where(
            Entry.family_id == fid, Entry.section == section, Entry.kind == body.kind
        )
        if body.kind == "profile":
            q = q.where(Entry.author_id == s.user_id)
        check(not await db.scalar(q.limit(1)), 409, "already_exists")
    ids = body.attachment_ids
    await validate_media(db, fid, ids)
    e = Entry(family_id=fid, author_id=s.user_id, section=section, kind=body.kind, day=body.day)
    db.add(e)
    await db.flush()
    db.add_all(Link(entry_id=e.id, attachment_id=i) for i in ids)
    db.add(Revision(entry_id=e.id, version=1, ciphertext=body.ciphertext))
    if roots:
        await roots_changed(db, fid, s.user_id)
    elif section == "activities":
        db.info["activity_update"] = fid
    return (await views(db, [e]))[0]


@router.get("/families/{fid}/{section}")
async def timeline(
    fid: UUID, section: Section, s: Auth, db: DB, before: UUID | None = None, limit: Limit = 20
) -> list[View]:
    bound(s)
    await permit(db, fid, s.user_id)
    q = select(Entry).where(Entry.family_id == fid, Entry.section == section)
    # Questions are a feed of posts. A user-supplied calendar date and
    # a random UUID cannot tell which question the family asked last.
    order = Entry.created_at if section == "activities" else Entry.day
    if before:
        e = await lookup(db, s, section, before)
        check(e.family_id == fid)
        cursor = e.created_at if section == "activities" else e.day
        q = q.where(tuple_(order, Entry.id) < (cursor, e.id))
    rows = await db.scalars(q.order_by(order.desc(), Entry.id.desc()).limit(limit))
    return await views(db, rows.all())


@router.get("/{section}/{eid}")
async def one(section: Section, eid: UUID, s: Auth, db: DB) -> View:
    return (await views(db, [await lookup(db, s, section, eid)]))[0]


@router.patch("/{section}/{eid}")
async def edit(section: Section, eid: UUID, body: Edit, s: Auth, db: DB) -> View:
    e = await lookup(db, s, section, eid, True)
    if section == "roots":
        check(body.kind == e.kind, 422, "kind")
        if e.kind == "profile":
            check(e.author_id == s.user_id)
        elif e.author_id != s.user_id or e.kind in {"theme", "binding", "connection"}:
            await permit(db, e.family_id, s.user_id, "administrator")
    else:
        check(e.author_id == s.user_id)
    check(e.version == body.version and not e.completed_at, 409, "stale")
    check(body.kind in kinds[section], 422, "kind")
    if body.attachment_ids is not None:
        await validate_media(db, e.family_id, body.attachment_ids)
        await db.execute(sql_delete(Link).where(Link.entry_id == eid))
        db.add_all(Link(entry_id=eid, attachment_id=aid) for aid in body.attachment_ids)
    e.day, e.kind = body.day, body.kind
    e.version += 1
    db.add(Revision(entry_id=e.id, version=e.version, ciphertext=body.ciphertext))
    if section == "roots":
        await roots_changed(db, e.family_id, s.user_id)
    elif section == "activities":
        db.info["activity_update"] = e.family_id
    return (await views(db, [e]))[0]


@router.delete("/{section}/{eid}")
async def remove(section: Section, eid: UUID, s: Auth, db: DB, version: int | None = None) -> bool:
    e = await lookup(db, s, section, eid, True)
    if e.author_id != s.user_id or (
        section == "roots" and e.kind in {"person", "connection", "theme", "binding"}
    ):
        await permit(db, e.family_id, s.user_id, "administrator")
    if section == "roots":
        await roots_changed(db, e.family_id, s.user_id)
    elif section == "activities":
        db.info["activity_update"] = e.family_id
    check(version is None or version == e.version, 409, "stale")
    await db.execute(sql_delete(Link).where(Link.entry_id == eid))
    await db.execute(sql_delete(Revision).where(Revision.entry_id == eid))
    await db.execute(sql_delete(Answer).where(Answer.entry_id == eid))
    await db.delete(e)
    return True


@router.post("/activities/{eid}/complete")
async def complete(eid: UUID, s: Auth, db: DB) -> bool:
    e = await lookup(db, s, "activities", eid, True)
    check(e.author_id == s.user_id)
    e.completed_at = e.completed_at or now()
    db.info["activity_update"] = e.family_id
    return True


@router.post("/{section}/{eid}/responses")
async def respond(section: Section, eid: UUID, body: Envelope, s: Auth, db: DB) -> UUID:
    e = await lookup(db, s, section, eid, True)
    check(not e.completed_at, 409, "completed")
    if section == "events":
        await db.execute(
            sql_delete(Answer).where(Answer.entry_id == eid, Answer.author_id == s.user_id)
        )
    if section == "activities":
        db.info["activity_update"] = e.family_id
    a = Answer(entry_id=eid, author_id=s.user_id, ciphertext=body.ciphertext)
    db.add(a)
    await db.flush()
    return a.id


@router.get("/families/{fid}/{section}/responses")
async def batch_responses(
    fid: UUID,
    section: Section,
    s: Auth,
    db: DB,
    entry_ids: Annotated[list[UUID], Query(min_length=1, max_length=50)],
    limit: Limit = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[EntryResponse]:
    # Authorize once per timeline page, even if every item has replies.
    bound(s)
    await permit(db, fid, s.user_id)
    answers = await db.scalars(
        select(Answer)
        .join(Entry)
        .where(Entry.family_id == fid, Entry.section == section, Entry.id.in_(entry_ids))
        .order_by(Answer.created_at, Answer.id)
        .offset(offset)
        .limit(limit)
    )
    return [
        EntryResponse(
            id=a.id,
            entry_id=a.entry_id,
            author_id=a.author_id,
            created_at=a.created_at,
            protocol="mls10",
            ciphertext=a.ciphertext,
        )
        for a in answers
    ]


@router.get("/{section}/{eid}/responses")
async def responses(
    section: Section, eid: UUID, s: Auth, db: DB, limit: Limit = 30, offset: int = 0
) -> list[Response]:
    await lookup(db, s, section, eid)
    check(offset >= 0, 422, "offset")
    answers = await db.scalars(
        select(Answer)
        .where(Answer.entry_id == eid)
        .order_by(Answer.created_at, Answer.id)
        .offset(offset)
        .limit(limit)
    )
    return [
        Response(
            id=a.id,
            author_id=a.author_id,
            created_at=a.created_at,
            protocol="mls10",
            ciphertext=a.ciphertext,
        )
        for a in answers
    ]
