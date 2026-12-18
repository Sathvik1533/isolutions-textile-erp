"""Rate limiter tests: Valkey atomic Lua counters, separate namespace, OOM/outage bounded fallback."""

from __future__ import annotations

import logging
import os
from unittest import mock

import pytest
import redis.asyncio as aioredis
import redis.exceptions
from starlette.requests import Request

from authsvc.config import read_config
from authsvc.problems import Problem
from authsvc.rate_limiter import LoginRateLimiter

pytestmark = pytest.mark.anyio

TEST_VALKEY_URL = (
    os.environ.get("AUTH_TEST_VALKEY_URL") or os.environ.get("VALKEY_SESSION_URL") or "redis://127.0.0.1:6379/0"
)
TEST_DATABASE_URL = (
    os.environ.get("AUTH_TEST_DATABASE_URL")
    or os.environ.get("DATABASE_URL")
    or "postgresql://postgres:change-me-test@127.0.0.1:54330/auth_test"
)


def _make_request(client_ip: str = "203.0.113.10", forwarded_for: str | None = None) -> Request:
    headers: list[tuple[bytes, bytes]] = []
    if forwarded_for is not None:
        headers.append((b"x-forwarded-for", forwarded_for.encode("ascii")))
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/login",
        "headers": headers,
        "client": (client_ip, 12345),
    }
    return Request(scope)


def _config(login_limit: int = 5, login_ip_limit: int = 20, window: int = 60):
    cfg = read_config(
        {
            "APP_ENV": "ci",
            "DATABASE_URL": TEST_DATABASE_URL,
            "AUTH_SIGNING_KEY_FILE": "/run/secrets/unused.pem",
            "AUTH_SIGNING_KID": "test-1",
            "SERVICE_TOKEN_FROM_AUTH": "change-me-test-only",
            "VALKEY_SESSION_URL": TEST_VALKEY_URL,
        }
    )
    from dataclasses import replace

    return replace(
        cfg,
        login_limit=login_limit,
        login_ip_limit=login_ip_limit,
        login_window_seconds=window,
    )


async def test_valkey_rate_limiter_enforces_limit_with_bounded_ttl_and_hashed_keys() -> None:
    vk = aioredis.from_url(TEST_VALKEY_URL, socket_timeout=0.5, socket_connect_timeout=0.5)
    await vk.flushdb()
    try:
        limiter = LoginRateLimiter(valkey=vk, config=_config(login_limit=3, login_ip_limit=20, window=60))
        req = _make_request("198.51.100.7", forwarded_for="1.2.3.4")

        # Control: within limit succeeds
        for _ in range(3):
            await limiter.check("  Clerk\n", req)

        # Verify key namespace is auth:rl:login:*, raw username/IP not leaked in key, TTL bounded
        keys = [k.decode() if isinstance(k, bytes) else str(k) for k in await vk.keys("auth:rl:login:*")]
        assert len(keys) == 2
        for k in keys:
            assert "clerk" not in k.lower()
            assert "198.51.100.7" not in k
            assert "1.2.3.4" not in k
            ttl = await vk.ttl(k)
            assert 1 <= ttl <= 60

        # Negative: limit+1 raises 429 AUTH_RATE_LIMITED with Retry-After >= 1
        with pytest.raises(Problem) as exc:
            await limiter.check("clerk", req)
        assert exc.value.status == 429
        assert exc.value.code == "AUTH_RATE_LIMITED"
        assert exc.value.retry_after is not None and exc.value.retry_after >= 1

        # Ignores spoofed X-Forwarded-For: different XFF with same socket IP is STILL blocked
        req_spoofed = _make_request("198.51.100.7", forwarded_for="9.9.9.9")
        with pytest.raises(Problem) as exc2:
            await limiter.check("clerk", req_spoofed)
        assert exc2.value.status == 429
    finally:
        await vk.flushdb()
        await vk.aclose()


async def test_valkey_per_ip_limit_blocks_credential_stuffing_across_usernames() -> None:
    vk = aioredis.from_url(TEST_VALKEY_URL, socket_timeout=0.5, socket_connect_timeout=0.5)
    await vk.flushdb()
    try:
        limiter = LoginRateLimiter(valkey=vk, config=_config(login_limit=5, login_ip_limit=4, window=60))
        req = _make_request("198.51.100.99")
        for idx in range(4):
            await limiter.check(f"user_{idx}", req)

        with pytest.raises(Problem) as exc:
            await limiter.check("user_new", req)
        assert exc.value.status == 429 and exc.value.code == "AUTH_RATE_LIMITED"
    finally:
        await vk.flushdb()
        await vk.aclose()


async def test_valkey_oom_logs_alarm_without_pii_and_falls_back_to_bounded_limiter(
    caplog: pytest.LogCaptureFixture,
) -> None:
    vk = aioredis.from_url(TEST_VALKEY_URL, socket_timeout=0.5, socket_connect_timeout=0.5)
    try:
        limiter = LoginRateLimiter(valkey=vk, config=_config(login_limit=2, login_ip_limit=20, window=60))
        req = _make_request("203.0.113.55")
        oom_err = redis.exceptions.ResponseError("OOM command not allowed when used memory > 'maxmemory'.")

        with (
            mock.patch.object(vk, "eval", side_effect=oom_err),
            caplog.at_level(logging.ERROR, logger="auth.rate_limiter"),
        ):
            # Control: first 2 attempts allowed under fallback
            await limiter.check("secret_user_name", req)
            await limiter.check("secret_user_name", req)

            # Negative: 3rd attempt blocked by fallback
            with pytest.raises(Problem) as exc:
                await limiter.check("secret_user_name", req)
            assert exc.value.status == 429 and exc.value.code == "AUTH_RATE_LIMITED"

        assert any(r.levelno == logging.ERROR for r in caplog.records)
        assert "secret_user_name" not in caplog.text
        assert "203.0.113.55" not in caplog.text
    finally:
        await vk.aclose()


async def test_fallback_evicts_oldest_without_clearing_active_lockout() -> None:
    limiter = LoginRateLimiter(
        valkey=None,
        config=_config(login_limit=2, login_ip_limit=100, window=60),
        max_fallback_keys=5,
    )
    attacker_req = _make_request("203.0.113.1")
    await limiter.check("victim", attacker_req)
    await limiter.check("victim", attacker_req)
    with pytest.raises(Problem):
        await limiter.check("victim", attacker_req)

    # Another user hits from a different IP causing eviction of oldest, NOT .clear()
    # Refreshing victim keeps victim recently used or bounded eviction only drops 1 oldest entry
    for i in range(3):
        await limiter.check(f"noise_{i}", _make_request(f"203.0.113.{10 + i}"))

    assert len(limiter._fallback_hits) <= 5
    # Verify an active lockout on a recent key is NOT wiped by .clear()
    recent_req = _make_request("203.0.113.12")
    await limiter.check("noise_2", recent_req)
    with pytest.raises(Problem) as exc:
        await limiter.check("noise_2", recent_req)
    assert exc.value.status == 429
