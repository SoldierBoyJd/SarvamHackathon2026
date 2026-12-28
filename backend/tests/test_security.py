from datetime import timedelta
from unittest.mock import Mock
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException

from app import auth
from app.core import now


def test_signed_identity(monkeypatch):
    key = ec.generate_private_key(ec.SECP256R1())
    keys = Mock()
    keys.get_signing_key_from_jwt.return_value.key = key.public_key()
    monkeypatch.setattr(auth, "keys", keys)
    claims = {
        "iss": auth.issuer,
        "sub": str(uuid4()),
        "aud": "authenticated",
        "session_id": str(uuid4()),
        "role": "authenticated",
        "iat": now(),
        "exp": now() + timedelta(minutes=2),
    }
    token = jwt.encode(claims, key, algorithm="ES256")
    assert str(auth.verify(token)[0]) == claims["sub"]
    for field, value in [
        ("iss", "wrong"),
        ("aud", "wrong"),
        ("role", "anon"),
        ("exp", now() - timedelta(seconds=5)),
    ]:
        with pytest.raises(HTTPException):
            auth.verify(jwt.encode({**claims, field: value}, key, algorithm="ES256"))
    keys.get_signing_key_from_jwt.return_value.key = ec.generate_private_key(
        ec.SECP256R1()
    ).public_key()
    with pytest.raises(HTTPException):
        auth.verify(token)


async def test_privacy(clients):
    c = await clients()
    assert (await c.get("https://test/ready")).status_code == 200
    response = await c.post("devices/register", json={"private_key": "never-log-me"})
    assert response.status_code == 422 and "never-log-me" not in response.text
    assert (await c.post("auth/logout", headers={"Origin": "https://other"})).status_code == 403
    assert (await c.post("auth/logout", content=b"a" * 1500001)).status_code == 413


async def test_session_window_and_lookup_count(clients, monkeypatch):
    from sqlalchemy import event
    from test_device import register

    from app.core import engine

    client = await clients()
    await register(client)
    family = (await client.post("families", json={"name": "Test Home"})).json()
    stamp = now()
    monkeypatch.setattr(auth, "now", lambda: stamp + timedelta(days=29))
    reads = []

    def track(conn, cursor, statement, *args):
        if statement.lstrip().upper().startswith("SELECT"):
            reads.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", track)
    try:
        r = await client.get("auth/me?include_families=true")
        assert r.json()["families"] == [family]
        assert r.json()["device_id"] == client.did
        assert len(reads) == 1
        assert (await client.get("auth/me", headers={"Cookie": "apnaa=bad"})).status_code == 401
        assert len(reads) == 1
        monkeypatch.setattr(auth, "now", lambda: stamp + timedelta(days=30))
        assert (await client.get("auth/me")).status_code == 401
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", track)


async def test_password_recovery_revokes_only_verified_account(clients):
    first, second = await clients(), await clients()
    result = await second.post("auth/sessions/revoke", json={"access_token": first.uid})
    assert result.is_success
    assert (await first.get("auth/me")).status_code == 401
    assert (await second.get("auth/me")).is_success


async def test_rotation(clients, monkeypatch):
    from uuid import UUID

    from test_device import register

    client = await clients()
    await register(client)
    previous = client.cookies[auth.cookie]
    expiry = (await client.get("auth/me")).json()["expires"]
    monkeypatch.setattr(
        auth, "verify", lambda raw: (UUID(client.uid), UUID(client.uid), now() + timedelta(hours=1))
    )
    rotated = await client.post("auth/session/exchange", json={"access_token": str(uuid4())})
    assert rotated.status_code == 200
    assert rotated.json()["expires"] == expiry
    assert "HttpOnly" in rotated.headers["set-cookie"] and "Secure" in rotated.headers["set-cookie"]
    assert (await client.get("devices")).json()[0]["id"] == client.did
    assert (
        await client.get("auth/me", headers={"Cookie": f"{auth.cookie}={previous}"})
    ).status_code == 401
    await client.post(f"devices/{client.did}/revoke")
    assert (
        await client.post("auth/session/exchange", json={"access_token": str(uuid4())})
    ).status_code == 401
