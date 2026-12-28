"""Opt-in message alerts. No name, message text or keys in the notification."""

import asyncio
import base64
import json
import logging
import secrets
from datetime import timedelta
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

import requests
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import APIRouter, Request
from pydantic import Field, field_validator
from pywebpush import WebPushException, webpush
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from .auth import Auth
from .core import DB, Input, cfg, check, now, sessions
from .devices import bound
from .models import Device, Participant, PushSubscription, Session

router = APIRouter(prefix="/push")
log = logging.getLogger("apnaa.push")
slots = asyncio.Semaphore(8)


def enabled():
    return bool(
        cfg.vapid_private_key.get_secret_value()
        and cfg.vapid_public_key
        and cfg.vapid_subject.startswith(("mailto:", "https://"))
    )


def valid_endpoint(value: str):
    # A subscription is user input, never allow it to become a general HTTP client.
    url = urlsplit(value)
    host = url.hostname or ""
    return (
        url.scheme == "https"
        and url.netloc == host
        and not url.fragment
        and bool(url.path.strip("/"))
        and "\\" not in value
        and (
            host
            in {
                "fcm.googleapis.com",
                "updates.push.services.mozilla.com",
                "web.push.apple.com",
            }
            or host.endswith((".notify.windows.com", ".push.apple.com"))
        )
    )


class Keys(Input):
    p256dh: str = Field(pattern=r"^[a-zA-Z0-9_-]{87}=?$")
    auth: str = Field(pattern=r"^[a-zA-Z0-9_-]{22}(==)?$")

    @field_validator("p256dh")
    @classmethod
    def point(cls, value):
        raw = base64.urlsafe_b64decode(value + "=")
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)
        return value

    @field_validator("auth")
    @classmethod
    def secret(cls, value):
        if len(base64.urlsafe_b64decode(value + "==")) != 16:
            raise ValueError("auth")
        return value


class Subscription(Input):
    endpoint: str = Field(max_length=2048)
    keys: Keys

    @field_validator("endpoint")
    @classmethod
    def endpoint_allowed(cls, value):
        if not valid_endpoint(value):
            raise ValueError("unsupported endpoint")
        return value


@router.get("/status")
async def status(s: Auth, db: DB):
    sub = await db.get(PushSubscription, bound(s))
    return {
        "public_key": cfg.vapid_public_key if enabled() else None,
        "subscribed": bool(sub),
        "reminder": sub.reminder if sub else "off",
        "reminders_ready": len(cfg.reminder_secret.get_secret_value()) >= 32,
    }


@router.post("/subscribe")
async def subscribe(body: Subscription, s: Auth, db: DB) -> bool:
    did = bound(s)
    check(enabled(), 503, "push_unconfigured")
    values = {
        "endpoint": body.endpoint,
        **body.keys.model_dump(),
        "updated_at": now(),
        "reminder": "off",
    }
    await db.execute(
        insert(PushSubscription)
        .values(device_id=did, **values)
        .on_conflict_do_update(index_elements=["device_id"], set_=values)
    )
    return True


@router.post("/unsubscribe")
async def unsubscribe(s: Auth, db: DB) -> bool:
    await db.execute(delete(PushSubscription).where(PushSubscription.device_id == bound(s)))
    return True


class Reminder(Input):
    cadence: Literal["off", "weekly", "twice", "daily"]


@router.post("/reminders")
async def set_reminder(body: Reminder, s: Auth, db: DB) -> bool:
    if body.cadence != "off":
        check(enabled() and len(cfg.reminder_secret.get_secret_value()) >= 32, 503, "unconfigured")
    changed = await db.scalar(
        update(PushSubscription)
        .where(PushSubscription.device_id == bound(s))
        .values(reminder=body.cadence)
        .returning(PushSubscription.device_id)
    )
    check(changed, 409, "subscribe_first")
    return True


