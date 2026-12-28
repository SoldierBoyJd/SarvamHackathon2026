"""Opt-in voice translation. Never persist audio, transcripts or translations."""

import asyncio
import json
from time import monotonic
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import Field, StrictBool, ValidationError, field_validator
from sqlalchemy import select, update
from sqlalchemy.orm import aliased
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

from . import ai, calls
from .auth import Auth, cookie, digest
from .core import DB, Input, cfg, check, now, sessions
from .models import CallSeat, Session, Usage
from .rate import check_rate

router = APIRouter(prefix="/ai")
AUDIO_BYTES = 30 * 16000 * 2
API = "https://api.sarvam.ai"
PROVIDER_ERRORS = (httpx.HTTPError, ValueError, KeyError, TypeError)


class Options(Input):
    operation_id: UUID
    consent_id: UUID
    share_with_sarvam: StrictBool
    target: ai.TranslateLang
    spoken: StrictBool = False

    @field_validator("target")
    @classmethod
    def supported(cls, target):
        if target not in ai.MAYURA_LANGS:
            raise ValueError("Unsupported speech language")
        return target

    def cost(self):
        check(self.share_with_sarvam, 403, "consent_required")
        check(cfg.max_milli_per_clip, 503, "ai_disabled")
        amount = cfg.max_milli_per_clip
        if self.target != "en-IN":
            check(cfg.max_milli_per_translate, 503, "ai_disabled")
            amount += cfg.max_milli_per_translate
        if self.spoken:
            amount += cfg.max_milli_per_speech
        return amount

    @property
    def mode(self):
        # Saaras can translate directly to English, saving one round trip.
        return "translate" if self.target == "en-IN" else "transcribe"


class Note(Options):
    pcm16: str = Field(max_length=1280000, min_length=4)


class Live(Options):
    speaker: UUID


class Translation(Input):
    request_id: str = Field(max_length=200)
    text: str
    audio: str | None = None


def headers():
    return {"api-subscription-key": cfg.sarvam_key.get_secret_value()}


async def convert(client, text, source, target):
    if not text or target == "en-IN" or source == target:
        return text
    if len(text) > 1000:
        raise ValueError("Long utterance")
    response = await client.post(
        API + "/translate",
        json={
            "input": text,
            "target_language_code": target,
            "source_language_code": source if source in ai.MAYURA_LANGS else "auto",
            "model": "mayura:v1",
        },
    )
    response.raise_for_status()
    return response.json()["translated_text"].strip()


async def narrate(client, text, target):
    if not text or not cfg.max_milli_per_speech or len(text) > 1000:
        return None
    try:
        response = await client.post(
            API + "/text-to-speech",
            json={
                "model": "bulbul:v3",
                "text": text,
                "language_code": target,
                "speaker": "shubh",
                "output_audio_codec": "mp3",
            },
        )
        response.raise_for_status()
        return (response.json().get("audios") or [None])[0]
    except PROVIDER_ERRORS:
        # Keep the translated captions available even if narration fails.
        return None


async def translate_note(audio, options):
    async with httpx.AsyncClient(headers=headers(), timeout=25, trust_env=False) as client:
        response = await client.post(
            API + "/speech-to-text",
            files={"file": ("voice.wav", audio, "audio/wav")},
            data={"model": "saaras:v4", "mode": options.mode, "language_code": "unknown"},
        )
        response.raise_for_status()
        data = response.json()
        text = await convert(
            client, data["transcript"].strip(), data.get("language_code"), options.target
        )
        voice = await narrate(client, text, options.target) if options.spoken else None
        return Translation(request_id=data["request_id"], text=text, audio=voice)


@router.post("/voice-translation")
async def voice(request: Request, body: Note, db: DB, s: Auth) -> Translation:
    amount = body.cost()
    audio, frames = ai.wav(body)
    return await ai._execute_gateway(
        request,
        db,
        s,
        body,
        "voice_translation",
        frames,
        amount,
        lambda: translate_note(audio, body),
    )


