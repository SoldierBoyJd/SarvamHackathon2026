import asyncio
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
from pydantic import SecretStr
from sqlalchemy import func, select
from test_device import binary, register

from app import ai
from app.core import cfg, sessions
from app.models import Usage


async def test_reservations(group, monkeypatch):
    a, b, _, _ = group
    await register(a)
    await register(b)
    async with sessions() as db:
        used = (
            await db.scalar(
                select(
                    func.coalesce(func.sum(func.coalesce(Usage.actual, Usage.reserved)), 0)
                    + ai.demo_spend()
                )
            )
            or 0
        )
    monkeypatch.setattr(cfg, "sarvam_key", SecretStr("test"))
    monkeypatch.setattr(cfg, "max_milli_per_clip", 10)
    monkeypatch.setattr(cfg, "budget_milli", used + 10)
    mock = AsyncMock(side_effect=httpx.ReadTimeout("sensitive"))
    monkeypatch.setattr(ai, "transcribe", mock)

    def clip():
        return {
            "operation_id": str(uuid4()),
            "consent_id": str(uuid4()),
            "share_with_sarvam": True,
            "language": "hi-IN",
            "pcm16": binary(),
        }

    url = "ai/transcribe"
    assert (await a.post(url, json=dict(clip(), share_with_sarvam=False))).status_code == 403
    x, y = clip(), clip()
    results = await asyncio.gather(a.post(url, json=x), b.post(url, json=y))
    assert sorted(r.status_code for r in results) == [429, 502]
    assert all("sensitive" not in r.text for r in results)
    assert (await a.post(url, json=x)).status_code in (409, 429)
    assert mock.await_count == 1
