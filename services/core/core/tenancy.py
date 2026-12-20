"""Per-tenant database routing under one connection budget (T06.2, ADR-61, DECISIONS #61, #62, #73; CX5 findings).

- The tenant comes only from the verified token (request.tenant_id) and the control-plane registry
  (Tenant.db_name, Tenant.routing_state); nothing a client sends names a database, host or role.
- Runtime connections log in as the tenant's own role (credentials in one file per database under SECRETS_DIR,
  never in the database, argv or logs). That role is not superuser, so row-level security still applies inside.
- Each tenant alias has Django's psycopg pool (max PER_TENANT, idle expiry). A process may hold at most BUDGET
  leases across all tenants and PER_TENANT per tenant; over either limit a lease fails at once with TenantBusy
  (503 TENANT_BUSY, Retry-After 1). Leases nest per thread: an inner scope reuses the outer slot and connection.
- Migrations run on a separate direct (unpooled) admin alias as the owner (fleet step `migrate_tenant`); a tenant
  database behind the code's latest tenant-app migration is refused (version gate) until the fleet step runs.
"""

from __future__ import annotations

import copy
import json
import re
import threading
import uuid
from collections import defaultdict
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from django.conf import settings
from django.db import connections

PROVIDER_RESERVED = 15  # Azure keeps these for itself (CX5, Azure flexible-server limits page)
APP_RESERVED = 3  # admin, migrations, control plane
CEILING = 32
DB_NAME = re.compile(r"^[a-z][a-z0-9_]{0,62}$")
RESERVED_DBS = frozenset({"postgres", "template0", "template1"})
RUNTIME_PREFIX = "tenant_rt_"
ADMIN_PREFIX = "tenant_admin_"
TENANT_APPS = ("orgctx", "reports")  # apps whose tables live only in tenant databases


class TenantBusy(Exception):
    retry_after_seconds = 1


class TenantUnavailable(Exception):
    """Unknown, suspended, unmigrated or misconfigured tenant. Carries no detail on purpose (no leaks)."""


def connection_budget(max_connections: int, workers: int) -> int:
    """Tenant connections one process may hold: min(32, max_connections - 15 - 3) split across workers."""
    if max_connections < 1 or workers < 1:
        raise ValueError("max_connections and workers must be positive")
    per_worker = min(CEILING, max_connections - PROVIDER_RESERVED - APP_RESERVED) // workers
    if per_worker < 1:
        raise ValueError("no tenant connections left for each worker")
    return per_worker


_lock = threading.Lock()
_active: dict[str, int] = defaultdict(int)  # runtime alias -> leases held in this process
_local = threading.local()  # per thread: alias -> nesting depth
_gate_passed: set[str] = set()


def _cfg() -> dict[str, Any]:
    cfg: dict[str, Any] = settings.TENANT_ROUTING
    return cfg


def _valid_db(name: Any) -> str:
    if not isinstance(name, str) or not DB_NAME.fullmatch(name) or name in RESERVED_DBS:
        raise TenantUnavailable
    return name


def _register(alias: str, db: str, user: str, password: str, pool: dict[str, Any] | None) -> None:
    if alias in connections.settings:
        return
    cfg = copy.deepcopy(connections.settings["default"])
    cfg.update(NAME=db, USER=user, PASSWORD=password, CONN_MAX_AGE=0)
    options = {k: v for k, v in cfg.get("OPTIONS", {}).items() if k != "pool"}
    if pool:
        options["pool"] = pool
    cfg["OPTIONS"] = options
    connections.settings[alias] = cfg


def admin_alias(db: str) -> str:
    """Direct owner connection to a tenant database: migrations, provisioning and seeding only, never requests."""
    db = _valid_db(db)
    alias = ADMIN_PREFIX + db
    owner = connections.settings["default"]
    _register(alias, db, owner["USER"], owner["PASSWORD"], None)
    return alias


def _credentials(db: str) -> tuple[str, str]:
    try:
        raw = json.loads((Path(_cfg()["SECRETS_DIR"]) / f"{db}.json").read_text(encoding="utf-8"))
        user, password = raw["user"], raw["password"]
    except (OSError, ValueError, KeyError, TypeError):
        raise TenantUnavailable from None
    if not isinstance(user, str) or not isinstance(password, str) or not user or not password:
        raise TenantUnavailable
    return user, password


