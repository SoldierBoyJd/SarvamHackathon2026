import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_http():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as c:
        assert (await c.get("/health")).json() == {"alive": True}
        assert (await c.post("/api/v1/auth/logout")).status_code == 403
        assert (await c.get("/health")).headers["cache-control"] == "no-store"
