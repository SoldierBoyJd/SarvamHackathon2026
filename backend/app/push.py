"""
Web Push notification backend.

Endpoints:
  POST /push/subscribe    — register (or refresh) a push subscription
  POST /push/unsubscribe  — remove a push subscription

Internal helper:
  push_to_users(user_ids, payload) — fire-and-forget push to all subscribed devices
"""

import asyncio
import json
import logging
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from .auth import Auth
from .core import DB, Input, cfg, now, sessions
from .devices import bound
from .models import Device, PushSubscription

router = APIRouter(prefix="/push")
log = logging.getLogger("apnaa.push")


class SubscribeBody(Input):
    endpoint: str = Field(min_length=8, max_length=2048)
    keys: dict[str, str]


class UnsubscribeBody(Input):
    endpoint: str = Field(min_length=8, max_length=2048)


@router.post("/subscribe", status_code=204)
async def subscribe(body: SubscribeBody, s: Auth, db: DB):
    did = bound(s)
    p256dh = body.keys.get("p256dh", "")
    auth = body.keys.get("auth", "")
    if not p256dh or not auth:
        return
    stmt = (
        insert(PushSubscription)
        .values(
            device_id=did,
            endpoint=body.endpoint,
            p256dh=p256dh,
            auth=auth,
            updated_at=now(),
        )
        .on_conflict_do_update(
            index_elements=["device_id"],
            set_={"endpoint": body.endpoint, "p256dh": p256dh, "auth": auth, "updated_at": now()},
        )
    )
    await db.execute(stmt)


@router.post("/unsubscribe", status_code=204)
async def unsubscribe(body: UnsubscribeBody, s: Auth, db: DB):
    did = bound(s)
    await db.execute(
        delete(PushSubscription).where(
            PushSubscription.device_id == did,
            PushSubscription.endpoint == body.endpoint,
        )
    )


async def _send_one(sub: PushSubscription, payload: dict) -> bool:
    """Send a single Web Push message. Returns True on success."""
    private_key = cfg.vapid_private_key.get_secret_value()
    if not private_key or not cfg.vapid_public_key:
        return False
    try:
        from pywebpush import webpush, WebPushException  # type: ignore[import]

        webpush(
            subscription_info={
                "endpoint": sub.endpoint,
                "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
            },
            data=json.dumps(payload),
            vapid_private_key=private_key,
            vapid_claims={"sub": cfg.vapid_subject},
        )
        return True
    except Exception as exc:  # noqa: BLE001
        log.debug("push failed for device %s: %s", sub.device_id, exc)
        return False


async def push_to_users(user_ids: list[UUID], payload: dict) -> None:
    """Dispatch Web Push notifications to all subscribed devices of the given users."""
    if not user_ids:
        return
    private_key = cfg.vapid_private_key.get_secret_value()
    if not private_key or not cfg.vapid_public_key:
        return
    try:
        async with sessions() as db:
            rows = (
                await db.scalars(
                    select(PushSubscription)
                    .join(Device, Device.id == PushSubscription.device_id)
                    .where(
                        Device.user_id.in_(user_ids),
                        Device.revoked_at.is_(None),
                    )
                )
            ).all()
        # Run in a thread pool to avoid blocking the event loop (pywebpush is sync).
        loop = asyncio.get_event_loop()
        tasks = [loop.run_in_executor(None, _send_one_sync, sub, payload) for sub in rows]
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
    except Exception:  # noqa: BLE001
        log.exception("push_to_users failed")


def _send_one_sync(sub: PushSubscription, payload: dict) -> bool:
    """Synchronous wrapper for use with run_in_executor."""
    import asyncio
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(_send_one(sub, payload))
    finally:
        loop.close()