def _runtime_alias(tenant_id: uuid.UUID) -> tuple[str, str]:
    from core.identity.models import Tenant

    row = Tenant.objects.filter(pk=tenant_id).values_list("db_name", "routing_state").first()
    if row is None or row[1] != "active":
        raise TenantUnavailable
    db = _valid_db(row[0])
    alias = RUNTIME_PREFIX + db
    if alias not in connections.settings:
        user, password = _credentials(db)
        pool = {"min_size": 0, "max_size": _cfg()["PER_TENANT"], "max_idle": _cfg()["IDLE_SECONDS"], "timeout": 2}
        _register(alias, db, user, password, pool)
    return alias, db


def _latest_tenant_migrations() -> list[tuple[str, str]]:
    from django.db.migrations.loader import MigrationLoader

    graph = MigrationLoader(None, ignore_no_migrations=True).graph
    return [(app, str(graph.leaf_nodes(app)[0][1])) for app in TENANT_APPS]


def _version_gate(alias: str) -> None:
    if alias in _gate_passed:
        return
    try:
        with connections[alias].cursor() as c:
            ok = True
            for app, name in _latest_tenant_migrations():
                c.execute("SELECT 1 FROM django_migrations WHERE app = %s AND name = %s", [app, name])
                ok = ok and c.fetchone() is not None
    except Exception:  # noqa: BLE001  any failure here means the tenant cannot be served safely
        raise TenantUnavailable from None
    if not ok:
        raise TenantUnavailable
    _gate_passed.add(alias)


def _acquire(alias: str) -> None:
    with _lock:
        if _active[alias] >= _cfg()["PER_TENANT"] or sum(_active.values()) >= _cfg()["BUDGET"]:
            raise TenantBusy
        _active[alias] += 1


def _release(alias: str) -> None:
    with _lock:
        _active[alias] -= 1
        if not _active[alias]:
            del _active[alias]


def in_use() -> int:
    with _lock:
        return sum(_active.values())


@contextmanager
def lease(tenant_id: uuid.UUID) -> Iterator[str]:
    """Yield the tenant's runtime alias inside the budget; always return the slot and the connection."""
    alias, _ = _runtime_alias(tenant_id)
    depth: dict[str, int] = _local.__dict__.setdefault("depth", {})
    if depth.get(alias):
        depth[alias] += 1
        try:
            yield alias
        finally:
            depth[alias] -= 1
        return
    _acquire(alias)
    depth[alias] = 1
    try:
        _version_gate(alias)
        yield alias
    finally:
        del depth[alias]
        try:
            connections[alias].close()  # back to the pool; never kept across requests
        finally:
            _release(alias)


def migrate_tenant(db: str) -> None:
    """Fleet step for one tenant database: migrate as the owner, then grant the runtime role its table rights."""
    from django.core.management import call_command
    from psycopg import sql

    alias = admin_alias(db)
    call_command("migrate", database=alias, verbosity=0, interactive=False)
    role, _ = _credentials(db)
    with connections[alias].cursor() as c:
        ident = sql.Identifier(role)
        for statement in (
            "GRANT USAGE ON SCHEMA public TO {}",
            "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {}",
            "GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {}",
            "REVOKE INSERT, UPDATE, DELETE ON django_migrations, orgctx_userepoch, reports_reportdefinition FROM {}",
            "REVOKE INSERT, UPDATE, DELETE ON reports_piece FROM {}",  # filled by the sync (T13b), never by requests
            "REVOKE UPDATE ON reports_snapshot FROM {}",  # a snapshot is replaced whole, never edited
        ):
            c.execute(sql.SQL(statement).format(ident).as_string(c.connection))
    connections[alias].close()
    _gate_passed.discard(RUNTIME_PREFIX + db)


def reset_for_tests() -> None:
    """Drop every tenant alias, pool and counter of this process (test isolation only)."""
    with _lock:
        _active.clear()
        _gate_passed.clear()
    _local.__dict__.pop("depth", None)
    for alias in [a for a in connections.settings if a.startswith((RUNTIME_PREFIX, ADMIN_PREFIX))]:
        try:
            wrapper = connections[alias]
            wrapper.close()
            wrapper.close_pool()
        finally:
            del connections[alias]
            del connections.settings[alias]


class TenantRouter:
    """Tenant apps (orgctx, reports) live only in tenant databases, the rest only in the control plane. No guessing."""

    def allow_migrate(self, db: str, app_label: str, **hints: Any) -> bool:
        tenant_db = db.startswith((RUNTIME_PREFIX, ADMIN_PREFIX))
        return tenant_db if app_label in TENANT_APPS else not tenant_db

    def allow_relation(self, obj1: Any, obj2: Any, **hints: Any) -> bool:
        return True  # orgctx rows reference control-plane ids without a database-level foreign key
