import json
import logging
from typing import Any

from cachetools import TTLCache
from redis.asyncio import Redis
from redis.exceptions import RedisError

from .core import cfg

log = logging.getLogger("uvicorn.error")

# Bounded in-process fallback when REDIS_URL is unconfigured or unreachable.
_local_cache: TTLCache[str, str] = TTLCache(maxsize=2048, ttl=60)
_redis_client: Redis | None = None
_redis_init_attempted = False


def get_redis() -> Redis | None:
    global _redis_client, _redis_init_attempted
    url = cfg.redis_url.get_secret_value().strip()
    if not url:
        return None
    if _redis_client is None and not _redis_init_attempted:
        _redis_init_attempted = True
        try:
            _redis_client = Redis.from_url(
                url,
                decode_responses=True,
                socket_connect_timeout=1.5,
                socket_timeout=1.5,
            )
        except (RedisError, OSError, ValueError):
            log.warning("Invalid REDIS_URL; using local cache fallback")
            _redis_client = None
    return _redis_client


async def close_redis() -> None:
    global _redis_client, _redis_init_attempted
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
    _redis_init_attempted = False


async def cache_get(key: str) -> Any | None:
    """Read non-sensitive operational metadata from Redis or bounded local cache."""
    client = get_redis()
    if client is not None:
        try:
            raw = await client.get(key)
            return json.loads(raw) if raw is not None else None
        except (RedisError, OSError, ValueError):
            log.debug("redis cache_get fallback for %s", key)
    raw = _local_cache.get(key)
    return json.loads(raw) if raw is not None else None


async def cache_set(key: str, value: Any, ttl_seconds: int = 60) -> None:
    """Store non-sensitive operational metadata with bounded TTL."""
    encoded = json.dumps(value)
    client = get_redis()
    if client is not None:
        try:
            await client.set(key, encoded, ex=ttl_seconds)
            return
        except (RedisError, OSError):
            log.debug("redis cache_set fallback for %s", key)
    _local_cache[key] = encoded


async def cache_delete(*keys: str) -> None:
    if not keys:
        return
    for key in keys:
        _local_cache.pop(key, None)
    client = get_redis()
    if client is not None:
        try:
            await client.delete(*keys)
        except (RedisError, OSError):
            log.debug("redis cache_delete fallback")
