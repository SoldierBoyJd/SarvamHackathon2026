import os
from contextlib import AsyncExitStack
from datetime import timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from cryptography.fernet import Fernet

url = os.getenv("TEST_DATABASE_URL")
os.environ.update(
    ENVIRONMENT="test",
    DATABASE_URL=url or "postgresql+asyncpg://localhost/test",
    SESSION_SECRET="t" * 40,
    FAMILY_CONTENT_KEYS=Fernet.generate_key().decode(),
    ORIGINS='["https://test"]',
    COOKIE_SECURE="true",
)
from app import auth
from app.core import engine, now
from app.main import app
from app.rate import limits


@pytest.fixture
async def clients(monkeypatch):
    if not url:
        pytest.skip("requires migrated TEST_DATABASE_URL")
    limits.clear()
    monkeypatch.setattr(
        auth, "verify", lambda raw: (UUID(raw), UUID(raw), now() + timedelta(minutes=20))
    )
    async with AsyncExitStack() as stack:

        async def login(uid=None):
            c = await stack.enter_async_context(
                httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app),
                    base_url="https://test/api/v1/",
                    headers={"Origin": "https://test", "X-Apnaa": "1"},
                )
            )
            c.uid = uid or str(uuid4())
            r = await c.post("auth/session/exchange", json={"access_token": c.uid})
            assert r.status_code == 200, r.text
            return c

        yield login
    await engine.dispose()


@pytest.fixture
async def group(clients):
    a, b, c = [await clients() for _ in range(3)]
    fid = (await a.post("families", json={"name": "Home"})).json()["id"]
    path = "families/" + fid
    r = await a.post(path + "/invitations", json={"recipient": b.uid})
    invite = "invitations/" + r.json()["id"] + "/accept"
    assert (await c.post(invite)).status_code == 404
    assert (await b.post(invite)).is_success
    assert (await b.post(invite)).status_code == 409
    return a, b, c, fid
