import base64
import io
import wave
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Request
from pydantic import Field, StrictBool, model_validator
from sqlalchemy import func, select, update

from .auth import Auth, authenticate, cookie
from .core import DB, Input, cfg, check, sessions
from .devices import bound
from .models import DemoCallUsage, Usage
from .rate import check_rate

router = APIRouter(prefix="/ai")

SpeechLang = Literal["hi-IN", "en-IN", "gu-IN", "mr-IN", "ta-IN"]
TranslateLang = Literal[
    "en-IN",
    "hi-IN",
    "bn-IN",
    "gu-IN",
    "kn-IN",
    "ml-IN",
    "mr-IN",
    "od-IN",
    "pa-IN",
    "ta-IN",
    "te-IN",
    "as-IN",
    "brx-IN",
    "doi-IN",
    "kok-IN",
    "ks-IN",
    "mai-IN",
    "mni-IN",
    "ne-IN",
    "sa-IN",
    "sat-IN",
    "sd-IN",
    "ur-IN",
]
MAYURA_LANGS = {
    "en-IN",
    "hi-IN",
    "bn-IN",
    "gu-IN",
    "kn-IN",
    "ml-IN",
    "mr-IN",
    "od-IN",
    "pa-IN",
    "ta-IN",
    "te-IN",
}


class Clip(Input):
    operation_id: UUID
    consent_id: UUID
    share_with_sarvam: StrictBool
    language: SpeechLang
    pcm16: str = Field(max_length=1280000, min_length=4)


class Result(Input):
    request_id: str = Field(max_length=200)
    transcript: str


class TranslateRequest(Input):
    operation_id: UUID
    consent_id: UUID
    share_with_sarvam: StrictBool
    model: Literal["sarvam-translate:v1", "mayura:v1"] = "mayura:v1"
    source_language_code: Literal["auto"] | TranslateLang = "auto"
    target_language_code: TranslateLang
    text: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def check_model_limits(self):
        if self.model == "mayura:v1":
            if len(self.text) > 1000:
                raise ValueError("mayura:v1 supports at most 1000 characters")
            if (
                self.source_language_code != "auto"
                and self.source_language_code not in MAYURA_LANGS
            ) or self.target_language_code not in MAYURA_LANGS:
                raise ValueError("unsupported language for mayura:v1")
        elif self.source_language_code == "auto":
            raise ValueError("sarvam-translate:v1 requires an explicit source_language_code")
        return self


class TranslateResult(Input):
    request_id: str = Field(max_length=200)
    translated_text: str
    source_language_code: str


class SummarizeRequest(Input):
    operation_id: UUID
    consent_id: UUID
    share_with_sarvam: StrictBool
    language: TranslateLang = "en-IN"
    text: str = Field(min_length=1, max_length=8000)


class SummarizeResult(Input):
    request_id: str = Field(max_length=200)
    summary: str


def wav(clip):
    try:
        raw = base64.b64decode(clip.pcm16, validate=True)
    except ValueError:
        check(False, 422, "invalid_pcm")
    check(0 < len(raw) <= 960000 and len(raw) % 2 == 0, 422, "invalid_pcm")
    audio = io.BytesIO()
    with wave.open(audio, "wb") as f:
        f.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        f.writeframes(raw)
    return audio.getvalue(), len(raw) // 2


async def transcribe(audio, language):
    async with httpx.AsyncClient(timeout=35, trust_env=False) as client:
        r = await client.post(
            "https://api.sarvam.ai/speech-to-text",
            headers={"api-subscription-key": cfg.sarvam_key.get_secret_value()},
            files={"file": ("clip.wav", audio, "audio/wav")},
            data={"model": "saaras:v4", "mode": "transcribe", "language_code": language},
        )
        r.raise_for_status()
        data = r.json()
        return Result(request_id=data["request_id"], transcript=data["transcript"])


async def translate_text(text, source_language_code, target_language_code, model):
    async with httpx.AsyncClient(timeout=20, trust_env=False) as client:
        r = await client.post(
            "https://api.sarvam.ai/translate",
            headers={"api-subscription-key": cfg.sarvam_key.get_secret_value()},
            json={
                "input": text,
                "source_language_code": source_language_code,
                "target_language_code": target_language_code,
                "model": model,
            },
        )
        r.raise_for_status()
        data = r.json()
        return TranslateResult(
            request_id=data["request_id"],
            translated_text=data["translated_text"],
            source_language_code=data.get("source_language_code", source_language_code),
        )


