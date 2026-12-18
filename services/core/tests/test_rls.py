"""T06.3 and T06.4: PostgreSQL row-level security as the tenant boundary, with cross-tenant leak tests.

Everything here runs as a REAL role that is neither superuser nor BYPASSRLS (superusers ignore RLS by design, so tests
that stay on the test database user would prove nothing). Data is created as the owner, then the session switches role.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from django.core.management import call_command
from django.db import DatabaseError, connection, transaction
from psycopg import sql

TABLES = (
    "orgctx_company",
    "orgctx_branch",
    "orgctx_outlet",
    "orgctx_financialyear",
    "orgctx_contextgrant",
    "orgctx_contextselection",
)
ROLE = "erp_rls_probe"


def scalar(sql: str, params: list[Any] | None = None) -> Any:
    with connection.cursor() as cursor:
        cursor.execute(sql, params or [])
        row = cursor.fetchone()
    return row[0] if row else None


@pytest.fixture
def probe(transactional_db: Any) -> Iterator[Callable[[], Any]]:
    with connection.cursor() as c:
        c.execute(
            f"DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{ROLE}') THEN "
            f"CREATE ROLE {ROLE} NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$"
        )
        c.execute(f"GRANT USAGE ON SCHEMA public TO {ROLE}")
        for table in TABLES:
            c.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO {ROLE}")
        c.execute(
            f"GRANT SELECT ON identity_tenant, identity_identityuser, identity_membership, identity_grant TO {ROLE}"
        )
        c.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {ROLE}")

    @contextmanager
    def as_probe() -> Iterator[None]:
        with connection.cursor() as c:
            c.execute(f"SET ROLE {ROLE}")
        try:
            yield
        finally:
            with connection.cursor() as c:
                c.execute("RESET ROLE")

    yield as_probe
    with connection.cursor() as c:
        c.execute("RESET ROLE")


@contextmanager
def scoped(tenant_id: Any) -> Iterator[None]:
    """What the repository does: a transaction with the tenant setting local to it."""
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant_id)])
        yield


def count(table: str) -> int:
    with connection.cursor() as cursor:
        cursor.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table)))
        row = cursor.fetchone()
    return int(row[0]) if row else 0


# ---------------------------------------------------------------- the role and the policies themselves
def test_probe_role_is_really_unprivileged(probe):
    assert scalar("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = %s", [ROLE]) is False
    with probe():
        assert scalar("SELECT current_user") == ROLE


def test_every_table_has_enabled_and_forced_row_level_security(transactional_db):
    for table in TABLES:
        flags = scalar("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE relname = %s", [table])
        assert flags is True, table
        assert (
            scalar("SELECT count(*) FROM pg_policies WHERE tablename = %s AND policyname = 'tenant_isolation'", [table])
            == 1
        )


# ---------------------------------------------------------------- 1: a session sees only its tenant's rows
def test_each_tenant_sees_only_its_own_rows_in_every_table(org, probe):
    from core.orgctx.models import Branch, Company

    totals = {t: count(t) for t in TABLES}  # as owner: everything
    with probe():
        for tenant in (org.ta, org.tb):
            with scoped(tenant.pk):
                assert {str(c.tenant_id) for c in Company.objects.all()} == {str(tenant.pk)}
                assert {str(b.tenant_id) for b in Branch.objects.all()} == {str(tenant.pk)}
        with scoped(org.ta.pk):
            assert count("orgctx_company") == 2 < totals["orgctx_company"]
        with scoped(org.tb.pk):
            assert count("orgctx_company") == 1


def test_no_tenant_setting_means_no_rows_in_any_table(org, probe):
    with probe():
        for table in TABLES:
            assert count(table) == 0, table  # fail closed
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.tenant_id', '', true)")
            for table in TABLES:
                assert count(table) == 0, table  # an empty setting also matches nothing


def test_setting_does_not_outlive_its_transaction(org, probe):
    with probe():
        with scoped(org.ta.pk):
            assert count("orgctx_company") == 2
        assert count("orgctx_company") == 0  # the next transaction on the same connection starts empty


# ---------------------------------------------------------------- 2: writes cannot cross tenants
def test_writing_another_tenants_row_is_refused_by_the_database(org, probe):
    from core.orgctx.models import Company

    with probe(), scoped(org.ta.pk):
        with pytest.raises(DatabaseError), transaction.atomic():
            Company.objects.create(tenant=org.tb, code="HACK", name="Cross-tenant insert", fy_start_month=4)
        Company.objects.create(tenant=org.ta, code="OK1", name="Own-tenant insert", fy_start_month=4)  # control


def test_update_and_delete_cannot_touch_another_tenants_rows(org, probe):
    from core.orgctx.models import Branch, Company

    with probe(), scoped(org.ta.pk):
        assert Company.objects.filter(pk=org.tb_company.pk).update(name="hijacked") == 0
        deleted, _ = Branch.objects.filter(pk=org.tb_branch.pk).delete()
        assert deleted == 0
        assert Company.objects.filter(pk=org.a1.pk).update(name="renamed") == 1  # control: its own row
    assert Company.objects.get(pk=org.tb_company.pk).name == "Other Org Co"
    assert Branch.objects.filter(pk=org.tb_branch.pk).exists()


# ---------------------------------------------------------------- 3: corrupt rows stay invisible at database level
def test_corrupt_rows_are_invisible_even_to_a_query_with_no_tenant_filter(org, probe):
    from core.orgctx.models import Branch

    stray = Branch.objects.create(tenant=org.tb, company=org.a1, code="XB", name="Stray branch of tenant B")
    with probe(), scoped(org.ta.pk):
        # No tenant filter at all in this query: only the policy keeps tenant B's row out.
        assert stray.pk not in {b.pk for b in Branch.objects.filter(company=org.a1)}
        assert {b.pk for b in Branch.objects.filter(company=org.a1)} == {org.b1.pk, org.b2.pk}


# ---------------------------------------------------------------- 4: the whole feature works under the restricted role
def test_context_service_gives_the_same_answers_under_row_level_security(org, probe):
    from core.orgctx import service

    sid = __import__("uuid").uuid4()
    owner_view = service.options(org.clerk, org.ta.pk, company=org.a1.pk)
    with probe():
        assert service.options(org.clerk, org.ta.pk, company=org.a1.pk) == owner_view
        sel = service.select_context(org.clerk, org.ta.pk, sid, org.a1.pk, org.b1.pk, org.o1.pk, org.y1[0].pk)
        assert service.current_context(org.clerk, org.ta.pk, sid).pk == sel.pk  # type: ignore[union-attr]
        # A tenant B session id never reads tenant A's stored selection, even with the same user and session id.
        assert service.current_context(org.clerk, org.tb.pk, sid) is None
        service.clear_context(org.clerk, org.ta.pk, sid)
        assert service.current_context(org.clerk, org.ta.pk, sid) is None


def test_http_flow_works_under_the_restricted_role(org, probe):
    t = org.token(org.clerk)
    with probe():
        assert org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])).status_code == 200
        assert org.call(t, "get", "/api/v1/test-context/").status_code == 200
        assert org.call(t, "get", "/api/v1/context/options").status_code == 200


def test_seed_runs_per_tenant_under_the_restricted_role(transactional_db, probe):
    from core.orgctx.models import Company

    call_command("seed_t04_synthetic", verbosity=0)  # identity rows, created as owner
    with probe():
        call_command("seed_t05_synthetic", verbosity=0)
    assert Company.objects.count() == 4


# ---------------------------------------------------------------- migration and negative control
def test_migration_is_reversible(transactional_db):
    call_command("migrate", "orgctx", "0001", verbosity=0)
    assert scalar("SELECT relrowsecurity FROM pg_class WHERE relname = 'orgctx_company'") is False
    call_command("migrate", "orgctx", verbosity=0)
    assert (
        scalar("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE relname = 'orgctx_company'") is True
    )


def test_negative_control_without_the_policy_the_leak_is_real(org, probe):
    """Turning RLS off lets the probe role read both tenants: proves the isolation tests above can fail."""
    from core.orgctx.models import Company

    with connection.cursor() as c:
        c.execute("ALTER TABLE orgctx_company NO FORCE ROW LEVEL SECURITY")
        c.execute("ALTER TABLE orgctx_company DISABLE ROW LEVEL SECURITY")
    try:
        with probe(), scoped(org.ta.pk):
            assert {str(x.tenant_id) for x in Company.objects.all()} == {str(org.ta.pk), str(org.tb.pk)}
    finally:
        with connection.cursor() as c:
            c.execute("ALTER TABLE orgctx_company ENABLE ROW LEVEL SECURITY")
            c.execute("ALTER TABLE orgctx_company FORCE ROW LEVEL SECURITY")
    with probe(), scoped(org.ta.pk):
        assert {str(x.tenant_id) for x in Company.objects.all()} == {str(org.ta.pk)}
