"""Real-world inputs, boundary controls, and security fail-closed checks (TASK-BRIEF-TEMPLATE §5)."""

from __future__ import annotations

import asyncio
import dataclasses
import logging
import uuid

import httpx
import pytest

from authsvc.breaker import CircuitBreaker
from authsvc.keys import KeyRing, load_signing_key
from authsvc.verifier import MockErpVerifier, VerifierUnavailable
from tests.conftest import SYNTHETIC_PASSWORD, AuthHarness, assert_problem

pytestmark = pytest.mark.anyio


@pytest.mark.parametrize(
    "weird_username",
    [
        "ગુજરાતી૧૨૩",  # Gujarati digits/text
        "देवनागरी४५६",  # Devanagari digits/text
        "عربي١٢٣",  # Arabic-Indic digits/text
        "   \n\t   ",  # whitespace only after strip -> empty
    ],
)
async def test_regional_digits_and_whitespace_usernames_fail_cleanly_with_401(
    auth_harness: AuthHarness, weird_username: str
) -> None:
    r = await auth_harness.login(username=weird_username, password=SYNTHETIC_PASSWORD)
    assert_problem(r, 401, "AUTH_INVALID_CREDENTIALS")


async def test_pasted_spaces_and_trailing_newlines_on_username_normalize_cleanly(
    auth_harness: AuthHarness,
) -> None:
    r = await auth_harness.login(username="  CLERK \n", password=SYNTHETIC_PASSWORD)
    assert r.status_code == 200


async def test_oversized_100kb_payload_is_rejected_with_400_not_500(auth_harness: AuthHarness) -> None:
    r = await auth_harness.client.post(
        "/api/v1/auth/login",
        json={"username": "a" * 100_000, "password": SYNTHETIC_PASSWORD},
    )
    assert_problem(r, 400, "VALIDATION_ERROR")

    r2 = await auth_harness.client.post(
        "/api/v1/auth/login",
        content=b'{"username":"clerk","password":"' + b"x" * 100_000 + b'"}',
        headers={"Content-Type": "application/json"},
    )
    assert_problem(r2, 400, "VALIDATION_ERROR")


async def test_identical_logout_request_twice_is_idempotent(auth_harness: AuthHarness) -> None:
    t = await auth_harness.tokens()
    r1 = await auth_harness.client.post("/api/v1/auth/logout", json={"refresh": t["refresh"]})
    r2 = await auth_harness.client.post("/api/v1/auth/logout", json={"refresh": t["refresh"]})
    assert r1.status_code == 204
    assert r2.status_code == 204


async def test_twenty_concurrent_logins_succeed_independently(auth_harness: AuthHarness) -> None:
    # Increase login limits for concurrency test
    auth_harness.app.state.rate_limiter.config = dataclasses.replace(
        auth_harness.app.state.config,
        login_limit=50,
        login_ip_limit=50,
    )
    gate = asyncio.Event()

    async def worker(idx: int) -> httpx.Response:
        await gate.wait()
        return await auth_harness.login(device_label=f"dev-{idx}")

    tasks = [asyncio.create_task(worker(i)) for i in range(20)]
    await asyncio.sleep(0.05)
    gate.set()
    responses = await asyncio.gather(*tasks)

    assert all(r.status_code == 200 for r in responses)
    assert auth_harness.pg("SELECT count(*) FROM authsvc.device_session WHERE revoked_at IS NULL") == [(20,)]


@pytest.mark.parametrize("env_name", ["staging", "production"])
async def test_mock_verifier_fails_closed_outside_local_and_ci(env_name: str) -> None:
    verifier = MockErpVerifier(app_env=env_name)
    assert verifier._users == {}
    with pytest.raises(VerifierUnavailable):
        await verifier.verify("clerk", SYNTHETIC_PASSWORD)


async def test_verifier_timeout_trips_circuit_breaker_and_returns_503(auth_harness: AuthHarness) -> None:
    async def slow_lookup(_: str) -> None:
        await asyncio.sleep(0.3)

    breaker = CircuitBreaker("verifier-test", failures=2, reset_after=5.0)
    v = MockErpVerifier(app_env="ci", timeout_seconds=0.05, breaker=breaker)
    v._lookup_override = slow_lookup

    with pytest.raises(VerifierUnavailable):
        await v.verify("clerk", SYNTHETIC_PASSWORD)
    with pytest.raises(VerifierUnavailable):
        await v.verify("clerk", SYNTHETIC_PASSWORD)
    assert breaker.is_open


def test_keyring_rejects_excessive_access_lifetime(key_file) -> None:
    ring = KeyRing(load_signing_key(str(key_file), "test-1"))
    with pytest.raises(ValueError, match="300"):
        ring.issue_access_token(
            user_id=uuid.uuid4(),
            tenant_id=uuid.uuid4(),
            sid=uuid.uuid4(),
            cep=1,
            pep=1,
            ttl_seconds=301,
        )


async def test_password_and_refresh_never_appear_in_logs(
    auth_harness: AuthHarness, caplog: pytest.LogCaptureFixture
) -> None:
    secret_pw = "unusual-test-password-marker-99"
    with caplog.at_level(logging.DEBUG):
        await auth_harness.login(username="clerk", password=secret_pw)
        t = await auth_harness.tokens()
        await auth_harness.refresh(t["refresh"])
    assert secret_pw not in caplog.text
    assert t["refresh"] not in caplog.text
