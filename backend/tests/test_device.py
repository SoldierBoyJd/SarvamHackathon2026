import base64
import secrets


def binary():
    return base64.b64encode(secrets.token_bytes(32)).decode()


async def register(c):
    r = await c.post(
        "devices/register", json={"name": "phone", "platform": "web", "public_identity": binary()}
    )
    assert r.status_code == 201, r.text
    c.did = r.json()["id"]


async def test_devices(group):
    a, b, c, fid = group
    for client in (a, b, c):
        assert (await client.get("devices/current")).json() is None
        await register(client)
        assert (await client.get("devices/current")).json()["id"] == client.did
    d = "devices/" + a.did
    path = f"families/{fid}/{d}/claim"
    data = {"protocol": "mls10", "data": binary()}
    assert (await a.post(d + "/key-packages", json=data)).is_success
    assert (await c.post(path)).status_code == 404
    assert (await b.post(path)).json() == data
    assert (await b.post(path)).status_code == 404
    assert (await a.post(d + "/revoke")).is_success
    assert (await a.get("devices")).status_code == 401
