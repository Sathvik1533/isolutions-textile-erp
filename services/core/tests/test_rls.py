"""T06.3 and T06.4: PostgreSQL row-level security as the SECOND tenant wall, inside each tenant database (T06.2).

The first wall is the database itself: each tenant has its own database and role (tests/test_tenant_routing.py).
Row-level security still guards every table, so a corrupt row carrying another tenant's id stays invisible and
unwritable. Everything here runs as tenant A's REAL runtime role (neither superuser nor BYPASSRLS); superusers
ignore RLS by design, so tests that stay on the owner connection would prove nothing. Since T06.2 every routed
request in the suite already runs as that role, which replaced the older "works under the restricted role" tests.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from django.core.management import call_command
from django.db import DatabaseError, connections, transaction
from psycopg import sql

TABLES = (
    "orgctx_company",
    "orgctx_branch",
    "orgctx_outlet",
    "orgctx_financialyear",
    "orgctx_contextgrant",
    "orgctx_contextselection",
    "reports_reportdefinition",
    "reports_piece",
    "reports_snapshot",
    "reports_preference",
    "reports_favourite",
    "reports_recent",
)


def scalar(alias: str, query: str, params: list[Any] | None = None) -> Any:
    with connections[alias].cursor() as cursor:
        cursor.execute(query, params or [])
        row = cursor.fetchone()
    return row[0] if row else None


def count(alias: str, table: str) -> int:
    with connections[alias].cursor() as cursor:
        cursor.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table)))
        row = cursor.fetchone()
    return int(row[0]) if row else 0


@pytest.fixture
def rls(org: Any) -> Any:
    """Tenant A's database with two corrupt rows that claim tenant B, plus helpers to act as the runtime role."""
    from core.orgctx.models import Branch, Company

    alias, role = org.db, org.env.tenant_dbs["site-a"]["role"]
    stray_company = Company.objects.using(alias).create(tenant=org.tb, code="XB", name="Stray Co", fy_start_month=4)
    stray_branch = Branch.objects.using(alias).create(tenant=org.tb, company=org.a1, code="XB", name="Stray branch")

    @contextmanager
    def as_role() -> Iterator[None]:
        with connections[alias].cursor() as c:
            c.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(role)).as_string(c.connection))
        try:
            yield
        finally:
            with connections[alias].cursor() as c:
                c.execute("RESET ROLE")

    @contextmanager
    def scoped(tenant_id: Any) -> Iterator[None]:
        """What the repository does: a transaction with the tenant setting local to it."""
        with transaction.atomic(using=alias), connections[alias].cursor() as cursor:
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant_id)])
            yield

    yield type(
        "Rls",
        (),
        {"alias": alias, "role": role, "as_role": staticmethod(as_role), "scoped": staticmethod(scoped)},
    )()
    with connections[alias].cursor() as c:
        c.execute("RESET ROLE")
    assert stray_company.pk and stray_branch.pk


# ---------------------------------------------------------------- the role and the policies themselves
def test_runtime_role_is_really_unprivileged(rls):
    assert scalar(rls.alias, "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = %s", [rls.role]) is False
    with rls.as_role():
        assert scalar(rls.alias, "SELECT current_user") == rls.role


def test_every_table_has_enabled_and_forced_row_level_security(rls):
    for table in TABLES:
        flags = scalar(
            rls.alias, "SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE relname = %s", [table]
        )
        assert flags is True, table
        policies = scalar(
            rls.alias,
            "SELECT count(*) FROM pg_policies WHERE tablename = %s AND policyname = 'tenant_isolation'",
            [table],
        )
        assert policies == 1, table


# ---------------------------------------------------------------- 1: a session sees only its tenant's rows
def test_corrupt_rows_of_another_tenant_are_invisible(org, rls):
    from core.orgctx.models import Branch, Company

    assert count(rls.alias, "orgctx_company") == 3  # as owner: A1, A2 and the stray row
    with rls.as_role(), rls.scoped(org.ta.pk):
        assert {str(c.tenant_id) for c in Company.objects.using(rls.alias)} == {str(org.ta.pk)}
        # No tenant filter in this query: only the policy keeps the stray branch out.
        assert {b.pk for b in Branch.objects.using(rls.alias).filter(company=org.a1)} == {org.b1.pk, org.b2.pk}
    with rls.as_role(), rls.scoped(org.tb.pk):
        assert count(rls.alias, "orgctx_company") == 1  # only the stray row matches tenant B's id


