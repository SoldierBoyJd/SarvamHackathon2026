import asyncio
from unittest.mock import Mock

from test_device import binary, register

from app import media


async def test_content(group, monkeypatch):
    a, b, c, fid = group
    for user in group[:3]:
        await register(user)
    client = Mock()
    client.generate_presigned_url.return_value = "https://storage.test"
    monkeypatch.setattr(media, "client", lambda: client)
    grant = (await a.post("media/upload-session", json={"family_id": fid, "size": 100})).json()
    assert grant["headers"]["If-None-Match"] == "*"
    path = "media/" + grant["id"]
    client.head_object.return_value = {"ContentLength": 90, "ContentType": media.mime}
    assert (await a.post(path + "/finalize")).status_code == 409
    assert (await a.post(path + "/retry")).is_success
    client.head_object.return_value["ContentLength"] = 100
    assert (await a.post(path + "/finalize")).is_success
    assert (await c.post(path + "/download-authorisation")).status_code == 404
    assert (await b.post(path + "/download-authorisation")).is_success
    envelope = {"protocol": "mls10", "ciphertext": binary()}
    draft = dict(**envelope, kind="recipes", day="2026-12-01")
    url = f"families/{fid}/memories"
    item = await a.post(url, json=dict(**draft, attachment_ids=[grant["id"]]))
    assert item.is_success, item.text
    assert (await b.get(url)).json() == [item.json()]
    path = "memories/" + item.json()["id"]
    edit = dict(**draft, version=1)
    assert (await b.patch(path, json=edit)).status_code == 403
    results = await asyncio.gather(*(a.patch(path, json=edit) for _ in range(2)))
    assert sorted(r.status_code for r in results) == [200, 409]
    act = await a.post(f"families/{fid}/activities", json=dict(draft, kind="daily_question"))
    path = "activities/" + act.json()["id"]
    assert (await b.post(path + "/responses", json=envelope)).is_success
    assert (await a.post(path + "/complete")).is_success
    assert (await b.post(path + "/responses", json=envelope)).status_code == 409
    for section, kind, count in [("events", "gathering", 1), ("memories", "everyday", 2)]:
        entry = await a.post(f"families/{fid}/{section}", json=dict(draft, kind=kind))
        assert not entry.json()["has_responses"]
        path = f"{section}/{entry.json()['id']}/responses"
        for _ in range(2):
            assert (await b.post(path, json=envelope)).is_success
        assert len((await a.get(path)).json()) == count
        assert (await b.get(f"{section}/{entry.json()['id']}")).json()["has_responses"]
        assert (await c.get(path)).status_code == 404
    batch = f"families/{fid}/memories/responses"
    ids = [("entry_ids", item.json()["id"]), ("entry_ids", entry.json()["id"])]
    assert (await c.get(batch, params=ids)).status_code == 404
    # The first memory has no responses, the last has two.
    grouped = (await b.get(batch, params=ids)).json()
    assert [row["entry_id"] for row in grouped] == [entry.json()["id"]] * 2
    assert (await b.get(batch, params=[("entry_ids", act.json()["id"])])).json() == []


async def test_add_and_remove_memory_files(group, monkeypatch):
    a, b, _, fid = group
    await register(a)
    await register(b)
    client = Mock()
    client.generate_presigned_url.return_value = "https://storage.test"
    client.head_object.return_value = {"ContentLength": 100, "ContentType": media.mime}
    monkeypatch.setattr(media, "client", lambda: client)
    entry = {"day": "2020-02-02", "kind": "everyday", "protocol": "mls10", "ciphertext": binary()}
    saved = (await a.post(f"families/{fid}/memories", json=entry)).json()
    path = "memories/" + saved["id"]
    grant = (await a.post("media/upload-session", json={"family_id": fid, "size": 100})).json()
    edit = dict(entry, attachment_ids=[grant["id"]], version=1)
    assert (await a.patch(path, json=edit)).status_code == 422
    assert (await a.post("media/" + grant["id"] + "/finalize")).is_success
    assert (await b.patch(path, json=edit)).status_code == 403
    other = (await a.post("families", json={"name": "Other house"})).json()["id"]
    different = (await a.post(f"families/{other}/memories", json=entry)).json()
    assert (await a.patch("memories/" + different["id"], json=edit)).status_code == 422
    assert (await a.patch(path, json=edit)).json()["attachment_ids"] == [grant["id"]]
    assert (await a.patch(path, json=edit)).status_code == 409
    assert (await b.get(path)).json()["attachment_ids"] == [grant["id"]]
    assert (await a.patch(path, json=dict(edit, version=2, attachment_ids=[]))).is_success
    assert (await b.get(path)).json()["attachment_ids"] == []
