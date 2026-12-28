import asyncio
import json
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import event
from test_calls import socket
from test_device import binary, register

from app import calls, speech
from app.auth import cookie
from app.core import cfg, engine


def options(**overrides):
    return {
        "operation_id": str(uuid4()),
        "consent_id": str(uuid4()),
        "share_with_sarvam": True,
        "target": "gu-IN",
        "spoken": True,
        **overrides,
    }


@pytest.fixture
def provider(monkeypatch, group):
    requests = []
    monkeypatch.setattr(cfg, "sarvam_key", SecretStr("test-only"))
    monkeypatch.setattr(cfg, "max_milli_per_clip", 10)
    monkeypatch.setattr(cfg, "max_milli_per_translate", 5)
    monkeypatch.setattr(cfg, "max_milli_per_speech", 5)

    def mock(req):
        assert req.headers["api-subscription-key"] == "test-only"
        requests.append(req.url.path)
        if req.url.path == "/speech-to-text":
            assert b"saaras:v4" in req.content and b"RIFF" in req.content
            return httpx.Response(
                200, json={"request_id": "id", "transcript": "hello", "language_code": "en-IN"}
            )
        if req.url.path == "/translate":
            assert json.loads(req.content)["model"] == "mayura:v1"
            return httpx.Response(200, json={"translated_text": "નમસ્તે"})
        assert req.url.path == "/text-to-speech"
        assert json.loads(req.content)["model"] == "bulbul:v3"
        return httpx.Response(200, json={"audios": ["YQ=="]})

    client = httpx.AsyncClient
    monkeypatch.setattr(
        speech.httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(mock), **kw)
    )
    return requests


async def test_voice_note_consent_models_and_replay(group, provider, monkeypatch):
    user = group[0]
    await register(user)
    path = "ai/voice-translation"
    body = options(pcm16=binary())
    assert (await user.post(path, json=dict(body, share_with_sarvam=False))).status_code == 403
    assert (await user.post(path, json=dict(body, target="bad"))).status_code == 422
    assert not provider
    result = await user.post(path, json=body)
    assert result.json() == {"request_id": "id", "text": "નમસ્તે", "audio": "YQ=="}
    assert (await user.post(path, json=body)).status_code == 409
    assert provider == ["/speech-to-text", "/translate", "/text-to-speech"]
    provider.clear()
    result = await user.post(path, json=options(pcm16=binary(), target="en-IN", spoken=False))
    assert result.json()["audio"] is None
    assert provider == ["/speech-to-text"]
    monkeypatch.setattr(cfg, "max_milli_per_clip", 0)
    assert (await user.post(path, json=options(pcm16=binary()))).status_code == 503
    assert len(provider) == 1


class Upstream:
    def __init__(self):
        self.queue = asyncio.Queue()
        self.sent = []
        self.queue.put_nowait({"event": "session.begin"})

    async def send(self, data):
        self.sent.append(data)
        if len(self.sent) == 10:
            await self.queue.put(
                {"event": "transcript.final", "language": "en-IN", "text": "hello"}
            )

    def __aiter__(self):
        return self

    async def __anext__(self):
        return json.dumps(await self.queue.get())


async def test_live_translation_and_query_count(group, provider, monkeypatch):
    a, b, c, fid = group
    for user in group[:3]:
        await register(user)
    chat = await a.post(
        "conversations",
        json={"kind": "direct", "family_id": fid, "participant_ids": [a.uid, b.uid]},
    )
    call = await a.post(
        "calls?include_ice=false", json={"mode": "video", "conversation_id": chat.json()["id"]}
    )
    cid = call.json()["id"]
    assert (await b.post(f"calls/{cid}/accept?include_ice=false")).is_success
    path = f"ai/calls/{cid}/translate"
    upstream = Upstream()

    @asynccontextmanager
    async def connect(url, **kwargs):
        assert "model=saaras:v4" in url and "mode=transcribe" in url
        assert kwargs["additional_headers"]["api-subscription-key"] == "test-only"
        provider.append("stream")
        yield upstream

    monkeypatch.setattr(speech, "connect", connect)
    for user, body in [
        (a, options(speaker=b.uid, share_with_sarvam=False)),
        (c, options(speaker=b.uid)),
        (a, options(speaker=c.uid)),
    ]:
        async with socket(path, user) as (send, receive):
            assert (await receive())["type"] == "websocket.accept"
            await send.put({"type": "websocket.receive", "text": json.dumps(body)})
            assert json.loads((await receive())["text"])["type"] == "error"
    assert not provider

    statements = []

    def count(conn, cursor, statement, *args):
        statements.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", count)
    try:
        await calls.peer(a.cookies[cookie], UUID(cid), True)
        assert len(statements) == 1 and statements[0].startswith("UPDATE")
        async with socket(path, a) as (send, receive):
            assert (await receive())["type"] == "websocket.accept"
            await send.put(
                {"type": "websocket.receive", "text": json.dumps(options(speaker=b.uid))}
            )
            assert json.loads((await receive())["text"]) == {"type": "ready"}
            statements.clear()
            for _ in range(10):
                await send.put({"type": "websocket.receive", "bytes": bytes(2560)})
            assert json.loads((await receive())["text"]) == {"type": "caption", "text": "નમસ્તે"}
            assert json.loads((await receive())["text"]) == {"type": "voice", "audio": "YQ=="}
            assert not statements
            assert provider == ["stream", "/translate", "/text-to-speech"]
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", count)
    assert (await a.post(f"calls/{cid}/end")).is_success
    async with socket(path, a) as (send, receive):
        await receive()
        await send.put({"type": "websocket.receive", "text": json.dumps(options(speaker=b.uid))})
        assert json.loads((await receive())["text"])["error"] == "call_closed"
    assert provider.count("stream") == 1
