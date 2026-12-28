import asyncio
import base64
import hmac
import logging
import secrets
from datetime import timedelta
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import Field, ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.orm import aliased

from .auth import Auth, cookie, digest
from .core import DB, Input, cfg, check, now, sessions
from .devices import bound
from .messages import access, audience
from .models import Call, CallSeat, Device, Participant, Session, User
from .rate import check_rate
from .realtime import notify

router = APIRouter(prefix="/calls")
RING = timedelta(seconds=60)
LEASE = timedelta(seconds=65)
MAX_SEATS = 6
log = logging.getLogger("uvicorn.error")


class Start(Input):
    conversation_id: UUID
    mode: Literal["voice", "video"]


class Signal(Input):
    type: Literal["offer", "answer", "ice", "media", "restart"]
    data: str = Field(min_length=1, max_length=32000)
    target: UUID | None = None


async def ice_servers():
    servers = [{"urls": cfg.stun_urls}] if cfg.stun_urls else []
    cf_token = cfg.cf_turn_api_token.get_secret_value()
    if cfg.cf_turn_key_id and cf_token:
        try:
            async with httpx.AsyncClient(timeout=3.0, trust_env=False) as client:
                r = await client.post(
                    f"https://rtc.live.cloudflare.com/v1/turn/keys/{cfg.cf_turn_key_id}/credentials/generate-ice-servers",
                    headers={"Authorization": f"Bearer {cf_token}"},
                    json={"ttl": 10800},
                )
                if r.is_success:
                    payload = r.json()
                    cf_servers = payload.get("iceServers") if isinstance(payload, dict) else None
                    if isinstance(cf_servers, dict):
                        cf_servers = [cf_servers]
                    if isinstance(cf_servers, list) and any(
                        isinstance(server, dict)
                        and server.get("username")
                        and server.get("credential")
                        for server in cf_servers
                    ):
                        return cf_servers
                log.warning("turn_credentials_unavailable status=%s", r.status_code)
        except (httpx.HTTPError, ValueError):
            log.warning("turn_credentials_unavailable")
    secret = cfg.turn_secret.get_secret_value()
    static_cred = cfg.turn_credential.get_secret_value()
    if cfg.turn_urls and secret:
        # coturn REST credentials valid for the maximum call length, never expose the shared key.
        username = f"{int(now().timestamp()) + 10860}:{secrets.token_hex(10)}"
        signature = hmac.digest(secret.encode(), username.encode(), "sha1")
        servers.append(
            {
                "urls": cfg.turn_urls,
                "username": username,
                "credential": base64.b64encode(signature).decode(),
            }
        )
    elif cfg.turn_urls and cfg.turn_username and static_cred:
        servers.append(
            {
                "urls": cfg.turn_urls,
                "username": cfg.turn_username,
                "credential": static_cred,
            }
        )
    return servers


async def seats(db, cid):
    return {
        seat.user_id: seat
        for seat in await db.scalars(select(CallSeat).where(CallSeat.call_id == cid))
    }


def present(seat):
    return seat.state in ("incoming", "joined") and seat.expires > now()


def has_live_peer():
    other = aliased(CallSeat)
    return (
        select(other.user_id)
        .where(
            other.call_id == CallSeat.call_id,
            other.user_id != CallSeat.user_id,
            other.state.in_(["incoming", "joined"]),
            other.expires > now(),
        )
        .exists()
    )


async def authorized(db, s, cid, lock=False, allow_closed=False):
    call = await db.get(Call, cid, with_for_update=lock or None)
    seat = await db.get(CallSeat, (cid, s.user_id))
    check(call and seat, 404, "not_found")
    await access(db, s, call.conversation_id)
    check(not seat.device_id or seat.device_id == s.device_id, 409, "answered_elsewhere")
    if not allow_closed:
        check(
            call.expires > now() and call.state in ("incoming", "active") and present(seat),
            409,
            "closed",
        )
    return call, seat