def test_no_tenant_setting_means_no_rows_in_any_table(org, rls):
    with rls.as_role():
        for table in TABLES:
            assert count(rls.alias, table) == 0, table  # fail closed
        with transaction.atomic(using=rls.alias), connections[rls.alias].cursor() as cursor:
            cursor.execute("SELECT set_config('app.tenant_id', '', true)")
            for table in TABLES:
                assert count(rls.alias, table) == 0, table  # an empty setting also matches nothing


def test_setting_does_not_outlive_its_transaction(org, rls):
    with rls.as_role():
        with rls.scoped(org.ta.pk):
            assert count(rls.alias, "orgctx_company") == 2
        assert count(rls.alias, "orgctx_company") == 0  # the next transaction on the same connection starts empty


# ---------------------------------------------------------------- 2: writes cannot cross tenants
def test_writing_another_tenants_row_is_refused_by_the_database(org, rls):
    from core.orgctx.models import Company

    with rls.as_role(), rls.scoped(org.ta.pk):
        with pytest.raises(DatabaseError), transaction.atomic(using=rls.alias):
            Company.objects.using(rls.alias).create(tenant=org.tb, code="HACK", name="Cross-tenant", fy_start_month=4)
        Company.objects.using(rls.alias).create(tenant=org.ta, code="OK1", name="Own tenant", fy_start_month=4)


def test_update_and_delete_cannot_touch_another_tenants_rows(org, rls):
    from core.orgctx.models import Branch, Company

    with rls.as_role(), rls.scoped(org.ta.pk):
        assert Company.objects.using(rls.alias).filter(code="XB").update(name="hijacked") == 0
        deleted, _ = Branch.objects.using(rls.alias).filter(code="XB").delete()
        assert deleted == 0
        assert Company.objects.using(rls.alias).filter(pk=org.a1.pk).update(name="renamed") == 1  # control
    assert Company.objects.using(rls.alias).get(code="XB").name == "Stray Co"
    assert Branch.objects.using(rls.alias).filter(code="XB").exists()


# ---------------------------------------------------------------- migration and negative control
def test_migration_is_reversible(org, rls):
    from core import tenancy

    call_command("migrate", "orgctx", "0001", database=rls.alias, verbosity=0)
    assert scalar(rls.alias, "SELECT relrowsecurity FROM pg_class WHERE relname = 'orgctx_company'") is False
    tenancy.migrate_tenant(org.env.tenant_dbs["site-a"]["db"])
    assert (
        scalar(
            rls.alias, "SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE relname = 'orgctx_company'"
        )
        is True
    )


def test_negative_control_without_the_policy_the_leak_is_real(org, rls):
    """Turning RLS off lets the runtime role read the stray row: proves the isolation tests above can fail."""
    from core.orgctx.models import Company

    run: Callable[[str], None] = lambda q: connections[rls.alias].cursor().execute(q)  # noqa: E731
    run("ALTER TABLE orgctx_company NO FORCE ROW LEVEL SECURITY")
    run("ALTER TABLE orgctx_company DISABLE ROW LEVEL SECURITY")
    try:
        with rls.as_role(), rls.scoped(org.ta.pk):
            assert {str(x.tenant_id) for x in Company.objects.using(rls.alias)} == {str(org.ta.pk), str(org.tb.pk)}
    finally:
        run("ALTER TABLE orgctx_company ENABLE ROW LEVEL SECURITY")
        run("ALTER TABLE orgctx_company FORCE ROW LEVEL SECURITY")
    with rls.as_role(), rls.scoped(org.ta.pk):
        assert {str(x.tenant_id) for x in Company.objects.using(rls.alias)} == {str(org.ta.pk)}
