"""Bounded budgets, a tenant-fair chooser, and throttle hysteresis."""

import re
from collections import deque
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from enum import StrEnum
from threading import Lock
from time import monotonic

from aisync.config import ConfigError
from aisync.idempotency import TENANT_PATTERN


class WorkClass(StrEnum):
    AUTH = "auth"
    REPORT = "report"
    SYNC = "sync"
    EXPORT = "export"
    AI = "ai"


@dataclass(frozen=True, slots=True)
class Budget:
    global_limit: int
    tenant_limit: int

    def __post_init__(self) -> None:
        if not 1 <= self.tenant_limit <= self.global_limit <= 4096:
            raise ConfigError("Workload limits require 1 <= tenant <= global <= 4096")


def read_budgets(environ: Mapping[str, str]) -> dict[WorkClass, Budget]:
    def required_positive(name: str) -> int:
        value = environ.get(name, "")
        if not re.fullmatch(r"[1-9][0-9]{0,3}", value) or int(value) > 4096:
            raise ConfigError(f"{name} must be a whole number from 1 to 4096")
        return int(value)

    return {
        kind: Budget(
            required_positive(f"AISYNC_{kind.value.upper()}_GLOBAL_LIMIT"),
            required_positive(f"AISYNC_{kind.value.upper()}_TENANT_LIMIT"),
        )
        for kind in WorkClass
    }


class Overloaded(RuntimeError):
    def __init__(self, retry_after_seconds: int = 1) -> None:
        if not 1 <= retry_after_seconds <= 300:
            raise ValueError("Retry-After must range from 1 to 300 seconds")
        super().__init__("Workload capacity is temporarily unavailable")
        self.retry_after_seconds = retry_after_seconds


class FairQueue[Item]:
    """Bounded round robin across the tenants with queued work."""

    def __init__(self, *, global_limit: int, tenant_limit: int) -> None:
        self._budget = Budget(global_limit, tenant_limit)
        self._queues: dict[str, deque[Item]] = {}
        self._turns: deque[str] = deque()
        self._count = 0
        self._lock = Lock()

    def offer(self, tenant: str, item: Item) -> None:
        if not isinstance(tenant, str) or not TENANT_PATTERN.fullmatch(tenant):
            raise ValueError("Invalid workload tenant")
        with self._lock:
            queue = self._queues.get(tenant)
            if self._count >= self._budget.global_limit or (
                queue is not None and len(queue) >= self._budget.tenant_limit
            ):
                raise Overloaded()
            if queue is None:
                queue = self._queues[tenant] = deque()
                self._turns.append(tenant)
            queue.append(item)
            self._count += 1

    def take(self) -> tuple[str, Item] | None:
        with self._lock:
            if not self._turns:
                return None
            tenant = self._turns.popleft()
            queue = self._queues[tenant]
            item = queue.popleft()
            self._count -= 1
            if queue:
                self._turns.append(tenant)
            else:
                del self._queues[tenant]
            return tenant, item


@dataclass(frozen=True, slots=True)
class ProtectiveAction:
    category: WorkClass
    reason: str
    old_cap: int
    new_cap: int
    observed: int


class PressureController:
    """Independent class limits with stepped recovery based on monotonic time."""

    def __init__(
        self,
        budgets: Mapping[WorkClass, Budget],
        *,
        enter: int,
        exit: int,
        dwell: int,
        clock: Callable[[], float] = monotonic,
    ) -> None:
        if budgets.keys() != set(WorkClass):
            raise ConfigError("Every workload class needs its own budget")
        if not 0 <= exit < enter <= 100 or not 1 <= dwell <= 3600:
            raise ConfigError("Pressure thresholds or dwell are outside supported bounds")
        self._base = {kind: budget.global_limit for kind, budget in budgets.items()}
        self._caps = dict(self._base)
        self._last_change: dict[WorkClass, float] = {}
        self._clock = clock
        self._enter = enter
        self._exit = exit
        self._dwell = dwell
        self._lock = Lock()

    def cap(self, kind: WorkClass) -> int:
        with self._lock:
            return self._caps[kind]

    def observe(self, kind: WorkClass, pressure: int) -> ProtectiveAction | None:
        if not 0 <= pressure <= 100:
            raise ValueError("Pressure must be between 0 and 100")
        if kind is WorkClass.AUTH:
            return None
        with self._lock:
            now = self._clock()
            previous = self._last_change.get(kind)
            old = self._caps[kind]
            base = self._base[kind]
            if previous is not None and now - previous < self._dwell:
                return None
            if pressure >= self._enter and old > max(1, base // 2):
                new, reason = max(1, base // 2), "pressure_high"
            elif pressure <= self._exit and old < base:
                new, reason = old + 1, "pressure_recovered"
            else:
                return None
            if new == old:
                return None
            self._caps[kind] = new
            self._last_change[kind] = now
            return ProtectiveAction(kind, reason, old, new, pressure)