def terminal_state(call, mine, people):
    """Resolve the caller's view, including a departure from a still-active group."""
    if call.state in ("ended", "rejected"):
        return call.state
    if not present(mine):
        return mine.state if mine.state in ("rejected", "left") else "ended"
    if call.expires <= now() or sum(present(p) for p in people.values()) < 2:
        return "ended"
    return None


async def describe(db, call, s, people, history=False, names=None):
    if names is None:
        names = dict(
            (await db.execute(select(User.id, User.name).where(User.id.in_(people)))).all()
        )
    mine = people[s.user_id]
    result = {
        "id": call.id,
        "conversation_id": call.conversation_id,
        "mode": call.mode,
        "caller": call.caller,
        "recipient": call.recipient,
        "created": call.created_at,
        "expires": mine.expires if mine.state == "incoming" else call.expires,
        "state": "incoming" if mine.state == "incoming" else call.state,
        "people": [
            {
                "id": uid,
                "name": names.get(uid) or "Family member",
                "state": p.state if present(p) or p.departed else "expired",
            }
            for uid, p in people.items()
        ],
    }
    if history:
        result["state"] = (
            "missed"
            if mine.state == "incoming" and not present(mine)
            else ("ended" if mine.state == "joined" and not present(mine) else mine.state)
        )
    return result


async def announce(db, call, s, people, include_ice):
    await db.flush()
    result = await describe(db, call, s, people)
    await db.commit()
    notify(people, call.conversation_id, {"type": "call", "id": str(call.id), "state": call.state})
    if include_ice and people[s.user_id].state == "joined":
        result["ice_servers"] = await ice_servers()
    return result


@router.post("")
async def start(body: Start, s: Auth, db: DB, include_ice: bool = True):
    await access(db, s, body.conversation_id, True)
    users = sorted(await audience(db, body.conversation_id))
    check(2 <= len(users) <= MAX_SEATS, 409, "call_size")
    check(await check_rate(("call", s.user_id), 10), 429, "rate_limit")
    # Serialize simultaneous dials in different conversations and family homes.
    await db.execute(select(User.id).where(User.id.in_(users)).order_by(User.id).with_for_update())
    busy = set(
        await db.scalars(
            select(CallSeat.user_id).where(
                CallSeat.user_id.in_(users),
                CallSeat.state.in_(["incoming", "joined"]),
                CallSeat.expires > now(),
                has_live_peer(),
            )
        )
    )
    check(s.user_id not in busy and len(busy) < len(users) - 1, 409, "busy")
    deadline = now() + RING
    call = Call(
        **body.model_dump(),
        caller=s.user_id,
        recipient=next(u for u in users if u != s.user_id and u not in busy),
        expires=deadline,
    )
    db.add(call)
    await db.flush()
    people = {}
    for uid in users:
        if uid in busy:
            continue
        own = uid == s.user_id
        person = CallSeat(
            call_id=call.id,
            user_id=uid,
            device_id=s.device_id if own else None,
            state="joined" if own else "incoming",
            expires=deadline,
        )
        db.add(person)
        people[uid] = person
    return await announce(db, call, s, people, include_ice)


@router.get("/ice")
async def prepare_ice(s: Auth, db: DB):
    bound(s)
    check(await check_rate(("turn", s.user_id), 20), 429, "rate_limit")
    await db.commit()
    return await ice_servers()


@router.get("/live")
async def live(s: Auth, db: DB):
    bound(s)
    cid = await db.scalar(
        select(CallSeat.call_id)
        .join(Call, Call.id == CallSeat.call_id)
        .join(
            Participant,
            (Participant.user_id == CallSeat.user_id)
            & (Participant.conversation_id == Call.conversation_id),
        )
        .where(
            CallSeat.user_id == s.user_id,
            CallSeat.state == "incoming",
            CallSeat.expires > now(),
            has_live_peer(),
            Call.state.in_(["incoming", "active"]),
            Call.expires > now(),
        )
        .order_by(Call.created_at.desc())
        .limit(1)
    )
    if not cid:
        return None
    result = await info(cid, s, db, include_ice=False)
    return result if result["state"] == "incoming" else None


