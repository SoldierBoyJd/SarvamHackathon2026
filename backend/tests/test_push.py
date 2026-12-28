import base64
import json
import secrets
from uuid import uuid4

import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from pydantic import SecretStr
from test_calls import socket
from test_device import binary, register

from app.core import cfg


def encode(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def public(key):
    return encode(
        key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
    )


async def test_message_notifications(group, monkeypatch):
    sender, recipient, other, fid = group
    for client in group[:3]:
        await register(client)
    key = ec.generate_private_key(ec.SECP256R1())
    monkeypatch.setattr(cfg, "vapid_public_key", public(key))
    monkeypatch.setattr(
        cfg,
        "vapid_private_key",
        SecretStr(encode(key.private_numbers().private_value.to_bytes(32, "big"))),
    )
    monkeypatch.setattr(cfg, "vapid_subject", "mailto:testing@example.org")
    sent = []
    status = 201

    def intercept(self, request, **kwargs):
        assert kwargs["allow_redirects"] is False
        assert request.headers["Content-Encoding"] == "aes128gcm"
        assert request.headers["Authorization"].startswith("vapid ")
        sent.append(request.url)
        response = requests.Response()
        response.status_code = status
        response._content = b""
        return response

    monkeypatch.setattr(requests.Session, "send", intercept)

    async def subscribe(client):
        keys = {
            "p256dh": public(ec.generate_private_key(ec.SECP256R1())),
            "auth": encode(secrets.token_bytes(16)),
        }
        url = "https://fcm.googleapis.com/fcm/send/" + client.did
        r = await client.post("push/subscribe", json={"endpoint": url, "keys": keys})
        assert r.status_code == 200, r.text
        return url, keys

    await subscribe(sender)
    url, keys = await subscribe(recipient)
    await subscribe(other)
    monkeypatch.setattr(cfg, "reminder_secret", SecretStr("a" * 40))
    path = "push/reminders/dispatch"
    headers = {"Authorization": "Bearer " + "a" * 40}
    assert (await sender.post(path, json={})).status_code == 403
    assert (await recipient.get("push/status")).json()["reminder"] == "off"
    assert (await recipient.post("push/reminders", json={"cadence": "daily"})).is_success
    assert (await sender.get("push/status")).json()["reminder"] == "off"
    for _ in range(2):
        assert (await sender.post(path, headers=headers, json={})).is_success
    assert sent == [url]
    sent.clear()
    assert (await recipient.post("push/reminders", json={"cadence": "off"})).is_success
    for bad in (
        "https://127.0.0.1/test",
        "https://fcm.googleapis.com@localhost/x",
        "https://attacker.test/test",
        "http://fcm.googleapis.com/test",
    ):
        assert (
            await recipient.post("push/subscribe", json={"endpoint": bad, "keys": keys})
        ).status_code == 422

    chat = await sender.post(
        "conversations",
        json={"kind": "direct", "family_id": fid, "participant_ids": [sender.uid, recipient.uid]},
    )
    cid = chat.json()["id"]
    body = {
        "operation_id": str(uuid4()),
        "device_id": sender.did,
        "operation_type": "message.send",
        "resource_id": cid,
        "schema_version": 1,
        "client_timestamp": "2026-12-01T00:00:00Z",
        "payload": {"protocol": "mls10", "ciphertext": binary()},
    }
    async with socket("ws", recipient) as (_, receive):
        assert (await receive())["type"] == "websocket.accept"
        message = await sender.post("sync/push", json=body)
        assert message.status_code == 200, message.text
        assert json.loads((await receive())["text"]) == {
            "type": "message",
            "thread": cid,
            "id": message.json()["id"],
        }
        assert (await sender.post("sync/push", json=body)).json() == message.json()
        assert sent == [url]
    status = 410
    second = await sender.post(
        f"conversations/{cid}/messages", json={**body, "operation_id": str(uuid4())}
    )
    assert second.is_success and sent == [url, url]
    assert not (await recipient.get("push/status")).json()["subscribed"]
    await subscribe(recipient)
    assert (await recipient.post("push/unsubscribe", json={})).is_success
    assert not (await recipient.get("push/status")).json()["subscribed"]
    await subscribe(recipient)
    assert (await recipient.post("auth/logout", json={})).is_success
    assert (await sender.post("sync/push", json={**body, "operation_id": str(uuid4())})).is_success
    assert sent == [url, url]
