import asyncio
from collections import defaultdict

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from .auth import authenticate, cookie
from .core import cfg, check, now, sessions
from .devices import bound
from .models import Participant
from .rate import check_rate

router = APIRouter()
queues = defaultdict(set)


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
            bound(s)
            uid = s.user_id
            expires = s.expires
    except HTTPException:
        return await ws.close(code=1008)
    if len(queues.get(uid, ())) >= 5:
        return await ws.close(code=1008)
    q = asyncio.Queue(64)
    queues[uid].add(q)
    tasks = set()
    try:
        await ws.accept()
        incoming = asyncio.create_task(ws.receive())
        pending = asyncio.create_task(q.get())
        tasks = {incoming, pending}
        while True:
            done, _ = await asyncio.wait(tasks, timeout=20, return_when=asyncio.FIRST_COMPLETED)
            if incoming in done:
                if incoming.result()["type"] != "websocket.disconnect":
                    await ws.close(code=1008)
                return
            check(expires > now())
            if not done:
                await asyncio.wait_for(ws.send_json({"type": "heartbeat"}), 5)
                continue
            cid, event = pending.result()
            pending = asyncio.create_task(q.get())
            tasks = {incoming, pending}
            async with sessions() as db:
                await authenticate(db, raw)
                if cid and not await db.get(Participant, (cid, uid)):
                    continue
            await asyncio.wait_for(ws.send_json(event), 5)
    except HTTPException:
        await ws.close(code=1008)
    except (WebSocketDisconnect, TimeoutError, OSError):
        pass
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        queues[uid].discard(q)
        if not queues[uid]:
            del queues[uid]
