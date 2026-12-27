import base64
import json
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app import ai, media
from app.core import cfg
from app.models import Attachment


async def test_sarvam_wire(monkeypatch):
    async def respond(request):
        assert str(request.url) == "https://api.sarvam.ai/speech-to-text"
        assert request.headers["api-subscription-key"] == "testing"
        assert b"saaras:v4" in request.content and b"audio/wav" in request.content
        return httpx.Response(200, json={"request_id": "ref", "transcript": "ok"})

    factory = httpx.AsyncClient
    monkeypatch.setattr(
        ai.httpx, "AsyncClient", lambda **kw: factory(transport=httpx.MockTransport(respond), **kw)
    )
    monkeypatch.setattr(cfg, "sarvam_key", SecretStr("testing"))
    assert (await ai.transcribe(b"sample", "hi-IN")).transcript == "ok"


async def test_sarvam_translate_and_summarize_wire(monkeypatch):
    seen = []

    async def respond(request):
        seen.append((str(request.url), json.loads(request.content)))
        assert request.headers["api-subscription-key"] == "testing"
        if request.url.path == "/translate":
            return httpx.Response(
                200,
                json={
                    "request_id": "tr-1",
                    "translated_text": "नमस्ते",
                    "source_language_code": "en-IN",
                },
            )
        assert request.url.path == "/v2/chat/completions"
        return httpx.Response(
            200,
            json={
                "id": "sum-1",
                "choices": [{"message": {"content": "A warm family dinner."}}],
            },
        )

    factory = httpx.AsyncClient
    monkeypatch.setattr(
        ai.httpx, "AsyncClient", lambda **kw: factory(transport=httpx.MockTransport(respond), **kw)
    )
    monkeypatch.setattr(cfg, "sarvam_key", SecretStr("testing"))

    tr = await ai.translate_text("Hello", "auto", "hi-IN", "sarvam-translate:v1")
    assert tr.request_id == "tr-1" and tr.translated_text == "नमस्ते"
    assert seen[0][0] == "https://api.sarvam.ai/translate"
    assert seen[0][1]["model"] == "sarvam-translate:v1"

    sm = await ai.summarize_text("Family dinner story", "en-IN")
    assert sm.request_id == "sum-1" and sm.summary == "A warm family dinner."
    assert seen[1][0] == "https://api.sarvam.ai/v2/chat/completions"
    assert seen[1][1]["model"] == "sarvam-105b"


def test_ai_input_validation():
    base = {"operation_id": uuid4(), "consent_id": uuid4(), "share_with_sarvam": True}
    with pytest.raises(ValidationError):
        ai.TranslateRequest(
            **base,
            model="mayura:v1",
            target_language_code="hi-IN",
            text="a" * 1001,
        )
    with pytest.raises(ValidationError):
        ai.TranslateRequest(
            **base,
            model="mayura:v1",
            target_language_code="ur-IN",
            text="hello",
        )
    req = ai.TranslateRequest(
        **base,
        model="sarvam-translate:v1",
        source_language_code="en-IN",
        target_language_code="ur-IN",
        text="hello",
    )
    assert req.model == "sarvam-translate:v1"

    pcm = base64.b64encode(b"\x00\x01" * 16).decode()
    audio, frames = ai.wav(
        ai.Clip(**base, language="hi-IN", pcm16=pcm)
    )
    assert frames == 16 and audio.startswith(b"RIFF")


def test_presign(monkeypatch):
    monkeypatch.setattr(cfg, "r2_account", "example")
    monkeypatch.setattr(cfg, "r2_bucket", "test")
    monkeypatch.setattr(cfg, "r2_access", SecretStr("test"))
    monkeypatch.setattr(cfg, "r2_secret", SecretStr("test"))
    try:
        grant = media.sign(Attachment(id=uuid4(), family_id=uuid4(), size=100), True)
        query = parse_qs(urlparse(grant.url).query)
        assert query["X-Amz-SignedHeaders"] == ["content-length;content-type;host;if-none-match"]
        assert query["X-Amz-Expires"] == ["120"]
    finally:
        media.client.cache_clear()