@router.get("/history")
async def history(family_id: UUID, s: Auth, db: DB):
    bound(s)
    calls = await db.scalars(
        select(Call)
        .join(CallSeat)
        .join(
            Participant,
            (Participant.conversation_id == Call.conversation_id)
            & (Participant.user_id == s.user_id),
        )
        .where(CallSeat.user_id == s.user_id, Participant.family_id == family_id)
        .order_by(Call.created_at.desc())
        .limit(15)
    )
    # Load all rosters and names together so opening Calls doesn't queue up
    # two extra database round trips per recent call during the first dial.
    recent = calls.all()
    if not recent:
        return []
    rosters = {c.id: {} for c in recent}
    names = {}
    rows = await db.execute(
        select(CallSeat, User.name)
        .join(User, User.id == CallSeat.user_id)
        .where(CallSeat.call_id.in_(rosters))
    )
    for seat, name in rows:
        rosters[seat.call_id][seat.user_id] = seat
        names[seat.user_id] = name
    return [await describe(db, c, s, rosters[c.id], True, names) for c in recent]


@router.get("/{cid}")
async def info(cid: UUID, s: Auth, db: DB, include_ice: bool = True):
    call, me = await authorized(db, s, cid, allow_closed=True)
    people = await seats(db, cid)
    result = await describe(db, call, s, people)
    closed = terminal_state(call, me, people)
    if closed:
        result["state"] = closed
    elif include_ice and me.state == "joined":
        await db.commit()
        result["ice_servers"] = await ice_servers()
    return result


@router.post("/{cid}/{action}")
async def transition(
    cid: UUID, action: Literal["accept", "reject", "end"], db: DB, s: Auth, include_ice: bool = True
):
    call, me = await authorized(db, s, cid, lock=True, allow_closed=action != "accept")
    people = await seats(db, cid)
    closed = terminal_state(call, me, people)
    if closed and action != "accept":
        # Concurrent timeouts, pagehide, and a remote hang-up may all race.
        # Never broadcast twice or turn a departure into a group-wide hang-up.
        result = await describe(db, call, s, people)
        result["state"] = closed
        return result
    if action != "end":
        check(me.state == "incoming")
    if action == "accept":
        check(any(p.state == "joined" and present(p) for p in people.values()), 409, "closed")
        me.state, me.device_id = "joined", s.device_id
        if call.state == "incoming":
            call.state, call.expires = "active", now() + timedelta(hours=3)
        for p in people.values():
            if p.state == "joined" and p.joined is None:
                p.joined = now()
                p.expires = min(call.expires, now() + LEASE)
    else:
        me.state = "rejected" if action == "reject" else "left"
        me.departed = now()
        remaining = [p for p in people.values() if present(p)]
        if len(remaining) < 2 or not any(p.state == "joined" for p in remaining):
            call.state = "rejected" if action == "reject" else "ended"
            for p in remaining:
                p.state = "missed" if p.state == "incoming" else call.state
                p.departed = now()
    return await announce(db, call, s, people, include_ice and action == "accept")


# Each socket belongs to one authenticated device. Only accepted peers exchange signaling.
peers = {}


def active_binding(cid):
    stamp = now()
    return (
        Device.id == Session.device_id,
        CallSeat.call_id == cid,
        CallSeat.user_id == Session.user_id,
        Call.id == CallSeat.call_id,
        Participant.conversation_id == Call.conversation_id,
        Participant.user_id == Session.user_id,
        Session.revoked.is_(False),
        Session.expires > stamp,
        Device.revoked_at.is_(None),
        Device.user_id == Session.user_id,
        CallSeat.device_id == Device.id,
        CallSeat.state == "joined",
        CallSeat.expires > stamp,
        Call.expires > stamp,
        Call.state == "active",
    )


