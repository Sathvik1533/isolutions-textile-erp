"""T06.1 acceptance: permission epochs and grants enforcement. Written BEFORE the implementation.

Contract:
- Any change to a user's grants (report Grant or ContextGrant: insert, update, delete) moves THAT user's
  permission_epoch. The database does it, whatever wrote the change: ORM, bulk update, raw SQL, a low-privilege role.
- Deactivating a company, branch or outlet, or switching a tenant's outlets setting, moves the epoch of every member
  of that tenant, and of no other tenant.
- The very next request after a revocation is refused: GET /api/v1/context and every require_context endpoint return
  403 CONTEXT_REVOKED, a require_permission endpoint returns 403 PERMISSION_DENIED. Nothing is cached.
- GET /api/v1/me (the phone's Home refresh, DG1 row D6) reports the new epoch in its body and X-Permission-Epoch and
  does not consume the revocation, so the client's follow-up GET /api/v1/context still gets CONTEXT_REVOKED.
- The token's pep is a hint only: a token with an old pep keeps working, with the new permissions.
No test here bumps permission_epoch by hand: that manual step in the older tests is what hid D6.
"""

from __future__ import annotations

from typing import Any

import pytest
from django.db import connections, transaction

from tests.conftest import problem


def pep(user: Any) -> int:
    """The epoch the API reports: control-plane epoch plus the tenant database's epoch (DECISIONS #73)."""
    from core.identity.models import IdentityUser, Tenant
    from core.orgctx.service import permission_epoch

    fresh = IdentityUser.objects.get(pk=user.pk)
    return permission_epoch(fresh, Tenant.objects.get(site=fresh.site).pk)


def selected(org: Any, user: Any, company: Any, branch: Any, outlet: Any, year: Any) -> str:
    t = org.token(user)
    assert org.call(t, "put", "/api/v1/context", org.full(company, branch, outlet, year)).status_code == 200
    assert org.call(t, "get", "/api/v1/context").json()["state"] == "selected"  # control: valid before the change
    return str(t)


# ---------------------------------------------------------------- D6: the phone flow
def test_d6_revoked_company_is_seen_on_home_refresh_then_context_is_revoked(org):
    from core.orgctx.models import ContextGrant

    t = selected(org, org.clerk, org.a1, org.b1, org.o1, org.y1[0])
    before = pep(org.clerk)
    ContextGrant.objects.using(org.db).filter(user=org.clerk).delete()

    me = org.call(t, "get", "/api/v1/me")  # Home refresh: identity still fine, but the epoch tells the client
    assert me.status_code == 200
    assert me.json()["permission_epoch"] > before
    assert me.headers["X-Permission-Epoch"] == str(me.json()["permission_epoch"])

    problem(org.call(t, "get", "/api/v1/context"), 403, "CONTEXT_REVOKED")  # /me did not consume the revocation


def test_next_business_request_after_revocation_is_revoked(org):
    from core.orgctx.models import ContextGrant

    t = selected(org, org.clerk, org.a1, org.b1, org.o1, org.y1[0])
    assert org.call(t, "get", "/api/v1/test-context/").status_code == 200  # control
    ContextGrant.objects.using(org.db).filter(user=org.clerk).delete()
    problem(org.call(t, "get", "/api/v1/test-context/"), 403, "CONTEXT_REVOKED")
    problem(org.call(t, "get", "/api/v1/test-context/"), 403, "CONTEXT_REQUIRED")  # stays refused, no cache


def test_narrowing_a_grant_by_bulk_update_revokes_only_the_lost_branch(org):
    from core.orgctx.models import ContextGrant

    lost = selected(org, org.clerk, org.a1, org.b2, org.o3, org.y1[0])
    kept = selected(org, org.clerk, org.a1, org.b1, org.o1, org.y1[0])  # a second device session
    before = pep(org.clerk)
    ContextGrant.objects.using(org.db).filter(user=org.clerk).update(
        branch=org.b1
    )  # queryset.update sends no Django signals
    assert pep(org.clerk) > before
    problem(org.call(lost, "get", "/api/v1/context"), 403, "CONTEXT_REVOKED")
    assert org.call(kept, "get", "/api/v1/context").json()["state"] == "selected"


@pytest.mark.parametrize("level", ["company", "branch", "outlet"])
def test_deactivating_an_organization_level_revokes_and_moves_tenant_epochs(org, level):
    from core.orgctx.models import Branch, Company, Outlet

    t = selected(org, org.clerk, org.a1, org.b1, org.o1, org.y1[0])
    clerk_before, multi_before, other_before = pep(org.clerk), pep(org.multi), pep(org.other)
    targets: dict[str, tuple[Any, Any]] = {
        "company": (Company, org.a1),
        "branch": (Branch, org.b1),
        "outlet": (Outlet, org.o1),
    }
    model, row = targets[level]
    model.objects.using(org.db).filter(pk=row.pk).update(is_active=False)

    assert pep(org.clerk) > clerk_before
    assert pep(org.multi) > multi_before  # every member of the tenant re-checks
    assert pep(org.other) == other_before  # tenant B is untouched
    problem(org.call(t, "get", "/api/v1/context"), 403, "CONTEXT_REVOKED")


