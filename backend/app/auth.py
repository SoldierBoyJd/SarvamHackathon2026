import hashlib
import hmac
import secrets
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import Field
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from .core import DB, Input, Label, cfg, check, now
from .models import Audit, Device, Session, User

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
    session = await db.scalar(
        select(Session).where(
            Session.digest == digest(raw), Session.revoked.is_(False), Session.expires > now()
        )
    )
    check(session, 401, "unauthenticated")
    if session.device_id:
        device = await db.get(Device, session.device_id)
        check(
            device and not device.revoked_at and device.user_id == session.user_id,
            401,
            "device_revoked",
        )
    return session


async def current(db: DB, request: Request):
    return await authenticate(db, request.cookies.get(cookie, ""))


Auth = Annotated[Session, Depends(current)]


class Exchange(Input):
    access_token: Annotated[str, Field(min_length=10, max_length=16000)]


class Profile(Input):
    id: UUID
    name: str


class Rename(Input):
    name: Label


@router.post("/session/exchange")
async def exchange(body: Exchange, db: DB, request: Request, response: Response) -> Profile:
    uid, sid, expiry = await run_in_threadpool(verify, body.access_token)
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
    return await db.get(User, uid)


@router.get("/me")
async def me(db: DB, s: Auth) -> Profile:
    return await db.get(User, s.user_id)


@router.patch("/me")
async def rename(body: Rename, db: DB, s: Auth) -> Profile:
    user = await db.get(User, s.user_id)
    user.name = body.name
    return user


@router.post("/logout")
async def logout(db: DB, s: Auth, response: Response) -> bool:
    s.revoked = True
    db.add(Audit(actor=s.user_id, action="logout", target=s.id))
    response.delete_cookie(
        cookie, path="/", secure=cfg.cookie_secure, httponly=True, samesite="lax"
    )
    return True
