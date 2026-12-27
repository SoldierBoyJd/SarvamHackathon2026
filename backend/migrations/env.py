import asyncio

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.core import cfg
from app.models import Base


def migrate(conn):
    context.configure(connection=conn, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run():
    if not cfg.migration_url:
        raise RuntimeError("Set MIGRATION_URL to the direct PostgreSQL endpoint")
    engine = create_async_engine(cfg.migration_url.get_secret_value(), poolclass=NullPool)
    async with engine.connect() as conn:
        await conn.run_sync(migrate)
    await engine.dispose()


asyncio.run(run())
