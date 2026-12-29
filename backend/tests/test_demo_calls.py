import asyncio
import base64

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import func, select

from app import demo_calls as demo
from app.core import cfg, now, sessions
from app.main import app
from app.models import DemoCallUsage as Call
from app.rate import limits

START = {"name": "Aaji", "share_with_sarvam": True}
AUDIO = base64.b64encode(b"\xff\x18\x00\xe7" * 4000).decode()
TURN = {"pcm16": AUDIO, "translated": False, "share_with_sarvam": True}


@pytest.fixture
async def caller(clients, monkeypatch):
    limits.clear()
    monkeypatch.setattr(cfg, "sarvam_key", SecretStr("fake"))
    seen = []

    async def post(self, url, **kw):
        seen.append((str(url), kw))
        if "speech-to-text" in url:
            data = {"transcript": "How are you?", "request_id": "test"}
        elif "chat/completions" in url:
            data = {"choices": [{"message": {"content": "happy|" + ("छान " * 35) + "|Very well!"}}]}
        elif "translate" in url:
            data = {"translated_text": "Very well!", "request_id": "test"}
        else:
            data = {"audios": ["dGVzdA=="]}
        return httpx.Response(200, json=data, request=httpx.Request("POST", "https://mock"))

    original = httpx.AsyncClient.post

    async def route(self, url, **kw):
        if self.base_url.host == "test":
            return await original(self, url, **kw)
        return await post(self, url, **kw)

    monkeypatch.setattr(httpx.AsyncClient, "post", route)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="https://test/api/v1/demo/calls/",
        headers={"Origin": "https://test", "X-Apnaa": "1"},
    ) as client:
        yield client, seen


async def test_consent_and_limits(caller):
    c, seen = caller
    assert (await c.post("start", json={**START, "share_with_sarvam": False})).status_code == 403
    first = await c.post("start", json=START)
    assert first.status_code == 200, first.text
    assert (await c.post("start", json={**START, "name": "Baba"})).status_code == 200
    assert (await c.post("start", json=START)).status_code == 429
    payload = {**TURN, "token": first.json()["token"]}
    long = base64.b64encode(b"00" * 160001).decode()
    assert (await c.post("turn", json={**payload, "pcm16": long})).status_code == 422
    assert (await c.post("turn", json={**payload, "share_with_sarvam": False})).status_code == 403
    assert (await c.post("turn", json={**payload, "token": "bad"})).status_code == 403
    silent = base64.b64encode(bytes(16000)).decode()
    assert (await c.post("turn", json={**payload, "pcm16": silent})).json()["error"] == "no_speech"
    assert not seen
    for i in range(5):
        a, b = await asyncio.gather(c.post("turn", json=payload), c.post("turn", json=payload))
        assert sorted([a.status_code, b.status_code]) == [200, 409], (a.text, b.text)
        reply = (a if a.status_code == 200 else b).json()
        assert len(reply["mr"]) <= 100 and reply["turn"] == i + 1
        payload["token"] = reply["token"]
    assert (await c.post("turn", json=payload)).status_code == 429
    assert len(seen) == 15
    assert len(seen[-2][1]["json"]["messages"]) == 6
    dub = {"token": payload["token"], "share_with_sarvam": True}
    assert (await c.post("dub", json=dub)).json()["text"] == "Very well!"
    assert (await c.post("dub", json=dub)).status_code == 409
    assert len(seen) == 17


async def test_daily_budget_and_expiry(caller, monkeypatch):
    c, seen = caller
    async with sessions() as db:
        spent = (
            await db.scalar(select(func.sum(Call.reserved)).where(Call.day == now().date())) or 0
        )
    monkeypatch.setattr(cfg, "demo_daily_milli", spent + demo.TURN)
    a = (await c.post("start", json=START)).json()["token"]
    b = (await c.post("start", json=START)).json()["token"]
    import datetime

    saved = now()
    monkeypatch.setattr(demo, "now", lambda: saved - datetime.timedelta(seconds=35))
    expired = demo.ticket({"turn": 0})
    monkeypatch.setattr(demo, "now", now)
    assert (await c.post("turn", json={**TURN, "token": expired})).status_code == 403
    results = await asyncio.gather(
        *(c.post("turn", json={**TURN, "translated": True, "token": t}) for t in (a, b))
    )
    assert sorted(r.status_code for r in results) == [200, 429]
    assert len(seen) == 3 and seen[-1][1]["json"]["language_code"] == "en-IN"
    c.cookies.clear()
    assert (await c.post("start", json=START)).status_code == 429


async def test_failed_turn_cannot_rebill(caller, monkeypatch):
    c, seen = caller
    ticket = (await c.post("start", json=START)).json()

    async def fail(*args):
        raise httpx.ReadTimeout("private")

    monkeypatch.setattr(demo, "generate", fail)
    failed = await c.post("turn", json={**TURN, **ticket})
    assert failed.status_code == 502 and "private" not in failed.text
    assert (await c.post("turn", json={**TURN, **ticket})).status_code == 409
    assert len(seen) == 1
