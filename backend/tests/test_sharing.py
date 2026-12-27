import asyncio
import json
from datetime import timedelta
from uuid import UUID, uuid4

from test_calls import socket

from app import auth
from app.core import now, sessions
from app.models import HomeLink


async def home(owner):
    created = await owner.post("families", json={"name": "Sunset House"})
    return created.json()["id"]


async def issue(owner, fid, reusable=False):
    r = await owner.post(f"sharing/homes/{fid}/links", json={"reusable": reusable})
    assert r.status_code == 201, r.text
    return r.json()


async def apply(client, secret):
    p = await client.post("sharing/preview", json={"secret": secret})
    assert p.is_success, p.text
    info = p.json()
    assert info["family_name"] == "Sunset House"
    r = await client.post(
        f"sharing/links/{info['id']}/request",
        json={"proof": info["proof"], "relationship": "Cousin"},
    )
    assert r.is_success, r.text
    return r.json()["id"]


async def test_single_winner_and_notifications(clients):
    owner, a, b = [await clients() for _ in range(3)]
    fid = await home(owner)
    link = await issue(owner, fid)
    assert len(link["code"]) == 6 and link["code"].isdigit()
    async with socket("ws", owner) as (_, receive):
        assert (await receive())["type"] == "websocket.accept"
        first = await apply(a, link["code"])
        assert json.loads((await receive())["text"])["type"] == "invitations"
    second = await apply(b, link["token"])
    assert (await a.get("families")).json() == []
    assert (await a.get(f"sharing/homes/{fid}/manage")).status_code == 404
    assert (await a.post(f"sharing/requests/{first}/approve")).status_code == 404
    results = await asyncio.gather(
        *(owner.post(f"sharing/requests/{rid}/approve") for rid in [first, second])
    )
    assert sorted(r.status_code for r in results) == [200, 410]
    members = (await owner.get(f"families/{fid}/members")).json()
    assert len(members) == 2
    assert any(m["relationship"] == "Cousin" for m in members)
    assert (await b.post("sharing/preview", json={"secret": link["token"]})).status_code == 410


async def test_group_expiry_revocation_and_decline(clients):
    owner, a, b, c = [await clients() for _ in range(4)]
    fid = await home(owner)
    link = await issue(owner, fid, True)
    for guest in [a, b]:
        rid = await apply(guest, link["code"])
        assert (await owner.post(f"sharing/requests/{rid}/approve")).is_success
        assert (await guest.get("sharing/requests")).json()[0]["family_id"] == fid
    assert (await a.post(f"sharing/homes/{fid}/links", json={})).status_code == 403
    rid = await apply(c, link["token"])
    assert (await owner.post(f"sharing/requests/{rid}/decline")).is_success
    assert (await c.get("sharing/requests")).json()[0]["state"] == "declined"
    assert (await owner.post(f"sharing/links/{link['id']}/revoke")).is_success
    assert (await c.post("sharing/preview", json={"secret": link["code"]})).status_code == 410
    link = await issue(owner, fid)
    rid = await apply(c, link["token"])
    async with sessions.begin() as db:
        record = await db.get(HomeLink, UUID(link["id"]))
        record.expires = now() - timedelta(minutes=1)
    assert (await owner.post(f"sharing/requests/{rid}/approve")).status_code == 410


async def test_discovery_and_limits(clients, monkeypatch):
    async def verified(body, uid):
        return auth.digest("email:" + str(uid) + "@example.test")

    monkeypatch.setattr(auth, "verified_address", verified)
    owner, guest = await clients(), await clients()
    fid = await home(owner)
    name = "family_" + uuid4().hex[:8]
    path = f"sharing/homes/{fid}/direct"
    identity = {"username": name, "discoverable": True, "by_email": True}
    assert (await guest.patch("sharing/identity", json=identity)).is_success
    assert (await owner.patch("sharing/identity", json=identity)).status_code == 409
    assert (await owner.post(path, json={"address": "@" + name.upper()})).is_success
    inbox = (await guest.get("invitations")).json()
    assert len(inbox) == 1
    assert (await guest.post("invitations/" + inbox[0]["id"] + "/reject")).is_success
    for email in ["unknown@example.test", guest.uid + "@example.test"]:
        assert (await owner.post(path, json={"address": email})).json() is True
    assert len((await guest.get("invitations")).json()) == 1
    assert (await owner.get(f"sharing/homes/{fid}/manage")).json()["direct"] == []
    for email in ["unknown@example.test", guest.uid + "@example.test"]:
        assert (
            await owner.post(f"sharing/homes/{fid}/cancel-email", json={"address": email})
        ).json() is True
    assert (await guest.get("invitations")).json() == []
    for index in range(6):
        r = await guest.post("sharing/preview", json={"secret": "000000"})
        if index == 5:
            assert r.status_code == 429


async def test_replace_link_closes_previous_code_token_and_requests(clients):
    owner, visitor = await clients(), await clients()
    fid = await home(owner)
    original = await issue(owner, fid, True)
    await apply(visitor, original["code"])
    other = await home(owner)
    payload = {"replace": original["id"]}
    assert (await owner.post(f"sharing/homes/{other}/links", json=payload)).status_code == 404
    result = await owner.post(f"sharing/homes/{fid}/links", json=payload)
    assert result.status_code == 201
    new = result.json()
    assert new["reusable"] and new["code"] != original["code"]
    for secret in [original["code"], original["token"]]:
        assert (await visitor.post("sharing/preview", json={"secret": secret})).status_code == 410
    assert (await visitor.get("sharing/requests")).json()[0]["state"] == "closed"
    await apply(visitor, new["token"])
