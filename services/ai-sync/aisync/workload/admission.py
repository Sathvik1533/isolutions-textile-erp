"""Atomic Valkey admission with reserved emergency capacity for auth."""

import hashlib
import logging
import re
from collections import Counter
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from threading import Lock
from time import monotonic
from typing import Protocol
from uuid import uuid4

from redis.exceptions import ConnectionError, TimeoutError

from aisync.config import ConfigError
from aisync.idempotency import TENANT_PATTERN
from aisync.workload.controls import Budget, Overloaded, WorkClass

log = logging.getLogger("aisync.workload")

# Three fixed keys per class. Expired leases are pruned before admission and
# the set has at most global_limit elements. Loss of the generation marker
# forces a full lease-horizon quarantine, even if the lease set was lost.
ACQUIRE = """
local ttl = tonumber(ARGV[1])
local global_limit = tonumber(ARGV[2])
local tenant_limit = tonumber(ARGV[3])
local tenant = ARGV[4]
local member = ARGV[5]
if redis.call('EXISTS', KEYS[2]) == 0 then
    redis.call('PSETEX', KEYS[2], 3 * ttl, '1')
    redis.call('PSETEX', KEYS[3], ttl, '1')
    return -1
end
if redis.call('EXISTS', KEYS[3]) ~= 0 then return -1 end
local now = redis.call('TIME')
local ms = now[1] * 1000 + math.floor(now[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ms)
if redis.call('ZCARD', KEYS[1]) >= global_limit then return 0 end
local count = 0
for _, held in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do
    if string.sub(held, 1, #tenant) == tenant then count = count + 1 end
end
if count >= tenant_limit then return 0 end
redis.call('ZADD', KEYS[1], ms + ttl, member)
redis.call('PEXPIRE', KEYS[1], ttl)
redis.call('PEXPIRE', KEYS[2], 3 * ttl)
return 1
"""
RELEASE = "return redis.call('ZREM', KEYS[1], ARGV[1])"


class ScriptClient(Protocol):
    def eval(self, script: str, numkeys: int, *keys_and_args: str | int) -> object: ...


@dataclass(frozen=True, slots=True)
class Lease:
    category: WorkClass
    member: str
    local: bool


class Admission:
    """An injected client must have bounded socket deadlines and an admission-only ACL.

    The emergency auth share is reserved even while Valkey is healthy, so one
    partitioned worker cannot cause distributed + fallback auth to exceed the cap.
    Worker lifetime must be bounded below the lease before wiring this to effects.
    """

    def __init__(
        self,
        client: ScriptClient,
        budgets: Mapping[WorkClass, Budget],
        *,
        workers: int,
        lease_seconds: int,
        clock: Callable[[], float] = monotonic,
        namespace: str = "aisync:admission:v1",
    ) -> None:
        if budgets.keys() != set(WorkClass) or not 1 <= workers <= 128 or not 1 <= lease_seconds <= 1800:
            raise ConfigError("Invalid workload lease configuration")
        if not re.fullmatch(r"aisync:admission:v1(?::[0-9a-f]{32})?", namespace):
            raise ConfigError("Invalid admission namespace")
        auth = budgets[WorkClass.AUTH]
        self._local_global = auth.global_limit // (2 * workers)
        self._local_tenant_limit = auth.tenant_limit // (2 * workers)
        if not self._local_tenant_limit:
            raise ConfigError("Auth capacity cannot reserve an emergency slot per worker and tenant")
        self._budgets = dict(budgets)
        self._budgets[WorkClass.AUTH] = Budget(
            auth.global_limit - workers * self._local_global,
            auth.tenant_limit - workers * self._local_tenant_limit,
        )
        self._eval: Callable[..., object] = client.eval
        self._ttl = lease_seconds * 1000
        self._clock = clock
        self._retry_until = float("-inf")
        self._outages = 0
        self._local: set[str] = set()
        self._local_count: Counter[str] = Counter()
        self._lock = Lock()
        self._namespace = namespace

    @property
    def outages(self) -> int:
        with self._lock:
            return self._outages

    def _key(self, kind: WorkClass, suffix: str) -> str:
        return f"{self._namespace}:{kind.value}:{suffix}"

    def _outage(self) -> None:
        with self._lock:
            now = self._clock()
            if now >= self._retry_until:
                self._outages += 1
                log.warning("Valkey admission unavailable; emergency limits active")
            self._retry_until = max(self._retry_until, now + 2)

    def _emergency(self, kind: WorkClass, prefix: str, member: str) -> Lease:
        if kind is not WorkClass.AUTH:
            raise Overloaded(2)
        with self._lock:
            if len(self._local) >= self._local_global or self._local_count[prefix] >= self._local_tenant_limit:
                raise Overloaded(2)
            self._local.add(member)
            self._local_count[prefix] += 1
        return Lease(kind, member, True)

    def acquire(self, kind: WorkClass, tenant: str, *, pressure_cap: int | None = None) -> Lease:
        if not isinstance(tenant, str) or not TENANT_PATTERN.fullmatch(tenant):
            raise ValueError("Invalid workload tenant")
        budget = self._budgets[kind]
        if pressure_cap is not None and not 0 <= pressure_cap <= 4096:
            raise ValueError("Invalid pressure cap")
        global_limit = budget.global_limit
        if kind is not WorkClass.AUTH and pressure_cap is not None:
            global_limit = min(global_limit, pressure_cap)
        if global_limit == 0:
            raise Overloaded()
        tenant_prefix = hashlib.sha256(tenant.encode("ascii")).hexdigest() + ":"
        member = tenant_prefix + uuid4().hex
        with self._lock:
            hold_down = self._clock() < self._retry_until
        if hold_down:
            return self._emergency(kind, tenant_prefix, member)
        try:
            result = self._eval(
                ACQUIRE,
                3,
                self._key(kind, "leases"),
                self._key(kind, "epoch"),
                self._key(kind, "warmup"),
                self._ttl,
                global_limit,
                budget.tenant_limit,
                tenant_prefix,
                member,
            )
        except (ConnectionError, TimeoutError):
            self._outage()
            return self._emergency(kind, tenant_prefix, member)
        if result == -1:
            return self._emergency(kind, tenant_prefix, member)
        if result != 1:
            raise Overloaded()
        return Lease(kind, member, False)

    def release(self, lease: Lease) -> None:
        if lease.local:
            with self._lock:
                if lease.member not in self._local:
                    return
                self._local.remove(lease.member)
                tenant_prefix = lease.member[:65]
                self._local_count[tenant_prefix] -= 1
                if self._local_count[tenant_prefix] == 0:
                    del self._local_count[tenant_prefix]
            return
        try:
            self._eval(RELEASE, 1, self._key(lease.category, "leases"), lease.member)
        except (ConnectionError, TimeoutError):
            self._outage()  # Lease expiry, not a retry, releases the slot after an ambiguous result.
