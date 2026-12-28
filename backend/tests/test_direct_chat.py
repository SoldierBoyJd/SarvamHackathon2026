import asyncio

from test_device import register


async def test_direct_chat_reuses_only_the_same_pair(group):
    a, b, other, fid = group
    await register(a)
    await register(b)
    body = {"kind": "direct", "family_id": fid, "participant_ids": [a.uid, b.uid]}
    first, second = await asyncio.gather(
        a.post("conversations", json=body),
        b.post("conversations", json={**body, "participant_ids": [b.uid, a.uid]}),
    )
    assert first.is_success and second.is_success
    assert first.json()["id"] == second.json()["id"]
    assert len((await a.get("conversations", params={"family_id": fid})).json()) == 1
    assert (
        await a.post("conversations", json={**body, "participant_ids": [a.uid, other.uid]})
    ).status_code == 403
