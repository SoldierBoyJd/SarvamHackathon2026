import asyncio
from os import environ
from pathlib import Path

from alembic import context
from dotenv import dotenv_values
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool


def migrate(conn, metadata):
    context.configure(connection=conn, target_metadata=metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run():
    # Opt in explicitly. Local Alembic commands must never fall back to production.
    args = context.get_x_argument()
    if args:
        if args != ["env=production"]:
            raise RuntimeError("Supported override: -x env=production")
        path = Path(__file__).resolve().parents[1] / ".env.production"
        values = dotenv_values(path)
        required = ("MIGRATION_URL", "DATABASE_URL", "SESSION_SECRET")
        if values.get("ENVIRONMENT") != "production" or not all(values.get(k) for k in required):
            raise RuntimeError("Missing or incomplete backend/.env.production")
        for key in (
            *required,
            "ENVIRONMENT",
            "SUPABASE_URL",
            "BASE_URL",
            "ORIGINS",
            "COOKIE_SECURE",
        ):
            if values.get(key) is not None:
                environ[key] = values[key]
    elif not (Path(".env").is_file() or environ.get("MIGRATION_URL")):
        raise RuntimeError(
            "Set MIGRATION_URL in backend/.env or explicitly select -x env=production"
        )

    # Settings are initialized when the application modules are first imported.
    from app.core import cfg
    from app.models import Base

    if not cfg.migration_url:
        raise RuntimeError("Set MIGRATION_URL to the direct PostgreSQL endpoint")
    engine = create_async_engine(
        cfg.migration_url.get_secret_value(), poolclass=NullPool, hide_parameters=True
    )
    try:
        async with engine.connect() as conn:
            await conn.run_sync(migrate, Base.metadata)
    finally:
        await engine.dispose()


asyncio.run(run())
