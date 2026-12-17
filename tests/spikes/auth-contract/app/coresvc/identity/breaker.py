"""Circuit breaker (own copy: services never import each other). Stops retry storms against a failing dependency."""
import threading
import time


class CircuitOpen(Exception):
    pass


class CircuitBreaker:
    def __init__(self, name: str, failures: int = 3, reset_after: float = 5.0) -> None:
        self.name, self.failures, self.reset_after = name, failures, reset_after
        self._count = 0
        self._opened_at: float | None = None
        self._lock = threading.Lock()

    @property
    def is_open(self) -> bool:
        with self._lock:
            return self._opened_at is not None and time.monotonic() - self._opened_at < self.reset_after

    def reset(self) -> None:
        with self._lock:
            self._count, self._opened_at = 0, None

    def call(self, fn, *args, **kwargs):
        if self.is_open:
            raise CircuitOpen(self.name)
        try:
            result = fn(*args, **kwargs)
        except Exception:
            with self._lock:
                self._count += 1
                if self._count >= self.failures:
                    self._opened_at = time.monotonic()  # (re)open; a later call is the half-open trial
            raise
        self.reset()
        return result
