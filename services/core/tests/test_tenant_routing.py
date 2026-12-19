"""T06.2 acceptance: per-tenant database routing under one connection budget. Written BEFORE the implementation.

Source: ADR-61, DECISIONS #61, #62, #73, CX5 findings (#40). Contract:
- core.tenancy.connection_budget(max_connections, workers) = min(32, max_connections - 15 - 3) // workers, >= 1.
- core.tenancy.lease(tenant_id) yields the tenant's database alias. The tenant comes only from the verified token
  and the server-side registry (Tenant.db_name, Tenant.routing_state == "active"); nothing client-supplied counts.
- Runtime connections log in as the tenant's own role: not superuser, not BYPASSRLS, CONNECT only to its database.
- At most PER_TENANT (3) leases per tenant and BUDGET leases per process; over either, fail fast with
  TenantBusy -> 503 TENANT_BUSY + Retry-After: 1. Unknown, suspended, unmigrated or misconfigured tenant ->
  503 TENANT_UNAVAILABLE, with no database name, role or path in the response.
- Leases are always returned (also on errors); no session state survives a lease (transaction-local settings only).
- migrate_tenant / `manage.py migrate_tenants` is the fleet procedure; a tenant behind the code's latest orgctx
  migration is refused (version gate).
Every safety row has a control that passes.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import psycopg
import pytest
from django.core.management import call_command
from django.db import DatabaseError, connections, transaction

from tests.conftest import _admin_connect, problem


def as_runtime(tenant: Any) -> Any:
    from core import tenancy

    return tenancy.lease(tenant.pk)


@contextmanager
def held(tenant: Any, count: int) -> Iterator[None]:
    """Hold `count` leases of `tenant` from other threads (one Django connection per thread and alias)."""
    from core import tenancy

    ready, done = threading.Barrier(count + 1), threading.Event()
    errors: list[Exception] = []

    def hold() -> None:
        try:
            with tenancy.lease(tenant.pk):
                connections["default"].close()  # registry read done; the control-plane pool (max 4) is shared
                ready.wait(5)
                done.wait(10)
        except Exception as exc:  # noqa: BLE001  recorded here, re-raised by the caller as an assertion
            errors.append(exc)
            ready.abort()
        finally:
            connections.close_all()

    threads = [threading.Thread(target=hold) for _ in range(count)]
    for t in threads:
        t.start()
    try:
        try:
            ready.wait(5)
        except threading.BrokenBarrierError:
            done.set()
            for t in threads:
                t.join(10)
            raise AssertionError(f"a holder thread failed: {errors!r}") from None
        yield
    finally:
        done.set()
        for t in threads:
            t.join(10)
    assert not errors, errors


# ---------------------------------------------------------------- 1: budget arithmetic (CX5)
@pytest.mark.parametrize(
    ("max_connections", "workers", "expected"),
    [(50, 1, 32), (50, 2, 16), (35, 1, 17), (429, 4, 8), (429, 1, 32)],
)
def test_connection_budget_formula(max_connections, workers, expected):
    from core.tenancy import connection_budget

    assert connection_budget(max_connections, workers) == expected


@pytest.mark.parametrize(("max_connections", "workers"), [(18, 1), (50, 0), (50, 33), (-1, 1)])
def test_connection_budget_refuses_impossible_settings(max_connections, workers):
    from core.tenancy import connection_budget

    with pytest.raises(ValueError):
        connection_budget(max_connections, workers)


# ---------------------------------------------------------------- 2 to 5: isolation
def test_each_tenants_rows_live_only_in_its_own_database(org):
    from core.orgctx.models import Company

    assert Company.objects.using(org.db).filter(pk=org.a1.pk).exists()  # control
    assert not Company.objects.using(org.db_b).filter(pk__in=[org.a1.pk, org.a2.pk]).exists()
    assert not Company.objects.using(org.db).filter(pk=org.tb_company.pk).exists()
    with connections["default"].cursor() as c:  # the control plane holds no organization rows at all
        c.execute("SELECT to_regclass('orgctx_company')")
        assert c.fetchone()[0] is None


def test_forged_tenant_fields_are_ignored(org):
    t = org.token(org.multi)
    forged = f"/api/v1/context/options?tenant={org.tb.pk}&database={org.env.tenant_dbs['site-b']['db']}"
    r = org.env.client.get(forged, headers={"Authorization": f"Bearer {t}", "X-Tenant-ID": str(org.tb.pk)})
    assert r.status_code == 200
    ids = {o["id"] for o in r.json()["options"]}
    assert ids == {str(org.a1.pk), str(org.a2.pk)}  # tenant A's companies, from the token
    assert str(org.tb_company.pk) not in r.content.decode()


def test_runtime_connection_is_the_tenants_own_unprivileged_role(org):
    with as_runtime(org.ta) as alias, connections[alias].cursor() as c:
        c.execute(
            "SELECT current_user, current_database(), rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user"
        )
        user, db, superuser, bypass = c.fetchone()
    assert (user, db) == (org.env.tenant_dbs["site-a"]["role"], org.env.tenant_dbs["site-a"]["db"])
    assert superuser is False and bypass is False


def test_a_tenant_role_cannot_connect_to_another_tenants_database(org):
    from django.conf import settings

    a, b = org.env.tenant_dbs["site-a"], org.env.tenant_dbs["site-b"]
    d = settings.DATABASES["default"]

    def connect(dbname: str) -> Any:
        return psycopg.connect(dbname=dbname, user=a["role"], password=a["password"], host=d["HOST"], port=d["PORT"])

    with connect(a["db"]) as own:  # control: its own database works
        assert own.execute("SELECT 1").fetchone() == (1,)
    with pytest.raises(psycopg.OperationalError, match="permission denied for database"):
        connect(b["db"])  # SQLSTATE 42501 at connect time arrives as OperationalError


def test_runtime_role_cannot_read_rows_outside_the_tenant_scope(org):
    """Row-level security still applies inside the tenant database: no scope, no rows (fail closed)."""
    with as_runtime(org.ta) as alias:
        with connections[alias].cursor() as c:
            c.execute("SELECT count(*) FROM orgctx_company")
            assert c.fetchone()[0] == 0
        with transaction.atomic(using=alias), connections[alias].cursor() as c:
            c.execute("SELECT set_config('app.tenant_id', %s, true)", [str(org.ta.pk)])
            c.execute("SELECT count(*) FROM orgctx_company")
            assert c.fetchone()[0] == 2  # control: with the scope it sees tenant A's two companies


# ---------------------------------------------------------------- 6 to 9: budget enforcement
def test_fourth_concurrent_lease_of_one_tenant_fails_fast_while_another_tenant_proceeds(org):
    from core.tenancy import TenantBusy

    with held(org.ta, 3):
        started = time.monotonic()
        with pytest.raises(TenantBusy), as_runtime(org.ta):
            pass
        assert time.monotonic() - started < 0.5  # never waits for a slot
        with as_runtime(org.tb) as alias, connections[alias].cursor() as c:  # light tenant unaffected
            c.execute("SELECT 1")
    with as_runtime(org.ta):  # control: slots come back
        pass


def test_process_budget_caps_all_tenants_together(org, settings):
    from core.tenancy import TenantBusy

    settings.TENANT_ROUTING = {**settings.TENANT_ROUTING, "BUDGET": 4}
    with held(org.ta, 3), held(org.tb, 1), pytest.raises(TenantBusy), as_runtime(org.tb):
        pass


def test_over_budget_request_is_503_tenant_busy_with_retry_after(org):
    t = org.token(org.clerk)
    with held(org.ta, 3):
        r = org.call(t, "get", "/api/v1/context/options")
        body = problem(r, 503, "TENANT_BUSY")
        assert r.headers["Retry-After"] == "1"
        assert body["retryable"] is True
    assert org.call(t, "get", "/api/v1/context/options").status_code == 200  # control


def test_leases_are_returned_after_errors_and_many_requests(org):
    from core import tenancy

    with pytest.raises(RuntimeError), as_runtime(org.ta):
        raise RuntimeError("boom inside a lease")
    t = org.token(org.clerk)
    for _ in range(20):
        assert org.call(t, "get", "/api/v1/context/options").status_code == 200
    assert tenancy.in_use() == 0


def test_no_session_state_survives_a_lease(org):
    t = org.token(org.clerk)
    assert org.call(t, "get", "/api/v1/context/options").status_code == 200  # sets app.tenant_id transaction-local
    with as_runtime(org.ta) as alias, connections[alias].cursor() as c:
        c.execute("SELECT coalesce(current_setting('app.tenant_id', true), '')")
        assert c.fetchone()[0] == ""


# ---------------------------------------------------------------- 10 to 13: unavailable tenants
def _assert_no_leak(r: Any, org: Any) -> None:
    text = r.content.decode()
    for secret in (*org.env.tenant_dbs["site-a"].values(), "secrets", ".json"):
        assert secret not in text


def test_suspended_tenant_is_unavailable(org):
    from core.identity.models import Tenant

    t = org.token(org.clerk)
    Tenant.objects.filter(pk=org.ta.pk).update(routing_state="suspended")
    r = org.call(t, "get", "/api/v1/context/options")
    problem(r, 503, "TENANT_UNAVAILABLE")
    _assert_no_leak(r, org)


def test_tenant_without_a_database_yet_keeps_me_but_not_context(org):
    """A tenant still being provisioned has no organization data, so its epoch share is 0; context stays closed."""
    from core.identity.models import IdentityUser, Tenant

    t = org.token(org.clerk)
    Tenant.objects.filter(pk=org.ta.pk).update(routing_state="provisioning", db_name=None)
    me = org.call(t, "get", "/api/v1/me")
    assert me.status_code == 200
    assert me.json()["permission_epoch"] == IdentityUser.objects.get(pk=org.clerk.pk).permission_epoch
    problem(org.call(t, "get", "/api/v1/context/options"), 503, "TENANT_UNAVAILABLE")
    Tenant.objects.filter(pk=org.ta.pk).update(routing_state="suspended")  # db_name still empty
    problem(org.call(t, "get", "/api/v1/me"), 503, "TENANT_UNAVAILABLE")  # suspended is never silently zero


@pytest.mark.parametrize("db_name", ["", "x; DROP DATABASE y", "UPPER", "a" * 64, "postgres", "template1"])
def test_hostile_or_reserved_registry_database_names_are_refused(org, db_name):
    from core.identity.models import Tenant
    from core.tenancy import TenantUnavailable

    Tenant.objects.filter(pk=org.ta.pk).update(db_name=db_name)
    with pytest.raises(TenantUnavailable), as_runtime(org.ta):
        pass


def test_missing_credentials_are_unavailable_without_leaking_the_path(org, settings, tmp_path):
    from core import tenancy

    settings.TENANT_ROUTING = {**settings.TENANT_ROUTING, "SECRETS_DIR": str(tmp_path)}
    tenancy.reset_for_tests()  # credentials are read once per process (rotation means a restart): start a fresh one
    r = org.call(org.token(org.clerk), "get", "/api/v1/context/options")
    problem(r, 503, "TENANT_UNAVAILABLE")
    _assert_no_leak(r, org)
    assert str(tmp_path) not in r.content.decode()


def test_tenant_behind_the_latest_migration_is_refused_until_the_fleet_runs(org):
    from core import tenancy

    db = org.env.tenant_dbs["site-b"]["db"]
    with _admin_connect(db) as admin:
        row = admin.execute(
            "SELECT name FROM django_migrations WHERE app = 'orgctx' ORDER BY name DESC LIMIT 1"
        ).fetchone()
        assert row is not None
        latest = row[0]
        admin.execute("DELETE FROM django_migrations WHERE app = 'orgctx' AND name = %s", [latest])
    tenancy.reset_for_tests()
    with pytest.raises(tenancy.TenantUnavailable), as_runtime(org.tb):
        pass
    with _admin_connect(db) as admin:  # restore the record (the schema itself never changed)
        admin.execute("INSERT INTO django_migrations (app, name, applied) VALUES ('orgctx', %s, now())", [latest])
    tenancy.reset_for_tests()
    with as_runtime(org.tb):  # control
        pass


def test_fleet_command_migrates_every_active_tenant_idempotently(org, capsys):
    call_command("migrate_tenants")
    call_command("migrate_tenants")  # the same run twice is safe
    out = capsys.readouterr().out
    assert out.count("ok") >= 4
    for info in org.env.tenant_dbs.values():  # names the tenant by site, never the credentials
        assert info["password"] not in out


# ---------------------------------------------------------------- 14: epochs across databases (DECISIONS #73)
def test_revocation_inside_a_tenant_database_moves_the_reported_epoch(org):
    from core.orgctx.models import ContextGrant

    t = org.token(org.clerk)
    before = org.call(t, "get", "/api/v1/me").json()["permission_epoch"]
    ContextGrant.objects.using(org.db).filter(user=org.clerk).delete()
    me = org.call(t, "get", "/api/v1/me")
    assert me.json()["permission_epoch"] > before
    assert me.headers["X-Permission-Epoch"] == str(me.json()["permission_epoch"])
    other = org.token(org.other, org.tb)
    assert org.call(other, "get", "/api/v1/me").status_code == 200  # tenant B unaffected and still served


def test_structure_change_in_one_tenant_database_moves_only_its_members(org):
    from core.orgctx.models import Company

    clerk_t, other_t = org.token(org.clerk), org.token(org.other, org.tb)
    clerk_before = org.call(clerk_t, "get", "/api/v1/me").json()["permission_epoch"]
    other_before = org.call(other_t, "get", "/api/v1/me").json()["permission_epoch"]
    Company.objects.using(org.db).filter(pk=org.a2.pk).update(is_active=False)
    assert org.call(clerk_t, "get", "/api/v1/me").json()["permission_epoch"] > clerk_before
    assert org.call(other_t, "get", "/api/v1/me").json()["permission_epoch"] == other_before


def test_parallel_requests_succeed_or_are_busy_and_return_every_lease(org):
    """Twelve concurrent requests for one tenant: each is 200 or 503 TENANT_BUSY, none hangs, none leaks a lease."""
    from django.test.client import Client

    from core import tenancy

    t = org.token(org.clerk)
    results: list[int] = []

    def call() -> None:
        try:
            r = Client().get("/api/v1/context/options", headers={"Authorization": f"Bearer {t}"})
            results.append(r.status_code)
        finally:
            connections.close_all()

    threads = [threading.Thread(target=call) for _ in range(12)]
    for th in threads:
        th.start()
    for th in threads:
        th.join(20)
    assert len(results) == 12 and set(results) <= {200, 503} and 200 in results
    assert tenancy.in_use() == 0


def test_nested_scopes_share_one_lease_and_keep_the_outer_transaction(org):
    """The seed and service nest tenant scopes: the inner one reuses the slot and never closes the outer work."""
    from core import tenancy
    from core.orgctx import repository

    with repository.tenant_scope(org.ta.pk) as alias:
        with repository.tenant_scope(org.ta.pk) as inner:
            assert inner == alias
            assert tenancy.in_use() == 1
        with connections[alias].cursor() as c:  # outer transaction and tenant setting are still alive
            c.execute("SELECT count(*) FROM orgctx_company")
            assert c.fetchone()[0] == 2
    assert tenancy.in_use() == 0


def test_runtime_role_can_read_but_never_lower_an_epoch(org):
    """A tenant role that could rewrite orgctx_userepoch could hide a revocation from every client."""
    from core.orgctx.models import ContextGrant

    ContextGrant.objects.using(org.db).filter(user=org.clerk).delete()  # creates the clerk's epoch row
    with as_runtime(org.ta) as alias:
        with connections[alias].cursor() as c:  # control: reading is allowed
            c.execute("SELECT count(*) FROM orgctx_userepoch")
            assert c.fetchone()[0] >= 1
        for statement in ("UPDATE orgctx_userepoch SET epoch = 0", "DELETE FROM orgctx_userepoch"):
            with pytest.raises(DatabaseError, match="permission denied"), transaction.atomic(using=alias):
                connections[alias].cursor().execute(statement)


def test_fleet_command_fails_loudly_and_names_only_the_site(org, capsys):
    from django.core.management.base import CommandError

    from core.identity.models import Tenant

    Tenant.objects.filter(pk=org.tb.pk).update(db_name="no_such_tenant_db")
    with pytest.raises(CommandError, match="1 tenant database"):
        call_command("migrate_tenants")
    captured = capsys.readouterr()
    assert "site-a: ok" in captured.out and "site-b: failed" in captured.err
    assert "no_such_tenant_db" not in captured.out + captured.err


@pytest.mark.parametrize("db_name", ["postgres", "template0", "template1", "Bad-Name", ""])
def test_owner_alias_refuses_reserved_and_malformed_databases(db_name):
    """The owner (migration) alias has no credentials file or version gate behind it: the name check is the guard."""
    from core.tenancy import TenantUnavailable, admin_alias

    with pytest.raises(TenantUnavailable):
        admin_alias(db_name)