@router.post("/reminders/dispatch")
async def send_reminders(request: Request):
    secret = cfg.reminder_secret.get_secret_value()
    check(
        len(secret) >= 32
        and secrets.compare_digest(
            request.headers.get("authorization", "").encode(), ("Bearer " + secret).encode()
        ),
        403,
        "forbidden",
    )
    check(enabled(), 503, "push_unconfigured")
    stamp = now()
    today = (stamp + timedelta(hours=5, minutes=30)).date()
    due = ["daily"]
    if today.weekday() in (2, 6):
        due.append("twice")
    if today.weekday() == 6:
        due.append("weekly")

    # Claim before sending. Concurrent triggers and scheduler retries cannot double-send.
    sub = PushSubscription
    async with sessions.begin() as db:
        rows = (
            await db.scalars(
                update(sub)
                .where(
                    sub.reminder.in_(due),
                    sub.reminded_on.is_distinct_from(today),
                    select(Session.id)
                    .join(Device, Device.id == Session.device_id)
                    .where(
                        Device.id == sub.device_id,
                        Device.revoked_at.is_(None),
                        Session.user_id == Device.user_id,
                        Session.revoked.is_(False),
                        Session.expires > stamp,
                    )
                    .exists(),
                )
                .values(reminded_on=today)
                .returning(sub)
                .execution_options(synchronize_session=False)
            )
        ).all()
    payload = json.dumps({"type": "reminder", "card": today.toordinal() % 6})
    for i in range(0, len(rows), 16):
        await asyncio.gather(*(dispatch(row, payload) for row in rows[i : i + 16]))
    return {"claimed": len(rows)}


class NoRedirect(requests.Session):
    def post(self, url, **kwargs):
        return super().post(url, allow_redirects=False, **kwargs)


def deliver(sub, payload):
    if not valid_endpoint(sub.endpoint):
        return 410
    with NoRedirect() as client:
        try:
            resp = webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=payload,
                vapid_private_key=cfg.vapid_private_key.get_secret_value(),
                vapid_claims={"sub": cfg.vapid_subject},
                ttl=300,
                timeout=6,
                requests_session=client,
            )
            return resp.status_code
        except WebPushException as exc:
            return exc.response.status_code if exc.response is not None else 0


async def dispatch(sub, payload):
    try:
        async with slots:
            status_code = await asyncio.to_thread(deliver, sub, payload)
        if status_code in (404, 410):
            async with sessions.begin() as db:
                await db.execute(
                    delete(PushSubscription).where(
                        PushSubscription.device_id == sub.device_id,
                        PushSubscription.endpoint == sub.endpoint,
                        PushSubscription.updated_at == sub.updated_at,
                    )
                )
        elif status_code not in (200, 201, 202):
            log.warning("message_push_failed status=%s", status_code)
    except Exception:  # noqa: BLE001 - never expose endpoint credentials in provider errors
        log.warning("message_push_failed")


async def message_alert(recipients: list[UUID], cid: UUID, mid: UUID):
    if not enabled() or not recipients:
        return
    try:
        async with sessions() as db:
            rows = (
                await db.scalars(
                    select(PushSubscription)
                    .join(Device, Device.id == PushSubscription.device_id)
                    .join(Participant, Participant.user_id == Device.user_id)
                    .where(
                        Participant.conversation_id == cid,
                        Device.user_id.in_(recipients),
                        Device.revoked_at.is_(None),
                        select(Session.id)
                        .where(
                            Session.device_id == Device.id,
                            Session.user_id == Device.user_id,
                            Session.revoked.is_(False),
                            Session.expires > now(),
                        )
                        .exists(),
                    )
                )
            ).all()
        payload = json.dumps({"type": "message", "thread": str(cid), "id": str(mid)})
        await asyncio.gather(*(dispatch(row, payload) for row in rows))
    except Exception:  # noqa: BLE001 - best effort after durable message commit
        log.warning("message_push_unavailable")