async def summarize_text(text, language):
    async with httpx.AsyncClient(timeout=35, trust_env=False) as client:
        r = await client.post(
            "https://api.sarvam.ai/v2/chat/completions",
            headers={"api-subscription-key": cfg.sarvam_key.get_secret_value()},
            json={
                "model": "sarvam-105b",
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "Summarize the following family memory or conversation concisely and "
                            f"warmly in {language}. Preserve key people, dates, and traditions. "
                            "Do not invent details."
                        ),
                    },
                    {"role": "user", "content": text},
                ],
                "temperature": 0.3,
                "max_tokens": 1024,
                "reasoning_effort": "low",
            },
        )
        r.raise_for_status()
        data = r.json()
        choices = data["choices"]
        if not isinstance(choices, list) or not choices:
            raise ValueError("empty choices")
        content = choices[0]["message"].get("content")
        if not isinstance(content, str) or not content.strip():
            raise ValueError("empty summary")
        return SummarizeResult(
            request_id=str(data.get("id") or ""),
            summary=content.strip(),
        )


def demo_spend():
    return select(func.coalesce(func.sum(DemoCallUsage.reserved), 0)).scalar_subquery()


async def reserve(db, s, operation_id, consent_id, kind, units, amount):
    check(amount and cfg.sarvam_key.get_secret_value(), 503, "ai_disabled")
    check(amount <= cfg.operation_milli, 429, "operation_limit")
    # Global transaction lock covers every writer increasing the ledger.
    await db.execute(select(func.pg_advisory_xact_lock(71461001)))
    charge = func.coalesce(Usage.actual, Usage.reserved)
    total, user, previous = (
        await db.execute(
            select(
                func.coalesce(func.sum(charge), 0) + demo_spend(),
                func.sum(charge).filter(Usage.user_id == s.user_id),
                func.count().filter(
                    ((Usage.user_id == s.user_id) & (Usage.operation_id == operation_id))
                    | (Usage.consent_id == consent_id)
                ),
            )
        )
    ).one()
    check(not previous, 409, "already_submitted")
    check(
        (total or 0) + amount <= cfg.budget_milli and (user or 0) + amount <= cfg.user_milli,
        429,
        "budget",
    )
    record = Usage(
        user_id=s.user_id,
        device_id=s.device_id,
        operation_id=operation_id,
        consent_id=consent_id,
        kind=kind,
        frames=units,
        reserved=amount,
    )
    db.add(record)
    await db.commit()
    return record.id


async def _execute_gateway(request, db, s, body, kind, units, amount, call_provider):
    bound(s)
    check(body.share_with_sarvam, 403, "consent_required")
    check(await check_rate(("ai", s.user_id), 6), 429, "rate_limit")
    rid = await reserve(db, s, body.operation_id, body.consent_id, kind, units, amount)
    try:
        result = await call_provider()
    except (ValueError, KeyError, TypeError, httpx.HTTPError):
        async with sessions.begin() as ledger:
            await ledger.execute(update(Usage).where(Usage.id == rid).values(state="uncertain"))
        check(False, 502, "provider_error")
    async with sessions.begin() as ledger:
        await ledger.execute(
            update(Usage)
            .where(Usage.id == rid)
            .values(state="submitted", provider_id=result.request_id or None)
        )
    async with sessions() as current:
        await authenticate(current, request.cookies.get(cookie, ""))
    return result


@router.post("/transcribe")
async def gateway(request: Request, body: Clip, db: DB, s: Auth) -> Result:
    audio, frames = wav(body)
    return await _execute_gateway(
        request,
        db,
        s,
        body,
        "transcribe",
        frames,
        cfg.max_milli_per_clip,
        lambda: transcribe(audio, body.language),
    )


@router.post("/translate")
async def translate_gateway(
    request: Request, body: TranslateRequest, db: DB, s: Auth
) -> TranslateResult:
    return await _execute_gateway(
        request,
        db,
        s,
        body,
        "translate",
        len(body.text),
        cfg.max_milli_per_translate,
        lambda: translate_text(
            body.text, body.source_language_code, body.target_language_code, body.model
        ),
    )


@router.post("/summarize")
async def summarize_gateway(
    request: Request, body: SummarizeRequest, db: DB, s: Auth
) -> SummarizeResult:
    return await _execute_gateway(
        request,
        db,
        s,
        body,
        "summarize",
        len(body.text),
        cfg.max_milli_per_summary,
        lambda: summarize_text(body.text, body.language),
    )