async def authorized_pair(cid, uid, raw, dest, token):
    """Check both socket bindings in one snapshot instead of serial lookups per frame."""
    stmt = select(Session.user_id, Session.digest).where(
        *active_binding(cid), Session.digest.in_([digest(raw), digest(token)])
    )
    async with sessions() as db:
        valid = set((await db.execute(stmt)).all())
    check((uid, digest(raw)) in valid)
    return (dest, digest(token)) in valid


async def peer(raw, cid, renew=False):
    # One conditional UPDATE checks the session, device, membership and leases
    # together. A rejected or expired seat cannot be revived by a heartbeat.
    conditions = (*active_binding(cid), Session.digest == digest(raw), has_live_peer())
    if renew:
        stmt = (
            update(CallSeat)
            .where(*conditions)
            .values(expires=func.least(Call.expires, now() + LEASE))
            .returning(CallSeat.user_id, Call.caller)
            .execution_options(synchronize_session=False)
        )
    else:
        stmt = select(CallSeat.user_id, Call.caller).where(*conditions)
    async with sessions.begin() as db:
        row = (await db.execute(stmt)).first()
        check(row, 409, "closed")
        return row


async def send(socket, event):
    await asyncio.wait_for(socket.send_json(event), 5)


async def _safe_close(socket):
    try:
        await asyncio.wait_for(socket.close(code=1001), 2)
    except (OSError, TimeoutError, RuntimeError):
        pass


@router.websocket("/{cid}/signaling")
async def signaling(ws: WebSocket, cid: UUID):
    raw = ws.cookies.get(cookie, "")
    key = None
    try:
        ip = ws.client.host if ws.client else "unknown"
        check(ws.headers.get("origin") in cfg.origins and await check_rate(("signal", ip), 60))
        uid, caller = await peer(raw, cid, True)
        key = (cid, uid)
        await ws.accept()
        previous = peers.pop(key, None)
        if previous and previous[0] is not ws:
            asyncio.create_task(_safe_close(previous[0]))
        peers[key] = (ws, raw)
        for (room, other), (target, token) in list(peers.items()):
            if room != cid or other == uid:
                continue
            try:
                if not await authorized_pair(cid, uid, raw, other, token):
                    continue
                offer = uid == caller or (other != caller and uid < other)
                await send(target, {"type": "ready", "peer": str(uid), "offer": not offer})
                await send(ws, {"type": "ready", "peer": str(other), "offer": offer})
            except (HTTPException, RuntimeError, OSError, TimeoutError):
                continue
        renew_at = now() + timedelta(seconds=12)
        while True:
            if now() >= renew_at:
                await peer(raw, cid, True)
                renew_at = now() + timedelta(seconds=12)
                await send(ws, {"type": "heartbeat"})
            try:
                data = await asyncio.wait_for(
                    ws.receive_text(), max(0.1, (renew_at - now()).total_seconds())
                )
            except TimeoutError:
                continue
            check(len(data) <= 65536 and await check_rate(("ice", uid), 480))
            signal = Signal.model_validate_json(data)
            dest = signal.target
            if dest is None:
                targets = [u for room, u in peers if room == cid and u != uid]
                check(len(targets) == 1)
                dest = targets[0]
            check(dest != uid)
            pair = peers.get((cid, dest))
            if not pair:
                await peer(raw, cid)
                continue
            if not await authorized_pair(cid, uid, raw, dest, pair[1]):
                continue
            try:
                event = signal.model_dump(exclude={"target"})
                if signal.target:
                    event["peer"] = str(uid)
                await send(pair[0], event)
            except (HTTPException, RuntimeError, OSError, TimeoutError):
                continue
    except (HTTPException, ValidationError, KeyError):
        await ws.close(code=1008)
    except (WebSocketDisconnect, OSError, TimeoutError, RuntimeError):
        pass
    finally:
        if key and peers.get(key, (None,))[0] is ws:
            peers.pop(key)
