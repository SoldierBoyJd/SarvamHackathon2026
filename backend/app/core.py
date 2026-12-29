import json
import os
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

import certifi
from fastapi import Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from sqlalchemy import DateTime, func
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    environment: Literal["development", "production", "test"] = "development"
    database_url: SecretStr
    migration_url: SecretStr | None = None
    session_secret: SecretStr = Field(min_length=32)
    family_content_keys: SecretStr = SecretStr("")
    origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    base_url: str = "http://localhost:8000"
    redis_url: SecretStr = SecretStr("")
    cookie_secure: bool = True
    stun_urls: list[str] = [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun.cloudflare.com:3478",
    ]
    turn_urls: list[str] = []
    turn_secret: SecretStr = SecretStr("")
    turn_username: str = ""
    turn_credential: SecretStr = SecretStr("")
    cf_turn_key_id: str = ""
    cf_turn_api_token: SecretStr = SecretStr("")
    supabase_url: str = ""
    jwt_audience: str = "authenticated"
    r2_account: str = ""
    r2_bucket: str = ""
    r2_access: SecretStr = SecretStr("")
    r2_secret: SecretStr = SecretStr("")
    sarvam_key: SecretStr = SecretStr("")
    demo_daily_milli: int = Field(default=20000, ge=0, le=20000)
    budget_milli: int = Field(default=1100000, ge=0, le=1100000)
    user_milli: int = Field(default=50000, ge=0)
    operation_milli: int = Field(default=1000, ge=0)
    max_milli_per_clip: int = Field(default=0, ge=0)
    max_milli_per_translate: int = Field(default=0, ge=0)
    max_milli_per_speech: int = Field(default=0, ge=0)
    max_milli_per_summary: int = Field(default=0, ge=0)
    vapid_private_key: SecretStr = SecretStr("")
    vapid_public_key: str = ""
    vapid_subject: str = ""
    reminder_secret: SecretStr = SecretStr("")

    @field_validator("origins", mode="before")
    @classmethod
    def parse_origins(cls, value):
        if not isinstance(value, str):
            return value
        value = value.strip()
        if value.startswith(("https://", "http://")) and "," not in value:
            return [value]
        return json.loads(value)


cfg = Settings()
if "*" in cfg.origins or (
    cfg.environment == "production"
    and (
        not cfg.cookie_secure
        or not all(o.startswith("https://") for o in [*cfg.origins, cfg.base_url, cfg.supabase_url])
        or any(
            make_url(url.get_secret_value()).query.get("ssl") != "verify-full"
            for url in (cfg.database_url, cfg.migration_url)
            if url
        )
    )
):
    raise RuntimeError("Check TLS, cookies and allowed origins")

os.environ.setdefault("PGSSLROOTCERT", certifi.where())

engine = create_async_engine(
    cfg.database_url.get_secret_value(),
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=3,
    pool_timeout=5,
    hide_parameters=True,
    connect_args={"command_timeout": 10, "timeout": 5},
)
sessions = async_sessionmaker(engine, expire_on_commit=False)


async def transaction():
    async with sessions.begin() as db:
        yield db
    if scope := db.info.get("disconnect"):
        from .realtime import disconnect

        disconnect(**scope)
    if fid := db.info.get("activity_update"):
        from .realtime import activity_changed

        activity_changed(fid)
    if change := db.info.get("roots_updates"):
        from .realtime import notify

        recipients, fid = change
        notify(recipients, None, {"type": "roots", "family": fid})
    if users := db.info.get("directory_updates"):
        from .realtime import notify

        notify(users, None, {"type": "families"})
    if users := db.info.get("home_updates"):
        from .realtime import notify

        notify(users, None, {"type": "invitations"})
    if users := db.info.get("key_updates"):
        from .realtime import notify

        notify(users, None, {"type": "keys"})


DB = Annotated[AsyncSession, Depends(transaction, scope="function")]


def now():
    return datetime.now(UTC)


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True)}  # noqa: RUF012


class Record(Base):
    __abstract__ = True
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


Label = Annotated[str, Field(min_length=1, max_length=80)]


def check(ok, code=403, reason="forbidden"):
    if not ok:
        raise HTTPException(code, reason)
