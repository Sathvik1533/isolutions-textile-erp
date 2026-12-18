"""Async-safe circuit breaker: fail fast after repeated failures without holding locks across await."""

from __future__ import annotations

import threading
import time
from collections.abc import Awaitable, Callable
from typing import Any, TypeVar

T = TypeVar("T")


class CircuitOpen(Exception):
    pass


class CircuitBreaker:
    def __init__(self, name: str, failures: int = 3, reset_after: float = 5.0) -> None:
        self.name = name
        self.failures = failures
        self.reset_after = reset_after
        self._count = 0
        self._opened_at: float | None = None
        # Short-lived synchronous lock used solely to update counters/timestamps; NEVER held across `await`.
        self._lock = threading.Lock()

    @property
    def is_open(self) -> bool:
        with self._lock:
            return self._opened_at is not None and (time.monotonic() - self._opened_at) < self.reset_after

    def reset(self) -> None:
        with self._lock:
            self._count = 0
            self._opened_at = None

    def record_failure(self) -> None:
        with self._lock:
            self._count += 1
            if self._count >= self.failures:
                self._opened_at = time.monotonic()

    async def call_async(self, fn: Callable[..., Awaitable[T]], *args: Any, **kwargs: Any) -> T:
        if self.is_open:
            raise CircuitOpen(self.name)
        try:
            result = await fn(*args, **kwargs)
        except Exception:
            self.record_failure()
            raise
        self.reset()
        return result