async def reserve_window(raw, cid, options, first):
    # One authorization and spending reservation per 30 seconds, never per frame.
    speaker = aliased(CallSeat)
    async with sessions() as db:
        s = await db.scalar(
            select(Session).where(
                *calls.active_binding(cid),
                Session.digest == digest(raw),
                Session.user_id != options.speaker,
                speaker.call_id == CallSeat.call_id,
                speaker.user_id == options.speaker,
                speaker.expires > now(),
                speaker.state == "joined",
            )
        )
        check(s, 403, "call_closed")
        if first:
            check(await check_rate(("ai", s.user_id), 6), 429, "rate_limit")
        return await ai.reserve(
            db,
            s,
            options.operation_id if first else uuid4(),
            options.consent_id if first else uuid4(),
            "live_translation",
            AUDIO_BYTES // 2,
            options.cost(),
        )


async def mark(rid, state):
    async with sessions.begin() as db:
        await db.execute(update(Usage).where(Usage.id == rid).values(state=state))


async def stream(ws, cid, raw, options, upstream, client):
    # The input and recognition loops are independent: translation latency
    # must never stop audio from reaching the recognizer.
    remaining = AUDIO_BYTES
    chars = voice_chars = 1000
    started = monotonic()
    sent = 0

    async def upload():
        nonlocal remaining, chars, voice_chars, sent
        while True:
            msg = await asyncio.wait_for(ws.receive(), 12)
            if msg["type"] == "websocket.disconnect":
                return
            chunk = msg.get("bytes")
            check(chunk and 640 <= len(chunk) <= 6400 and not len(chunk) % 2, 422, "invalid_pcm")
            sent += len(chunk)
            check(sent <= (monotonic() - started + 2) * 32000, 429, "rate_limit")
            if remaining < len(chunk):
                rid = await reserve_window(raw, cid, options, False)
                await mark(rid, "submitted")
                remaining = AUDIO_BYTES
                chars = voice_chars = 1000
            remaining -= len(chunk)
            await upstream.send(chunk)

    async def read():
        nonlocal chars, voice_chars
        async for message in upstream:
            data = json.loads(message)
            event = data["event"]
            if event == "session.begin":
                await ws.send_json({"type": "ready"})
            elif event == "transcript.final":
                text = data["text"].strip()
                if not text:
                    continue
                source = data.get("language")
                if source == "or-IN":
                    source = "od-IN"
                if options.target != "en-IN" and source != options.target:
                    check(len(text) <= chars, 429, "speech_limit")
                    chars -= len(text)
                text = await convert(client, text, source, options.target)
                if not text:
                    continue
                await ws.send_json({"type": "caption", "text": text})
                if options.spoken:
                    audio = None
                    if len(text) <= voice_chars:
                        voice_chars -= len(text)
                        audio = await narrate(client, text, options.target)
                    await ws.send_json({"type": "voice", "audio": audio})
            elif event == "error" or event == "session.end":
                raise ValueError("Provider stopped")
        raise ValueError("Provider disconnected")

    tasks = {asyncio.create_task(upload()), asyncio.create_task(read())}
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


@router.websocket("/calls/{cid}/translate")
async def live(ws: WebSocket, cid: UUID):
    raw = ws.cookies.get(cookie, "")
    if not raw or ws.headers.get("origin") not in cfg.origins:
        return await ws.close(code=1008)
    await ws.accept()
    rid = None
    error = "provider_error"
    try:
        config = await asyncio.wait_for(ws.receive_text(), 8)
        check(len(config) <= 1024, 422, "invalid_input")
        options = Live.model_validate_json(config)
        options.cost()
        rid = await reserve_window(raw, cid, options, True)
        url = (
            "wss://api.sarvam.ai/speech-to-text-realtime/ws?model=saaras:v4"
            "&language_code=auto&encoding=linear16&sample_rate=16000"
            f"&endpointing=vad&silence_duration_ms=450&mode={options.mode}"
        )
        async with (
            connect(
                url, additional_headers=headers(), open_timeout=8, close_timeout=2, proxy=None
            ) as upstream,
            httpx.AsyncClient(headers=headers(), timeout=10, trust_env=False) as client,
        ):
            await mark(rid, "submitted")
            rid = None
            await stream(ws, cid, raw, options, upstream, client)
            return
    except HTTPException as exc:
        error = exc.detail
    except ValidationError:
        error = "invalid_input"
    except WebSocketDisconnect:
        return
    except (*PROVIDER_ERRORS, WebSocketException, OSError, TimeoutError):
        pass
    finally:
        if rid:
            await mark(rid, "uncertain")
    try:
        await ws.send_json({"type": "error", "error": error})
        await ws.close(code=1008)
    except (WebSocketDisconnect, RuntimeError, OSError):
        pass