def test_renaming_an_organization_level_does_not_move_epochs(org):
    from core.orgctx.models import Company

    before = pep(org.clerk)
    Company.objects.using(org.db).filter(pk=org.a1.pk).update(name="Alpha Textiles Ltd")
    assert pep(org.clerk) == before  # only access-changing columns count, or every edit would storm the clients


def test_switching_outlets_off_revokes_an_outlet_selection(org):
    from core.identity.models import Tenant

    t = selected(org, org.clerk, org.a1, org.b1, org.o1, org.y1[0])
    clerk_before, other_before = pep(org.clerk), pep(org.other)
    Tenant.objects.filter(pk=org.ta.pk).update(outlets_enabled=False)
    assert pep(org.clerk) > clerk_before
    assert pep(org.other) == other_before
    problem(org.call(t, "get", "/api/v1/context"), 403, "CONTEXT_REVOKED")


def test_a_new_grant_moves_the_epoch_so_the_client_refreshes(org):
    from core.orgctx.models import ContextGrant

    t = org.token(org.nobody)
    assert org.call(t, "get", "/api/v1/context/options").json()["state"] == "no_access"
    before = pep(org.nobody)
    ContextGrant.objects.using(org.db).create(tenant=org.ta, user=org.nobody, company=org.a2)
    assert pep(org.nobody) > before
    assert org.call(t, "get", "/api/v1/context/options").json()["state"] == "ok"  # same token, new access


def test_one_users_grant_change_moves_only_that_users_epoch(org):
    from core.orgctx.models import ContextGrant

    multi_before, single_before = pep(org.multi), pep(org.single)
    ContextGrant.objects.using(org.db).filter(user=org.clerk).delete()
    assert (pep(org.multi), pep(org.single)) == (multi_before, single_before)


# ---------------------------------------------------------------- report permissions (Grant)
def test_report_permission_removal_moves_epoch_and_denies_every_next_request(env):
    from core.identity.models import Grant

    t = env.tokens()["access"]  # token pep is the old value from here on
    assert env.api(t, "/api/v1/test-grants/").status_code == 200  # control
    before = pep(env.people["clerk"])
    Grant.objects.filter(user=env.people["clerk"]).delete()

    problem(env.api(t, "/api/v1/test-grants/"), 403, "PERMISSION_DENIED")
    problem(env.api(t, "/api/v1/test-grants/"), 403, "PERMISSION_DENIED")  # nothing cached
    me = env.api(t, "/api/v1/me")
    assert me.status_code == 200  # old pep is a hint only: no forced re-login
    assert me.json()["permission_epoch"] > before


def test_require_permission_counts_only_grants_of_the_token_tenant(env):
    from core.identity.models import Grant
    from core.identity.permissions import require_permission  # production helper, not test code

    assert callable(require_permission)
    viewer = env.people["viewer"]
    Grant.objects.create(user=viewer, tenant=env.tb, permission="reports.view")  # a grant in ANOTHER tenant
    problem(env.api(env.tokens("viewer")["access"], "/api/v1/test-grants/"), 403, "PERMISSION_DENIED")


def test_raw_sql_from_a_low_privilege_role_still_moves_the_epoch(org):
    """The bump must not depend on the writer: a role that may not write the epoch table still triggers it."""
    role = "erp_epoch_probe"
    admin = connections[org.db]  # tenant A's database, as its owner
    with admin.cursor() as c:
        c.execute(
            f"DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{role}') THEN "
            f"CREATE ROLE {role} NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$"
        )
        c.execute(f"GRANT USAGE ON SCHEMA public TO {role}")
        c.execute(f"GRANT SELECT, DELETE ON orgctx_contextgrant TO {role}")
        c.execute(f"REVOKE ALL ON orgctx_userepoch FROM {role}")

    before = pep(org.clerk)
    with transaction.atomic(using=org.db), admin.cursor() as c:
        c.execute("SELECT set_config('app.tenant_id', %s, true)", [str(org.ta.pk)])
        c.execute(f"SET LOCAL ROLE {role}")
        c.execute("DELETE FROM orgctx_contextgrant WHERE user_id = %s", [org.clerk.pk])
        assert c.rowcount == 1  # control: the probe really deleted under row-level security
    assert pep(org.clerk) > before


def test_permission_check_fails_closed_when_the_database_is_down(env, monkeypatch):
    from django.db import OperationalError

    from core.identity.models import Grant

    t = env.tokens()["access"]

    def down(*args: Any, **kwargs: Any) -> Any:
        raise OperationalError("database down")

    monkeypatch.setattr(Grant.objects, "filter", down)
    problem(env.api(t, "/api/v1/test-grants/"), 503, "AUTH_UNAVAILABLE")
