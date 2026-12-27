import asyncio
from uuid import uuid4

from test_device import binary, register


async def test_retry(group):
    a, b, c, fid = group
    for client in group[:3]:
        await register(client)
    cid = (
        await a.post(
            "conversations",
            json={"kind": "direct", "participant_ids": [a.uid, b.uid], "family_id": fid},
        )
    ).json()["id"]
    assert (await b.get("conversations", params={"family_id": fid})).json()[0]["id"] == cid
    body = {
        "operation_type": "message.send",
        "device_id": a.did,
        "operation_id": str(uuid4()),
        "schema_version": 1,
        "resource_id": cid,
        "payload": {"protocol": "mls10", "ciphertext": binary()},
        "client_timestamp": "2026-01-01T00:00:00Z",
    }

    async def push():
        r = await a.post("sync/push", json=body)
        assert r.is_success, r.text
        return r.json()

    x, y = await asyncio.gather(push(), push())
    assert x == y
    body["payload"]["ciphertext"] = binary()
    assert (await a.post("sync/push", json=body)).status_code == 409
    body["operation_id"] = str(uuid4())
    z = await push()
    for n, expected in enumerate([x, z]):
        page = await b.get("sync/pull", params={"family_id": fid, "cursor": n, "limit": 1})
        assert page.json() == {"items": [expected], "cursor": n + 1}
    path = f"messages/{x['id']}/receipts"
    assert (await c.get(path)).status_code == 404
    for state in ["read", "delivered"]:
        assert (await b.post(path, json={"state": state})).is_success
    assert (await a.get(path)).json()[0]["state"] == "read"
    await a.delete(f"families/{fid}/members/{b.uid}")
    assert (await b.get(path)).status_code == 404
