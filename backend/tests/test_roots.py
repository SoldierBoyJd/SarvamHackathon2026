import asyncio

from test_device import binary, register


async def test_roots(group):
    owner, member, outside, fid = group
    for client in group[:3]:
        await register(client)
    path = f"families/{fid}/roots"

    def draft(kind):
        return {"kind": kind, "day": "2026-12-01", "protocol": "mls10", "ciphertext": binary()}

    assert (await outside.get(path)).status_code == 404
    assert (await outside.post(path, json=draft("person"))).status_code == 404
    assert (await member.post(path, json=draft("theme"))).status_code == 403
    assert (await member.post(path, json=draft("binding"))).status_code == 403
    themes = await asyncio.gather(*(owner.post(path, json=draft("theme")) for _ in range(2)))
    assert sorted(r.status_code for r in themes) == [201, 409]
    profile = (await member.post(path, json=draft("profile"))).json()
    assert (await member.post(path, json=draft("profile"))).status_code == 409
    assert (await owner.post(path, json=draft("profile"))).is_success
    edit = dict(draft("profile"), version=1)
    assert (await owner.patch("roots/" + profile["id"], json=edit)).status_code == 403
    for kind in ["person", "connection", "origin", "tradition", "recipe", "milestone", "question", "story"]:
        created = await member.post(path, json=draft(kind))
        assert created.status_code == 201
        item = "roots/" + created.json()["id"]
        assert (await outside.get(item)).status_code == 404
        assert (await member.patch(item, json=dict(draft("theme"), version=1))).status_code == 422
        edit = dict(draft(kind), version=1)
        if kind == "connection":
            assert (await member.patch(item, json=edit)).status_code == 403
        if kind in {"person", "connection"}:
            assert (await member.delete(item)).status_code == 403
        assert (await owner.patch(item, json=edit)).is_success
        assert (await owner.patch(item, json=edit)).status_code == 409
        assert (await owner.delete(item)).is_success
    assert len((await member.get(path)).json()) == 3
    assert (await member.get(f"families/{fid}/memories")).json() == []
