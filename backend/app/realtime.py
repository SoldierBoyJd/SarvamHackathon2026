import asyncio
from collections import defaultdict
from dataclasses import dataclass
from time import monotonic
from uuid import UUID

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from .auth import authenticate, cookie
from .core import cfg, check, now, sessions
from .models import Member, Participant
from .rate import allowed, check_rate

router = APIRouter()
queues = defaultdict(set)


@dataclass
class Viewer:
    user: UUID
    device: UUID
    session: UUID
    family: UUID
    active_until: float = 0


# Like the existing message queues, these belong to the single ASGI worker.
# One verified subscription per tab. A user stays online until the last
# visible tab goes away. Never accept a user ID from a presence frame.
viewers: dict[asyncio.Queue, Viewer] = {}


def room_event(family, kind):
    for q, viewer in viewers.items():
        if viewer.family == family and not q.full():
            q.put_nowait((None, {"type": kind, "family": str(family)}))


def activity_changed(family):
    room_event(family, "activities")


def presence(family):
    return sorted({
        str(v.user) for v in viewers.values()
        if v.family == family and v.active_until > monotonic()
    })


def detach(q):
    viewer = viewers.pop(q, None)
    if viewer and viewer.active_until:
        room_event(viewer.family, "presence")


def disconnect(**scope):
    for q, viewer in list(viewers.items()):
        if all(getattr(viewer, field) == value for field, value in scope.items()):
            detach(q)
            if not q.full():
                q.put_nowait((None, {"type": "disconnect"}))


def notify(users, cid, event=None):
    for uid in users:
        for q in queues.get(uid, ()):
            if not q.full():
                q.put_nowait((cid, event or {"type": "sync"}))


@router.websocket("/ws")
async def stream(ws: WebSocket):
    raw = ws.cookies.get(cookie, "")
    try:
        client_ip = ws.client.host if ws.client else "unknown"
        check(
            raw
            and ws.headers.get("origin") in cfg.origins
            and await check_rate(("ws", client_ip), 20)
        )
        async with sessions() as db:
            s = await authenticate(db, raw)
            uid = s.user_id
            expires = s.expires
            family = ws.query_params.get("family")
            viewer = None
            if family:
                fid = UUID(family)
                check(s.device_id and await db.get(Member, (fid, uid)))
                viewer = Viewer(uid, s.device_id, s.id, fid)
    except (HTTPException, ValueError):
        return await ws.close(code=1008)
    if len(queues.get(uid, ())) >= 5:
        return await ws.close(code=1008)
    q = asyncio.Queue(64)
    queues[uid].add(q)
    if viewer:
        viewers[q] = viewer
    tasks = set()
    try:
        await ws.accept()
        incoming = asyncio.create_task(ws.receive())
        pending = asyncio.create_task(q.get())
        tasks = {incoming, pending}
        heartbeat = monotonic() + 20
        while True:
            done, _ = await asyncio.wait(
                tasks, timeout=max(0, heartbeat - monotonic()), return_when=asyncio.FIRST_COMPLETED
            )
            check(expires > now() and (not viewer or q in viewers))
            if viewer and 0 < viewer.active_until <= monotonic():
                viewer.active_until = 0
                room_event(viewer.family, "presence")
            if incoming in done:
                frame = incoming.result()
                if frame["type"] == "websocket.disconnect":
                    return
                status = frame.get("text")
                check(viewer and status in ("active", "away"))
                check(allowed(("visibility", uid), 120))
                changed = bool(viewer.active_until) != (status == "active")
                viewer.active_until = monotonic() + 45 if status == "active" else 0
                if changed:
                    room_event(viewer.family, "presence")
                incoming = asyncio.create_task(ws.receive())
                tasks = {incoming, pending}
            if monotonic() >= heartbeat:
                heartbeat = monotonic() + 20
                await asyncio.wait_for(ws.send_json({"type": "heartbeat"}), 5)
            if pending not in done:
                continue
            cid, event = pending.result()
            pending = asyncio.create_task(q.get())
            tasks = {incoming, pending}
            if event["type"] in ("presence", "activities"):
                check(viewer and event["family"] == str(viewer.family))
                if event["type"] == "presence":
                    event["online"] = presence(viewer.family)
                await asyncio.wait_for(ws.send_json(event), 5)
                continue
            async with sessions() as db:
                live = await authenticate(db, raw)
                if cid and (not live.device_id or not await db.get(Participant, (cid, uid))):
                    continue
            await asyncio.wait_for(ws.send_json(event), 5)
    except HTTPException:
        await ws.close(code=1008)
    except (WebSocketDisconnect, TimeoutError, OSError):
        pass
    finally:
        detach(q)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        queues[uid].discard(q)
        if not queues[uid]:
            del queues[uid]
