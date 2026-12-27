"""Apply a verified provider charge once, using the internal ledger UUID."""

import argparse
import asyncio
from uuid import UUID

from app.core import engine, sessions
from app.models import Usage


async def apply(rid, milli):
    async with sessions.begin() as db:
        row = await db.get(Usage, rid, with_for_update=True)
        if not row or row.actual is not None or not 0 <= milli <= row.reserved:
            raise ValueError("Check request, existing settlement and bound")
        row.actual = milli
        row.state = "settled"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("id", type=UUID)
    parser.add_argument("verified_milli", type=int)
    args = parser.parse_args()

    async def run():
        await apply(args.id, args.verified_milli)
        await engine.dispose()

    asyncio.run(run())
