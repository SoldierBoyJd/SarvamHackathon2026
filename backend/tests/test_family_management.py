import json
from unittest.mock import Mock
from uuid import uuid4

from test_calls import socket
from test_device import binary, register
from test_sharing import apply, issue

from app import media


async def test_relationship_permissions_and_removal(group):
    owner, admin, guest, fid = group
    path = f"families/{fid}"
    members = path + "/members"
    target = f"{members}/{admin.uid}"
    change = {"relationship": "  Papa  "}
    assert (await admin.patch(target, json=change)).status_code == 403
    assert (await guest.patch(target, json=change)).status_code == 404
    for value in [" ", "x" * 81]:
        assert (await owner.patch(target, json={"relationship": value})).status_code == 422
    assert (await owner.patch(target, json=dict(change, role="owner"))).status_code == 422
    assert (await owner.patch(target, json=change)).is_success
    assert (await owner.patch(f"{members}/{owner.uid}", json={"relationship": "Mom"})).is_success
    people = {m["id"]: m for m in (await admin.get(members)).json()}
    assert people[admin.uid]["role"] == "member"
    assert people[admin.uid]["relationship"] == "Papa"
    assert people[owner.uid]["role"] == "owner"
    assert (await owner.patch(target, json={"relationship": None})).is_success
    assert (await owner.patch(target, json={"role": "administrator"})).is_success
    assert (await admin.patch(target, json=change)).status_code == 403
    assert (await admin.delete(path)).status_code == 403
    assert (await admin.delete(f"{members}/{owner.uid}")).status_code == 403
    assert (await owner.delete(f"{members}/{owner.uid}")).status_code == 403
    assert (await owner.patch(path, json={"name": "Garden"})).is_success
    assert (await admin.get(path)).json()["name"] == "Garden"
    async with socket("ws", admin) as (_, receive):
        assert (await receive())["type"] == "websocket.accept"
        assert (await owner.delete(target)).is_success
        assert json.loads((await receive())["text"])["type"] == "families"
    assert (await admin.get(members)).status_code == 404
    assert (await admin.get("auth/me")).is_success
    assert len((await owner.get(members)).json()) == 1


async def test_delete_populated_family(group, monkeypatch):
    owner, member, outsider, fid = group
    path = f"families/{fid}"
    other = (await owner.post("families", json={"name": "Other home"})).json()
    assert (await outsider.delete(path)).status_code == 404
    assert (await member.delete(path)).status_code == 403
    assert (await owner.patch(path, json={"name": "Sunset House"})).is_success
    link = await issue(owner, fid)
    await apply(outsider, link["code"])
    for user in (owner, member):
        await register(user)
    chat = await owner.post(
        "conversations",
        json={"kind": "direct", "family_id": fid, "participant_ids": [owner.uid, member.uid]},
    )
    cid = chat.json()["id"]
    envelope = {"protocol": "mls10", "ciphertext": binary()}
    sent = await owner.post(
        "sync/push",
        json={
            "operation_type": "message.send",
            "device_id": owner.did,
            "operation_id": str(uuid4()),
            "schema_version": 1,
            "resource_id": cid,
            "payload": envelope,
            "client_timestamp": "2026-01-01T00:00:00Z",
        },
    )
    assert (
        await member.post(f"messages/{sent.json()['id']}/receipts", json={"state": "read"})
    ).is_success
    assert (
        await owner.post("calls?include_ice=false", json={"conversation_id": cid, "mode": "voice"})
    ).is_success
    storage = Mock()
    storage.generate_presigned_url.return_value = "https://storage.test"
    storage.head_object.return_value = {"ContentLength": 100, "ContentType": media.mime}
    storage.delete_objects.return_value = {}
    monkeypatch.setattr(media, "client", lambda: storage)
    aid = (await owner.post("media/upload-session", json={"family_id": fid, "size": 100})).json()[
        "id"
    ]
    assert (await owner.post(f"media/{aid}/finalize")).is_success
    item = await owner.post(
        f"{path}/memories",
        json={
            **envelope,
            "kind": "recipes",
            "day": "2026-01-01",
            "attachment_ids": [aid],
        },
    )
    assert (await member.post(f"memories/{item.json()['id']}/responses", json=envelope)).is_success
    result = await owner.delete(path)
    assert result.is_success, result.text
    assert storage.delete_objects.call_args.kwargs["Delete"]["Objects"] == [
        {"Key": f"private/{fid}/{aid}"}
    ]
    assert (await owner.get("families")).json() == [other]
    assert (await member.get("families")).json() == []
    assert (await member.get("auth/me")).is_success
    assert (await owner.get(path)).status_code == 404
    assert (await outsider.get("sharing/requests")).json() == []
    assert (await member.get(f"conversations/{cid}/messages")).status_code == 404
    assert (await owner.delete(path)).status_code == 404
