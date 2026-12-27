import asyncio
import json
from contextlib import asynccontextmanager

from test_device import register

from app.auth import cookie
from app.main import app


@asynccontextmanager
async def socket(path, client=None):
    incoming = asyncio.Queue()
    outgoing = asyncio.Queue()
    headers = [(b"origin", b"https://test")]
    if client:
        headers.append((b"cookie", f"{cookie}={client.cookies[cookie]}".encode()))
    scope = {
        "type": "websocket",
        "path": "/api/v1/" + path,
        "query_string": b"",
        "headers": headers,
        "client": ("127.0.0.1", 80),
        "scheme": "wss",
    }
    task = asyncio.create_task(app(scope, incoming.get, outgoing.put))
    await incoming.put({"type": "websocket.connect"})

    async def receive():
        return await asyncio.wait_for(outgoing.get(), 3)

    try:
        yield incoming, receive
    finally:
        await incoming.put({"type": "websocket.disconnect", "code": 1000})
        await asyncio.wait_for(task, 3)


async def test_socket_denied():
    async with socket("ws") as (_, receive):
        assert (await receive())["type"] == "websocket.close"


async def test_calls(group):
    a, b, c, fid = group
    for client in group[:3]:
        await register(client)
    chat = await a.post(
        "conversations",
        json={"kind": "direct", "participant_ids": [a.uid, b.uid], "family_id": fid},
    )
    r = await a.post("calls", json={"mode": "voice", "conversation_id": chat.json()["id"]})
    path = "calls/" + r.json()["id"]
    assert (await c.post(path + "/accept")).status_code == 404
    assert (await a.post(path + "/accept")).status_code == 403
    assert (await b.post(path + "/accept")).json()["state"] == "active"
    async with (
        socket(path + "/signaling", a) as (send, first),
        socket(path + "/signaling", b) as (_, second),
    ):
        assert (await first())["type"] == "websocket.accept"
        assert (await second())["type"] == "websocket.accept"
        assert json.loads((await first())["text"])["type"] == "ready"
        assert json.loads((await second())["text"])["type"] == "ready"
        frame = {"type": "ice", "data": "candidate"}
        await send.put({"type": "websocket.receive", "text": json.dumps(frame)})
        assert json.loads((await second())["text"]) == frame
        assert (await a.post(path + "/end")).json()["state"] == "ended"
        await send.put({"type": "websocket.receive", "text": json.dumps(frame)})
        assert (await first())["type"] == "websocket.close"
    assert (await b.post(path + "/accept")).status_code == 409


async def test_notification_rechecks_session(group):
    from uuid import UUID

    from app.realtime import queues

    a, b, _, fid = group
    await register(a)
    await register(b)
    chat = await a.post(
        "conversations",
        json={"kind": "direct", "participant_ids": [a.uid, b.uid], "family_id": fid},
    )
    async with socket("ws", b) as (_, receive):
        assert (await receive())["type"] == "websocket.accept"
        start = {"mode": "voice", "conversation_id": chat.json()["id"]}
        call = await a.post("calls", json=start)
        assert json.loads((await receive())["text"])["id"] == call.json()["id"]
        await b.post("auth/logout")
        await a.post("calls/" + call.json()["id"] + "/end")
        assert (await receive())["type"] == "websocket.close"
    assert UUID(b.uid) not in queues
