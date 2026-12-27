import asyncio
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import Field, ValidationError

from .auth import Auth, authenticate, cookie
from .core import DB, Input, cfg, check, now, sessions
from .messages import access, audience
from .models import Call, Conversation
from .rate import check_rate
from .realtime import notify

router = APIRouter(prefix="/calls")


class Start(Input):
    conversation_id: UUID
    mode: Literal["voice", "video"]


class Info(Start):
    id: UUID
    caller: UUID
    recipient: UUID
    expires: datetime
    state: str


class Signal(Input):
    type: Literal["offer", "answer", "ice"]
    data: str = Field(min_length=1, max_length=32000)


async def authorized(db, s, cid, lock=False):
    call = await db.get(Call, cid, with_for_update=True if lock else None)
    check(call and s.user_id in (call.caller, call.recipient), 404, "not_found")
    await access(db, s, call.conversation_id)
    check(call.expires > now() and call.state in ("incoming", "active"), 409, "closed")
    return call


async def announce(db, c):
    await db.commit()
    notify(
        [c.caller, c.recipient],
        c.conversation_id,
        {"type": "call", "id": str(c.id), "state": c.state},
    )
    return c


@router.post("")
async def start(body: Start, s: Auth, db: DB) -> Info:
    await access(db, s, body.conversation_id, True)
    users = await audience(db, body.conversation_id)
    check(
        len(users) == 2 and (await db.get(Conversation, body.conversation_id)).kind == "direct",
        409,
        "requires_direct",
    )
    check(await check_rate(("call", s.user_id), 10), 429, "rate_limit")
    c = Call(
        **body.model_dump(),
        caller=s.user_id,
        recipient=next(u for u in users if u != s.user_id),
        expires=now() + timedelta(minutes=1),
    )
    db.add(c)
    return await announce(db, c)


@router.get("/{cid}")
async def info(cid: UUID, s: Auth, db: DB) -> Info:
    return await authorized(db, s, cid)


@router.post("/{cid}/{action}")
async def transition(
    cid: UUID, action: Literal["accept", "reject", "end"], db: DB, s: Auth
) -> Info:
    c = await authorized(db, s, cid, True)
    if action != "end":
        check(c.state == "incoming" and c.recipient == s.user_id)
    c.state = {"accept": "active", "reject": "rejected", "end": "ended"}[action]
    if action == "accept":
        c.expires = now() + timedelta(hours=3)
    return await announce(db, c)


peers = {}


async def peer(raw, cid):
    async with sessions() as db:
        s = await authenticate(db, raw)
        c = await authorized(db, s, cid)
        check(c.state == "active")
        return s.user_id, c.recipient if c.caller == s.user_id else c.caller


@router.websocket("/{cid}/signaling")
async def signaling(ws: WebSocket, cid: UUID):
    raw = ws.cookies.get(cookie, "")
    key = None
    try:
        client_ip = ws.client.host if ws.client else "unknown"
        check(
            ws.headers.get("origin") in cfg.origins
            and await check_rate(("signal", client_ip), 20)
        )
        uid, other = await peer(raw, cid)
        key = (cid, uid)
        check(key not in peers)
        peers[key] = (ws, raw)
        await ws.accept()
        if (cid, other) in peers:
            for u in (uid, other):
                await peers[cid, u][0].send_json({"type": "ready"})
        while True:
            try:
                data = await asyncio.wait_for(ws.receive_text(), 20)
            except TimeoutError:
                await peer(raw, cid)
                continue
            check(len(data) <= 65536 and await check_rate(("ice", uid), 180))
            signal = Signal.model_validate_json(data)
            await peer(raw, cid)
            target = peers.get((cid, other))
            check(target)
            await peer(target[1], cid)
            await asyncio.wait_for(target[0].send_json(signal.model_dump()), 5)
    except (HTTPException, ValidationError, KeyError):
        await ws.close(code=1008)
    except (WebSocketDisconnect, OSError, TimeoutError):
        pass
    finally:
        if key and peers.get(key, (None,))[0] is ws:
            peers.pop(key)
