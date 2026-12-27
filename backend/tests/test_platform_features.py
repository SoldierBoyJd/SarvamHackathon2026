import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app import auth, cache, calls, devices, rate, security
from app.compression import BrotliMiddleware
from app.core import cfg


def test_argon2id_hashing():
    encoded = security.hash_secret("family-secret-passphrase")
    assert encoded.startswith("$argon2id$")
    assert security.verify_secret("family-secret-passphrase", encoded) is True
    assert security.verify_secret("wrong-passphrase", encoded) is False
    assert security.verify_secret("anything", "not-a-valid-hash") is False
    assert security.needs_rehash(encoded) is False


async def test_brotli_middleware():
    mini = FastAPI()
    mini.add_middleware(BrotliMiddleware, minimum_size=100)

    @mini.get("/large")
    async def large():
        return {"items": ["apnaa-family-memory" for _ in range(40)]}

    async with AsyncClient(transport=ASGITransport(app=mini), base_url="https://test") as client:
        res_br = await client.get("/large", headers={"Accept-Encoding": "br"})
        assert res_br.status_code == 200
        assert res_br.headers.get("content-encoding") == "br"
        assert len(res_br.json()["items"]) == 40

        res_plain = await client.get("/large", headers={"Accept-Encoding": "identity"})
        assert res_plain.status_code == 200
        assert "content-encoding" not in res_plain.headers


async def test_cache_and_rate_limit_fallback():
    await cache.cache_set("test:key", {"ok": True}, ttl_seconds=30)
    assert await cache.cache_get("test:key") == {"ok": True}
    await cache.cache_delete("test:key")
    assert await cache.cache_get("test:key") is None

    rate.limits.clear()
    assert await rate.check_rate("unit-key", 2) is True
    assert await rate.check_rate("unit-key", 2) is True
    assert await rate.check_rate("unit-key", 2) is False


def test_secure_cookie_defaults():
    assert auth.cookie == "__Host-apnaa"


def test_validate_public_jwk_rejects_private_key():
    valid = '{"kty":"EC","crv":"P-256","x":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","y":"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"}'
    normalized = devices.validate_public_jwk(valid)
    assert '"d"' not in normalized
    assert '"kty":"EC"' in normalized
    with pytest.raises(ValueError):
        devices.validate_public_jwk(
            '{"kty":"EC","crv":"P-256","x":"AAA","y":"BBB","d":"SECRET"}'
        )


async def test_ice_servers_defaults_and_static_turn(monkeypatch):
    servers = await calls.ice_servers()
    assert servers and any("cloudflare" in u for u in servers[0]["urls"])
    from pydantic import SecretStr

    monkeypatch.setattr(cfg, "turn_urls", ["turn:relay.example.com:3478"])
    monkeypatch.setattr(cfg, "turn_secret", SecretStr(""))
    monkeypatch.setattr(cfg, "turn_username", "apnaa")
    monkeypatch.setattr(cfg, "turn_credential", SecretStr("pass"))
    turn_servers = await calls.ice_servers()
    assert any(s.get("username") == "apnaa" for s in turn_servers)
