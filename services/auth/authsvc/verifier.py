"""ERP credential verifier interface and dev-only synthetic mock (D12/T04)."""

from __future__ import annotations

import asyncio
import hmac
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol

from authsvc.breaker import CircuitBreaker, CircuitOpen
from authsvc.config import LOCAL_ENVS


class VerifierUnavailable(Exception):
    """Raised when the Desktop ERP verifier relay is unreachable, open-circuit, or disabled."""


@dataclass(frozen=True)
class VerifiedErpIdentity:
    erp_user_ref: str
    site: str


class ErpCredentialVerifier(Protocol):
    async def verify(self, username: str, password: str) -> VerifiedErpIdentity | None: ...


# Low-entropy synthetic fixtures used ONLY in local and ci (matching core's seed_t04_synthetic).
DEFAULT_SYNTHETIC_USERS: dict[str, tuple[str, str, str]] = {
    "clerk": ("correct-horse-1", "U1", "site-a"),
    "viewer": ("correct-horse-1", "U2", "site-a"),
    "manager": ("correct-horse-1", "U3", "site-a"),
    "admin": ("correct-horse-1", "U4", "site-a"),
    "locked_user": ("correct-horse-1", "U5", "site-a"),
    "other": ("correct-horse-1", "U9", "site-b"),
}


class MockErpVerifier:
    """Dev/CI-only stand-in for the Desktop ERP verifier reached through the connector relay.

    Loads synthetic fixtures ONLY when app_env in {"local", "ci"} and fails closed outside local/ci.
    Passwords never leave this boundary.
    """

    def __init__(
        self,
        *,
        app_env: str,
        users: dict[str, tuple[str, str, str]] | None = None,
        timeout_seconds: float = 2.0,
        breaker: CircuitBreaker | None = None,
    ) -> None:
        self._app_env = app_env
        self._timeout_seconds = timeout_seconds
        self._breaker = breaker or CircuitBreaker("erp_verifier")
        self.down = False
        self._lookup_override: Callable[[str], Awaitable[tuple[str, str, str] | None]] | None = None
        if app_env in LOCAL_ENVS:
            self._users: dict[str, tuple[str, str, str]] = (
                dict(users) if users is not None else dict(DEFAULT_SYNTHETIC_USERS)
            )
        else:
            self._users = {}

    async def _lookup(self, normalized_username: str) -> tuple[str, str, str] | None:
        if self.down:
            raise VerifierUnavailable("ERP verifier marked unavailable")
        if self._lookup_override is not None:
            return await self._lookup_override(normalized_username)
        return self._users.get(normalized_username)

    async def verify(self, username: str, password: str) -> VerifiedErpIdentity | None:
        if self._app_env not in LOCAL_ENVS:
            raise VerifierUnavailable("MockErpVerifier is disabled outside local and ci")

        normalized = username.strip().lower()

        async def _call() -> VerifiedErpIdentity | None:
            async with asyncio.timeout(self._timeout_seconds):
                entry = await self._lookup(normalized)
            expected = entry[0] if entry is not None else "x" * max(len(password or ""), 1)
            matched = hmac.compare_digest(expected.encode("utf-8"), (password or "").encode("utf-8"))
            if not matched or entry is None or not normalized:
                return None
            return VerifiedErpIdentity(erp_user_ref=entry[1], site=entry[2])

        try:
            return await self._breaker.call_async(_call)
        except (CircuitOpen, TimeoutError) as exc:
            raise VerifierUnavailable("ERP verifier timed out or circuit is open") from exc
