"""Prototype routing and pools for the disposable tenancy spike."""

from collections import defaultdict
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from threading import Lock
from time import monotonic
from typing import Protocol
from uuid import UUID


@dataclass(frozen=True)
class Route:
    tenant: UUID
    state: str


def resolve_route(
    verified_claims: Mapping[str, object], registry: Mapping[UUID, Route]
) -> Route:
    """Caller verifies the token and live membership before supplying claims."""
    raw = verified_claims.get("tid")
    if not isinstance(raw, str) or len(raw) != 36:
        raise ValueError("Tenant route unavailable")
    try:
        tenant = UUID(raw)
    except ValueError:
        raise ValueError("Tenant route unavailable") from None
    route = registry.get(tenant)
    if (
        str(tenant) != raw
        or route is None
        or route.tenant != tenant
        or route.state != "active"
    ):
        raise ValueError("Tenant route unavailable")
    return route


class Connection(Protocol):
    @property
    def closed(self) -> bool: ...
    @property
    def broken(self) -> bool: ...
    def rollback(self) -> None: ...
    def execute(self, sql: str) -> object: ...
    def close(self) -> None: ...


class BudgetExhausted(RuntimeError):
    retry_after_seconds = 1


class TenantPools[ConnectionT: Connection]:
    """One process owns the tenant budget. The caller sets aside reserved capacity.

    Factories must enforce a connect timeout and return autocommit connections.
    Held, idle and in-flight opens all occupy budget until closed or returned.
    """

    def __init__(
        self,
        connect: Callable[[Route], ConnectionT],
        budget: int,
        per_tenant: int,
        idle_seconds: float,
        clock: Callable[[], float] = monotonic,
    ):
        if not 1 <= per_tenant <= budget <= 500 or not 0 < idle_seconds <= 3600:
            raise ValueError("Invalid pool limits")
        self.connect = connect
        self.budget = budget
        self.per_tenant = per_tenant
        self.idle_seconds = idle_seconds
        self.clock = clock
        self.lock = Lock()
        self.active: dict[Route, int] = defaultdict(int)
        self.idle: dict[Route, list[tuple[float, ConnectionT]]] = {}

    def counts(self) -> tuple[int, int]:
        with self.lock:
            return sum(self.active.values()), sum(map(len, self.idle.values()))

    def _evict(self, cutoff: float) -> None:
        for route, entries in list(self.idle.items()):
            remaining = []
            for returned, connection in entries:
                if returned <= cutoff or connection.closed or connection.broken:
                    connection.close()
                else:
                    remaining.append((returned, connection))
            if remaining:
                self.idle[route] = remaining
            else:
                del self.idle[route]

    def evict_idle(self) -> None:
        with self.lock:
            self._evict(self.clock() - self.idle_seconds)

    def close_idle(self) -> None:
        with self.lock:
            self._evict(float("inf"))

    def _checkout(self, route: Route) -> ConnectionT | None:
        with self.lock:
            self._evict(self.clock() - self.idle_seconds)
            active = self.active.get(route, 0)
            if active >= self.per_tenant:
                raise BudgetExhausted("Tenant connection budget exhausted")
            entries = self.idle.get(route)
            if entries:
                _, connection = entries.pop()
                if not entries:
                    del self.idle[route]
            else:
                count = sum(self.active.values()) + sum(map(len, self.idle.values()))
                if count == self.budget:
                    raise BudgetExhausted("Shared tenant connection budget exhausted")
                connection = None
            self.active[route] = active + 1
            return connection

    @contextmanager
    def lease(self, route: Route) -> Iterator[ConnectionT]:
        connection = self._checkout(route)
        reusable = False
        try:
            if connection is None:
                connection = self.connect(route)
            yield connection
            if not connection.closed and not connection.broken:
                try:
                    connection.rollback()
                    connection.execute("DISCARD ALL")
                except Exception:  # noqa: BLE001  A failed reset must discard the whole connection.
                    connection.close()
                else:
                    reusable = True
        finally:
            if connection is not None and not reusable:
                connection.close()
            with self.lock:
                self.active[route] -= 1
                if not self.active[route]:
                    del self.active[route]
                if connection is not None and reusable:
                    self.idle.setdefault(route, []).append((self.clock(), connection))
