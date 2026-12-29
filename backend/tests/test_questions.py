import json

from test_calls import socket
from test_device import binary, register


async def test_latest_question_permissions_cursor_and_notifications(group):
    a, b, c, fid = group
    for user in (a, b, c):
        await register(user)
    url = f"families/{fid}/activities"
    query = f"family={fid}".encode()
    async with socket("ws", c, query) as (_, receive):
        assert (await receive())["type"] == "websocket.close"
    async with socket("ws", b, query) as (_, receive):
        assert (await receive())["type"] == "websocket.accept"

        async def changed():
            assert json.loads((await receive())["text"]) == {"type": "activities", "family": fid}

        envelope = {"protocol": "mls10", "ciphertext": binary()}
        draft = dict(envelope, kind="daily_question", day="2026-12-29")
        ids = []
        for day in ("2026-12-30", "2026-12-29", "2026-12-29"):
            item = (await a.post(url, json=dict(draft, day=day))).json()
            ids.append(item["id"])
            await changed()
        first = (await b.get(url + "?limit=2")).json()
        assert [r["id"] for r in first] == ids[:0:-1]
        page = (await b.get(url + "?before=" + ids[1])).json()
        assert [r["id"] for r in page] == ids[:1]
        path = "activities/" + ids[2]
        assert (await b.post(path + "/responses", json=envelope)).is_success
        await changed()
        edit = dict(draft, version=1, ciphertext=binary())
        assert (await b.patch(path, json=edit)).status_code == 403
        assert (await b.delete(path)).status_code == 403
        assert (await a.patch(path, json=edit)).json()["version"] == 2
        await changed()
        assert (await a.patch(path, json=edit)).status_code == 409
        assert (await a.delete(path + "?version=1")).status_code == 409
        assert len((await b.get(path + "/responses")).json()) == 1
        assert (await a.delete(path)).is_success
        await changed()
        assert (await b.get(url)).json()[0]["id"] == ids[1]


async def test_visibility_across_tabs_and_removal(group):
    a, b, _, fid = group
    await register(a)
    await register(b)
    query = f"family={fid}".encode()

    async def visible(send, active=True):
        await send.put({"type": "websocket.receive", "text": "active" if active else "away"})

    async with socket("ws", a, query) as (send, receive):
        assert (await receive())["type"] == "websocket.accept"

        async def snapshot(*users):
            data = json.loads((await receive())["text"])
            assert data == {"type": "presence", "family": fid, "online": sorted(users)}

        await visible(send)
        await snapshot(a.uid)
        async with socket("ws", b, query) as (one, first), socket("ws", b, query) as (two, second):
            assert (await first())["type"] == "websocket.accept"
            assert (await second())["type"] == "websocket.accept"
            await visible(one)
            await snapshot(a.uid, b.uid)
            await visible(two)
            await snapshot(a.uid, b.uid)
            await visible(one, False)
            await snapshot(a.uid, b.uid)
            await visible(two, False)
            await snapshot(a.uid)
            await visible(one)
            await snapshot(a.uid, b.uid)
            assert (await a.delete(f"families/{fid}/members/{b.uid}")).is_success
            await snapshot(a.uid)
