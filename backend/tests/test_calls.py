import asyncio
import json
from contextlib import asynccontextmanager

from test_device import register

from app.auth import cookie
from app.main import app


@asynccontextmanager
async def socket(path, client=None, query=b""):
    incoming = asyncio.Queue()
    outgoing = asyncio.Queue()
    headers = [(b"origin", b"https://test")]
    if client:
        headers.append((b"cookie", f"{cookie}={client.cookies[cookie]}".encode()))
    scope = {
        "type": "websocket",
        "path": "/api/v1/" + path,
        "query_string": query,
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


async def test_calls(group, monkeypatch):
    from unittest.mock import AsyncMock

    from app import calls

    relay = AsyncMock(return_value=[{"urls":"stun:example.test"}])
    monkeypatch.setattr(calls, "ice_servers", relay)
    a, b, c, fid = group
    for client in group[:3]:
        await register(client)
    chat = await a.post(
        "conversations",
        json={"kind": "direct", "participant_ids": [a.uid, b.uid], "family_id": fid},
    )
    assert (await a.get("calls/ice")).json() == relay.return_value
    r = await a.post("calls?include_ice=false", json={"mode": "voice", "conversation_id": chat.json()["id"]})
    path = "calls/" + r.json()["id"]
    assert (await c.post(path + "/accept")).status_code == 404
    assert (await a.post(path + "/accept")).status_code == 403
    assert (await b.post(path + "/accept?include_ice=false")).json()["state"] == "active"
    assert (await a.get(path + "?include_ice=false")).json()["state"] == "active"
    assert relay.await_count == 1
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


async def test_group_calls_busy_history_and_late_join(group):
    a,b,c,fid = group
    invitation = (await a.post(f"families/{fid}/invitations",json={"recipient":c.uid})).json()
    assert (await c.post(f"invitations/{invitation['id']}/accept")).is_success
    for user in (a,b,c):
        await register(user)
    chat = await a.post("conversations",json={
        "kind":"group","participant_ids":[a.uid,b.uid,c.uid],"family_id":fid,
    })
    body={"mode":"video","conversation_id":chat.json()["id"]}
    r = await a.post("calls",json=body)
    assert r.is_success, r.text
    cid = r.json()["id"]
    path="calls/"+cid
    assert (await a.get("calls/live")).json() is None
    assert (await b.get("calls/live")).json()["caller"] == a.uid
    assert (await c.post("calls",json=body)).json()["error"] == "busy"
    assert (await b.post(path+"/accept")).is_success
    assert (await c.get("calls/live")).json()["state"] == "incoming"
    async with socket(path+"/signaling",c) as (_,recv):
        assert (await recv())["type"] == "websocket.close"
    assert (await c.post(path+"/accept")).is_success
    async with (
        socket(path+"/signaling",a) as (send,first),
        socket(path+"/signaling",b) as (_,second),
        socket(path+"/signaling",c) as (_,third),
    ):
        for recv in (first,second,third):
            assert (await recv())["type"] == "websocket.accept"
            frames=[json.loads((await recv())["text"]) for i in range(2)]
            assert all(f["type"]=="ready" for f in frames)
            assert frames[0]["peer"]!=frames[1]["peer"]
        frame={"type":"media","data":"{}","target":c.uid}
        await send.put({"type":"websocket.receive","text":json.dumps(frame)})
        assert json.loads((await third())["text"]) == {"type":"media","data":"{}","peer":a.uid}
        assert (await a.post(path+"/end")).json()["state"] == "active"
        assert (await a.get(path)).json()["state"] == "left"
        assert (await a.post(path+"/end")).json()["state"] == "left"
        assert (await b.get(path)).json()["state"]=="active"
        assert (await c.post(path+"/end")).json()["state"]=="ended"
    assert (await b.get(path)).json()["state"] == "ended"
    assert (await b.get(f"calls/history?family_id={fid}")).json()[0]["id"] == cid
    assert (await b.post("calls",json=body)).is_success


async def test_crossed_calls_and_decline(group):
    a,b,_,fid=group
    for user in (a,b):
        await register(user)
    chat = await a.post("conversations",json={
        "kind":"direct","participant_ids":[a.uid,b.uid],"family_id":fid,
    })
    body={"mode":"voice","conversation_id":chat.json()["id"]}
    result = await asyncio.gather(a.post("calls", json=body), b.post("calls", json=body))
    assert sorted(r.status_code for r in result) == [200, 409]
    guest = b if result[0].is_success else a
    incoming = (await guest.get("calls/live")).json()
    path = "calls/" + incoming["id"]
    assert (await guest.post(path + "/reject")).json()["state"] == "rejected"
    assert (await guest.get("calls/live")).json() is None
    assert (await guest.post(path + "/accept")).status_code == 409
    assert (await a.post("calls", json=body)).is_success


async def test_concurrent_end_and_late_status(group):
    a, b, outside, fid = group
    for user in (a, b, outside):
        await register(user)
    chat = (
        await a.post(
            "conversations",
            json={
                "kind": "direct",
                "participant_ids": [a.uid, b.uid],
                "family_id": fid,
            },
        )
    ).json()
    call = await a.post("calls", json={"mode": "video", "conversation_id": chat["id"]})
    path = "calls/" + call.json()["id"]
    assert (await b.post(path + "/accept")).is_success
    responses = await asyncio.gather(a.post(path + "/end"), b.post(path + "/end"))
    for response in [
        *responses,
        await b.post(path + "/end"),
        await a.get(path + "?include_ice=false"),
        await b.get(path),
    ]:
        assert response.status_code == 200
        assert response.json()["state"] == "ended"
        assert "ice_servers" not in response.json()
    assert (await outside.get(path)).status_code == 404
    assert (await outside.post(path + "/end")).status_code == 404
    assert (await b.post(path + "/accept")).status_code == 409


async def test_expired_peer_does_not_block_redial(group):
    from datetime import timedelta
    from uuid import UUID

    from app.core import now, sessions
    from app.models import CallSeat

    a, b, _, fid = group
    for user in (a, b):
        await register(user)
    chat = await a.post(
        "conversations",
        json={
            "kind": "direct",
            "participant_ids": [a.uid, b.uid],
            "family_id": fid,
        },
    )
    body = {"mode": "voice", "conversation_id": chat.json()["id"]}
    cid = (await a.post("calls", json=body)).json()["id"]
    path = "calls/" + cid
    assert (await b.post(path + "/accept")).is_success
    async with sessions.begin() as db:
        seat = await db.get(CallSeat, (UUID(cid), UUID(b.uid)))
        seat.expires = now() - timedelta(seconds=1)
    assert (await a.get(path)).json()["state"] == "ended"
    assert (await b.post(path + "/end")).json()["state"] == "ended"
    assert (await a.post("calls", json=body)).is_success
