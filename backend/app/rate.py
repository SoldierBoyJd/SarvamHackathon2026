import time

from cachetools import TTLCache
from redis.exceptions import RedisError

from .cache import get_redis

limits = TTLCache(maxsize=10000, ttl=900)


def allowed(key, maximum, window_seconds=60):
    bucket = (key, window_seconds, int(time.monotonic() // window_seconds))
    limits[bucket] = limits.get(bucket, 0) + 1
    return limits[bucket] <= maximum


async def check_rate(key, maximum: int, window_seconds: int = 60) -> bool:
    """Distributed Redis rate limit with in-process TTLCache fallback."""
    client = get_redis()
    if client is not None:
        window = int(time.time() // window_seconds)
        redis_key = f"rl:{window}:{key}"
        try:
            async with client.pipeline(transaction=True) as pipe:
                pipe.incr(redis_key)
                pipe.expire(redis_key, window_seconds + 5)
                count, _ = await pipe.execute()
            return int(count) <= maximum
        except (RedisError, OSError):
            pass
    return allowed(key, maximum, window_seconds)
