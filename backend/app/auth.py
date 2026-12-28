import hashlib
import hmac
import re
import secrets
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

import httpx
import jwt
from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import Field
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from .core import DB, Input, Label, cfg, check, now
from .models import Audit, Device, PushSubscription, Session, User

router = APIRouter(prefix="/auth")
issuer = cfg.supabase_url.rstrip("/") + "/auth/v1"
keys = (
    jwt.PyJWKClient(issuer + "/.well-known/jwks.json", timeout=4, lifespan=300)
    if issuer.startswith("https://")
    else None
)
cookie = "__Host-apnaa" if cfg.cookie_secure else "apnaa"


def digest(raw):
    return hmac.digest(cfg.session_secret.get_secret_value().encode(), raw.encode(), "sha256").hex()


def verify(token):
    check(keys, 503, "auth_unconfigured")
    try:
        key = keys.get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key.key,
            algorithms=["ES256", "RS256"],
            issuer=issuer,
            audience=cfg.jwt_audience,
            options={"require": ["exp", "sub", "iat", "session_id"]},
        )
        check(
            claims.get("role") == "authenticated" and not claims.get("is_anonymous"),
            401,
            "invalid_identity",
        )
        return (
            UUID(claims["sub"]),
            UUID(claims["session_id"]),
            datetime.fromtimestamp(claims["exp"], UTC),
        )
    except (jwt.PyJWTError, ValueError, TypeError, OverflowError):
        check(False, 401, "invalid_identity")


async def authenticate(db, raw):
    row = (
        await db.execute(
            select(Session, Device.user_id, Device.revoked_at)
            .outerjoin(Device, Device.id == Session.device_id)
            .where(
                Session.digest == digest(raw), Session.revoked.is_(False), Session.expires > now()
            )
        )
    ).first()
    check(row, 401, "unauthenticated")
    session, owner, revoked = row
    if session.device_id:
        check(not revoked and owner == session.user_id, 401, "device_revoked")
    return session


async def current(db: DB, request: Request):
    return await authenticate(db, request.cookies.get(cookie, ""))


Auth = Annotated[Session, Depends(current)]


class Exchange(Input):
    access_token: Annotated[str, Field(min_length=10, max_length=16000)]
    publishable_key: str | None = Field(default=None, max_length=2048)
    username: str | None = Field(default=None, max_length=24)
    discoverable: bool = False


class Profile(Input):
    id: UUID
    name: str


class Account(Profile):
    username: str | None
    discoverable: bool
    by_email: bool
    email_ready: bool


def account(user):
    return Account(
        id=user.id,
        name=user.name,
        username=user.username,
        discoverable=user.discoverable,
        by_email=user.by_email,
        email_ready=bool(user.email_lookup),
    )


def username_ok(value):
    return re.fullmatch(r"[a-z][a-z0-9._]{2,23}", value) is not None


async def verified_address(body, uid):
    # Only trust the provider's confirmed address, never user-editable metadata.
    if not body.publishable_key or not issuer.startswith("https://"):
        return None
    try:
        async with httpx.AsyncClient(timeout=4) as client:
            response = await client.get(
                issuer + "/user",
                headers={
                    "apikey": body.publishable_key,
                    "Authorization": "Bearer " + body.access_token,
                },
            )
            response.raise_for_status()
            data = response.json()
            if data.get("id") == str(uid) and data.get("email_confirmed_at") and data.get("email"):
                return digest("email:" + data["email"].strip().lower())
    except (httpx.HTTPError, ValueError, TypeError, UnicodeError):
        pass
    return None


class Rename(Input):
    name: Label


@router.post("/session/exchange")
async def exchange(body: Exchange, db: DB, request: Request, response: Response) -> Account:
    uid, sid, expiry = await run_in_threadpool(verify, body.access_token)
    email = await verified_address(body, uid)
    await db.execute(insert(User).values(id=uid).on_conflict_do_nothing())
    existing = await db.scalar(
        select(Session).where(Session.provider_session == sid).with_for_update()
    )
    previous = digest(request.cookies.get(cookie, ""))
    raw = secrets.token_urlsafe(32)
    fingerprint = hashlib.sha256(body.access_token.encode()).hexdigest()
    if existing:
        check(
            existing.user_id == uid and not existing.revoked and expiry > existing.expires,
            401,
            "invalid_rotation",
        )
        existing.digest = digest(raw)
        existing.token_hash = fingerprint
        existing.expires = expiry
    else:
        await db.execute(update(Session).where(Session.digest == previous).values(revoked=True))
        db.add(
            Session(
                user_id=uid,
                provider_session=sid,
                digest=digest(raw),
                token_hash=fingerprint,
                expires=expiry,
            )
        )
    response.set_cookie(
        cookie,
        raw,
        path="/",
        secure=cfg.cookie_secure,
        httponly=True,
        samesite="lax",
        expires=expiry,
    )
    user = await db.get(User, uid, with_for_update=True)
    if email != user.email_lookup:
        user.by_email = False
        user.email_lookup = email
    if user.username is None:
        handle = (body.username or "").lower()
        if username_ok(handle):
            from sqlalchemy.exc import IntegrityError

            try:
                async with db.begin_nested():
                    user.username = handle
                    user.discoverable = body.discoverable
                    await db.flush()
            except IntegrityError:
                await db.refresh(user)
        if not user.username:
            user.username = "home_" + secrets.token_hex(6)
    return account(user)


@router.get("/me")
async def me(db: DB, s: Auth) -> Account:
    return account(await db.get(User, s.user_id))


@router.patch("/me")
async def rename(body: Rename, db: DB, s: Auth) -> Profile:
    user = await db.get(User, s.user_id)
    user.name = body.name
    return user


@router.post("/logout")
async def logout(db: DB, s: Auth, response: Response) -> bool:
    s.revoked = True
    if s.device_id:
        await db.execute(delete(PushSubscription).where(PushSubscription.device_id == s.device_id))
    db.add(Audit(actor=s.user_id, action="logout", target=s.id))
    response.delete_cookie(
        cookie, path="/", secure=cfg.cookie_secure, httponly=True, samesite="lax"
    )
    return True
