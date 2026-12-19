"""Capped exponential backoff with full jitter. Only connection failures are retried; delays never read a clock."""

import random
import time
from collections.abc import Callable

import psycopg


class SyncGaveUp(RuntimeError):
    """The retry cap was reached; the batch was not applied and the checkpoint did not move."""


def backoff_delays(attempts: int, *, base: float = 0.5, cap: float = 30.0, rng: random.Random) -> list[float]:
    return [rng.uniform(0, min(cap, base * 2**attempt)) for attempt in range(attempts)]


def run_with_retries[T](
    operation: Callable[[], T],
    *,
    max_attempts: int = 5,
    base: float = 0.5,
    cap: float = 30.0,
    sleep: Callable[[float], object] = time.sleep,
    rng: random.Random | None = None,
) -> T:
    jitter = rng or random.Random()  # noqa: S311  jitter, not a secret
    delays = backoff_delays(max_attempts - 1, base=base, cap=cap, rng=jitter)
    for attempt in range(max_attempts):
        try:
            return operation()
        except psycopg.OperationalError as exc:
            if attempt == max_attempts - 1:
                raise SyncGaveUp(f"gave up after {max_attempts} attempts") from exc
            sleep(delays[attempt])
    raise AssertionError("unreachable")
