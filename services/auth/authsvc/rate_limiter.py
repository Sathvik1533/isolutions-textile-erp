"""Login rate limiter backed by session Valkey (atomic Lua) with bounded in-process fallback."""

from __future__ import annotations

import hashlib
import logging
import threading
import time
from collections import OrderedDict
from typing import Any, cast

import redis.asyncio as aioredis
import redis.exceptions
from fastapi import Request

from authsvc.breaker import CircuitBreaker, CircuitOpen
from authsvc.config import Config
from authsvc.problems import Problem

log = logging.getLogger("auth.rate_limiter")

# Atomic INCR + EXPIRE + TTL self-healing for both user+IP and per-IP counters in one round-trip.
_LUA_SLIDING_KEYS = """
local results = {}
local win = tonumber(ARGV[1])
for i = 1, #KEYS do
    local c = redis.call('INCR', KEYS[i])
    if c == 1 then
        redis.call('EXPIRE', KEYS[i], win)
    end
    local ttl = redis.call('TTL', KEYS[i])
    if ttl < 0 then
        redis.call('EXPIRE', KEYS[i], win)
        ttl = win
    end
    results[#results + 1] = c
    results[#results + 1] = ttl
end
return results
"""


def _hash_part(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


class LoginRateLimiter:
    """Rate-limits login attempts per (normalized username, client IP) and per client IP.

    Keys are SHA-256 hashed inside `auth:rl:login:*` so long/hostile usernames cannot bloat memory
    or inject delimiters. Falls back to a bounded OrderedDict (evicting oldest key, never .clear())
    when Valkey is unreachable or hits noeviction OOM.
    """

    def __init__(
        self,
        *,
        valkey: aioredis.Redis | None,
        config: Config,
        breaker: CircuitBreaker | None = None,
        max_fallback_keys: int = 10_000,
    ) -> None:
        self._valkey = valkey
        self.config = config
        self._breaker = breaker or CircuitBreaker("valkey_rate_limiter")
        self._max_fallback_keys = max_fallback_keys
        self._fallback_lock = threading.Lock()
        self._fallback_hits: OrderedDict[str, list[float]] = OrderedDict()

    def set_valkey(self, valkey: aioredis.Redis | None) -> None:
        self._valkey = valkey
        self._breaker.reset()

    def _record_fallback(self, key: str, now: float, window: int) -> tuple[int, int]:
        hits = [t for t in self._fallback_hits.get(key, ()) if (now - t) < window]
        hits.append(now)
        if key not in self._fallback_hits and len(self._fallback_hits) >= self._max_fallback_keys:
            self._fallback_hits.popitem(last=False)
        self._fallback_hits[key] = hits
        self._fallback_hits.move_to_end(key)
        oldest = hits[0]
        retry_after = max(int(window - (now - oldest)) + 1, 1)
        return len(hits), retry_after

    def _check_fallback(self, uip_key: str, ip_key: str, window: int) -> tuple[int, int, int, int]:
        now = time.monotonic()
        with self._fallback_lock:
            uip_count, uip_ttl = self._record_fallback(uip_key, now, window)
            ip_count, ip_ttl = self._record_fallback(ip_key, now, window)
        return uip_count, uip_ttl, ip_count, ip_ttl

    async def _check_valkey(self, uip_key: str, ip_key: str, window: int) -> tuple[int, int, int, int]:
        vk = self._valkey
        if vk is None:
            raise RuntimeError("Valkey client is not configured")

        async def _eval() -> list[Any]:
            raw_eval = cast(Any, vk.eval(_LUA_SLIDING_KEYS, 2, uip_key, ip_key, str(window)))
            res = await raw_eval
            return list(res)

        values = await self._breaker.call_async(_eval)
        if len(values) != 4:
            raise redis.exceptions.ResponseError("unexpected rate limiter lua response length")
        return int(values[0]), max(int(values[1]), 1), int(values[2]), max(int(values[3]), 1)

    async def check(self, username: str, request: Request) -> None:
        normalized = username.strip().lower()
        client_ip = request.client.host if request.client else "unknown"
        h_user = _hash_part(normalized)
        h_ip = _hash_part(client_ip)
        uip_key = f"auth:rl:login:uip:{h_user}:{h_ip}"
        ip_key = f"auth:rl:login:ip:{h_ip}"
        window = self.config.login_window_seconds

        if self._valkey is not None:
            try:
                uip_count, uip_ttl, ip_count, ip_ttl = await self._check_valkey(uip_key, ip_key, window)
            except redis.exceptions.ResponseError as exc:
                if "oom" in str(exc).lower():
                    log.error(
                        "valkey session instance out of memory; using bounded local rate limiter",
                        extra={"error": "OOM"},
                    )
                else:
                    log.warning(
                        "valkey rate limiter error; using bounded local rate limiter",
                        extra={"error": type(exc).__name__},
                    )
                uip_count, uip_ttl, ip_count, ip_ttl = self._check_fallback(uip_key, ip_key, window)
            except (CircuitOpen, redis.exceptions.RedisError, TimeoutError, OSError) as exc:
                log.warning(
                    "valkey rate limiter unavailable; using bounded local rate limiter",
                    extra={"error": type(exc).__name__},
                )
                uip_count, uip_ttl, ip_count, ip_ttl = self._check_fallback(uip_key, ip_key, window)
        else:
            uip_count, uip_ttl, ip_count, ip_ttl = self._check_fallback(uip_key, ip_key, window)

        uip_over = uip_count > self.config.login_limit
        ip_over = ip_count > self.config.login_ip_limit
        if uip_over or ip_over:
            retry_after = max(
                uip_ttl if uip_over else 0,
                ip_ttl if ip_over else 0,
                1,
            )
            raise Problem(429, "AUTH_RATE_LIMITED", retry_after=retry_after)
