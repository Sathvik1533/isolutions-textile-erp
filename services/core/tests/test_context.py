"""T05 acceptance: organization context (Company, Branch, Outlet, Financial Year). Written BEFORE the implementation.

Source of truth: docs/briefs/T05.md (20-row matrix) and DECISIONS #43, #61 to #65.
Contract defined here:
  GET    /api/v1/context/options?company=&branch=&outlet=   next level to choose, auto-select and skip rules
  PUT    /api/v1/context                                    select all four values (validated against live grants)
  GET    /api/v1/context                                    stored selection, revalidated live on every call
  DELETE /api/v1/context                                    clear
  require_context(request)                                  helper every later business endpoint calls
Errors are problem+json: 400 VALIDATION_ERROR, 404 NOT_FOUND (unknown, unauthorized or mismatched: no existence leak),
403 CONTEXT_NO_ACCESS, 403 CONTEXT_REVOKED, 403 CONTEXT_REQUIRED, 503 AUTH_UNAVAILABLE.
"""

from __future__ import annotations

import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from types import SimpleNamespace
from typing import Any

import pytest
from django.core.management import call_command
from django.db import OperationalError, close_old_connections, connection

from tests.conftest import problem

BAD_IDS = [
    "",
    " ",
    "not-a-uuid",
    str(uuid.uuid4()).upper(),
    str(uuid.uuid4()) + "\n",
    " " + str(uuid.uuid4()),
    "\u0a67\u0a68\u0a69" * 12,  # Gujarati digits, 36 characters
    "a" * 65,
    "0" * 100_000,
]


@pytest.fixture
def org(env: SimpleNamespace) -> SimpleNamespace:
    """Tenant A organization. Company A1 has an April year, company A2 a January year (definition is data)."""
    from core.identity.models import Grant, IdentityUser, Membership
    from core.orgctx import service
    from core.orgctx.models import Branch, Company, ContextGrant, Outlet

    ta = env.ta
    a1 = Company.objects.create(tenant=ta, code="A1", name="Alpha Textiles", fy_start_month=4)
    a2 = Company.objects.create(tenant=ta, code="A2", name="Beta Weaves", fy_start_month=1)
    b1 = Branch.objects.create(tenant=ta, company=a1, code="SUR", name="Surat")
    b2 = Branch.objects.create(tenant=ta, company=a1, code="ERO", name="Erode")
    b3 = Branch.objects.create(tenant=ta, company=a2, code="SAL", name="Salem")
    o1 = Outlet.objects.create(tenant=ta, branch=b1, code="S1", name="Surat Ring Road")
    o2 = Outlet.objects.create(tenant=ta, branch=b1, code="S2", name="Surat Varachha")
    o3 = Outlet.objects.create(tenant=ta, branch=b2, code="E1", name="Erode Main")
    o4 = Outlet.objects.create(tenant=ta, branch=b3, code="L1", name="Salem Main")
    y1 = service.generate_financial_years(a1, 2025, 2026)
    y2 = service.generate_financial_years(a2, 2025, 2026)

    # Tenant B has its own organization; ids must never be reachable from tenant A.
    tb_company = Company.objects.create(tenant=env.tb, code="B1", name="Other Org Co", fy_start_month=4)
    tb_branch = Branch.objects.create(tenant=env.tb, company=tb_company, code="BB", name="Other Branch")
    tb_outlet = Outlet.objects.create(tenant=env.tb, branch=tb_branch, code="BO", name="Other Outlet")
    tb_year = service.generate_financial_years(tb_company, 2025, 2025)

    clerk = env.people["clerk"]  # all branches of company A1
    ContextGrant.objects.create(tenant=ta, user=clerk, company=a1)

    def make_user(ref: str, name: str, tenant: Any = ta) -> IdentityUser:
        user: IdentityUser = IdentityUser.objects.create(site=tenant.site, erp_user_ref=ref, display_name=name)
        Membership.objects.create(user=user, tenant=tenant)
        Grant.objects.create(user=user, tenant=tenant, permission="reports.view")
        return user

    single = make_user("U20", "single")  # exactly one company, branch and outlet
    ContextGrant.objects.create(tenant=ta, user=single, company=a1, branch=b2)
    multi = make_user("U21", "multi")  # two companies
    ContextGrant.objects.create(tenant=ta, user=multi, company=a1)
    ContextGrant.objects.create(tenant=ta, user=multi, company=a2)
    nobody = make_user("U22", "nobody")  # member of the organization, no scope grants
    branch_only = make_user("U23", "branch_only")  # only Surat outlet S1
    ContextGrant.objects.create(tenant=ta, user=branch_only, company=a1, branch=b1, outlet=o1)

    def token(user: IdentityUser, tenant: Any = ta) -> str:
        user.refresh_from_db()
        return str(
            env.auth.create_session(str(user.pk), str(tenant.pk), cep=user.credential_epoch, pep=user.permission_epoch)[
                "access"
            ]
        )

    def call(access: str, method: str, path: str, body: Any = None) -> Any:
        kwargs: dict[str, Any] = {"headers": {"Authorization": f"Bearer {access}"}}
        if body is not None:
            kwargs.update(data=json.dumps(body), content_type="application/json")
        return getattr(env.client, method)(path, **kwargs)

    def full(c: Any, b: Any, o: Any, y: Any) -> dict[str, str | None]:
        return {
            "company": str(c.pk),
            "branch": str(b.pk),
            "outlet": str(o.pk) if o else None,
            "financial_year": str(y.pk),
        }

    return SimpleNamespace(
        env=env,
        ta=ta,
        tb=env.tb,
        a1=a1,
        a2=a2,
        b1=b1,
        b2=b2,
        b3=b3,
        o1=o1,
        o2=o2,
        o3=o3,
        o4=o4,
        y1=y1,
        y2=y2,
        tb_company=tb_company,
        tb_branch=tb_branch,
        tb_outlet=tb_outlet,
        tb_year=tb_year,
        clerk=clerk,
        single=single,
        multi=multi,
        nobody=nobody,
        branch_only=branch_only,
        other=env.people["other"],
        make_user=make_user,
        token=token,
        call=call,
        full=full,
    )


def ids(options: list[dict[str, Any]]) -> set[str]:
    return {o["id"] for o in options}


# ---------------------------------------------------------------- 1 to 3: cascade is dependent
def test_branch_options_belong_to_the_selected_company_only(org):
    t = org.token(org.multi)
    r = org.call(t, "get", f"/api/v1/context/options?company={org.a1.pk}")
    assert r.status_code == 200
    body = r.json()
    assert body["level"] == "branch"
    assert ids(body["options"]) == {str(org.b1.pk), str(org.b2.pk)}  # control: own branches
    r2 = org.call(t, "get", f"/api/v1/context/options?company={org.a2.pk}").json()
    assert r2["selected"]["branch"] == str(org.b3.pk) and "branch" in r2["auto_selected"]  # company A2 has one branch
    assert str(org.b1.pk) not in str(r2) and str(org.b2.pk) not in str(r2)  # never another company's branches


def test_branch_of_another_company_is_not_found(org):
    t = org.token(org.multi)
    problem(org.call(t, "get", f"/api/v1/context/options?company={org.a1.pk}&branch={org.b3.pk}"), 404, "NOT_FOUND")
    problem(org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b3, org.o4, org.y1[0])), 404, "NOT_FOUND")
    assert (
        org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])).status_code == 200
    )  # control


def test_outlet_of_another_branch_is_not_found(org):
    t = org.token(org.clerk)
    problem(org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o3, org.y1[0])), 404, "NOT_FOUND")
    assert org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b2, org.o3, org.y1[0])).status_code == 200


def test_financial_year_of_another_company_is_not_found(org):
    t = org.token(org.multi)
    problem(org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y2[0])), 404, "NOT_FOUND")
    assert org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])).status_code == 200


# ---------------------------------------------------------------- 4 and 5: auto-select
def test_single_authorized_option_is_auto_selected_at_every_level(org):
    body = org.call(org.token(org.single), "get", "/api/v1/context/options").json()
    assert body["state"] == "ok"
    assert body["level"] == "financial_year"  # two years exist, so the user still chooses the year
    assert set(body["auto_selected"]) == {"company", "branch", "outlet"}
    assert body["selected"]["company"] == str(org.a1.pk)
    assert body["selected"]["branch"] == str(org.b2.pk)
    assert body["selected"]["outlet"] == str(org.o3.pk)
    assert len(body["options"]) == 2


def test_several_options_are_not_auto_selected(org):
    body = org.call(org.token(org.multi), "get", "/api/v1/context/options").json()
    assert body["level"] == "company"
    assert body["auto_selected"] == []
    assert ids(body["options"]) == {str(org.a1.pk), str(org.a2.pk)}
    assert body["selected"]["company"] is None


# ---------------------------------------------------------------- 6: no access
def test_no_company_access_state_and_denial(org):
    t = org.token(org.nobody)
    body = org.call(t, "get", "/api/v1/context/options").json()
    assert body["state"] == "no_access" and body["options"] == []
    problem(
        org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])), 403, "CONTEXT_NO_ACCESS"
    )
    problem(org.call(t, "get", "/api/v1/test-context/"), 403, "CONTEXT_REQUIRED")


def test_a_single_company_in_the_organization_is_never_given_to_an_unauthorized_user(org):
    """Skip and auto-select never bypass permissions (matrix row 17)."""
    from core.orgctx.models import Company

    Company.objects.filter(pk=org.a2.pk).update(is_active=False)  # organization now has exactly one active company
    assert org.call(org.token(org.nobody), "get", "/api/v1/context/options").json()["state"] == "no_access"
    assert org.call(org.token(org.clerk), "get", "/api/v1/context/options").json()["selected"]["company"] == str(
        org.a1.pk
    )


# ---------------------------------------------------------------- 7: all four values validated on every request
def test_every_request_revalidates_all_four_values(org):
    from core.orgctx.models import Branch

    t = org.token(org.clerk)
    assert org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])).status_code == 200
    assert org.call(t, "get", "/api/v1/test-context/").status_code == 200  # control: a later endpoint accepts it
    Branch.objects.filter(pk=org.b1.pk).update(is_active=False)
    problem(org.call(t, "get", "/api/v1/test-context/"), 403, "CONTEXT_REVOKED")


def test_client_headers_cannot_override_the_stored_context(org):
    t = org.token(org.clerk)
    org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0]))
    r = org.env.client.get(
        "/api/v1/test-context/",
        headers={"Authorization": f"Bearer {t}", "X-Company-ID": str(org.tb_company.pk), "X-Tenant-ID": str(org.tb.pk)},
    )
    assert r.status_code == 200 and r.json()["company"] == str(org.a1.pk)


# ---------------------------------------------------------------- 8: tenant comes from the token and live membership
def test_tenant_a_ids_are_not_reachable_from_tenant_b_and_back(org):
    from core.orgctx.models import ContextGrant

    ContextGrant.objects.create(tenant=org.tb, user=org.other, company=org.tb_company)  # a real user of tenant B
    t = org.token(org.other, org.tb)
    problem(org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])), 404, "NOT_FOUND")
    problem(
        org.call(
            org.token(org.clerk),
            "put",
            "/api/v1/context",
            org.full(org.tb_company, org.tb_branch, org.tb_outlet, org.tb_year[0]),
        ),
        404,
        "NOT_FOUND",
    )


def test_corrupt_rows_pointing_at_another_tenant_expose_nothing(org):
    """Defence in depth: a grant or a branch that wrongly references another tenant's data must not leak it."""
    from core.orgctx.models import Branch, ContextGrant, Outlet

    ContextGrant.objects.create(
        tenant=org.ta, user=org.clerk, company=org.tb_company
    )  # grant points at tenant B's company
    stray_branch = Branch.objects.create(tenant=org.tb, company=org.a1, code="XB", name="Stray branch of tenant B")
    Outlet.objects.create(tenant=org.ta, branch=stray_branch, code="XO", name="Outlet row that looks like tenant A's")
    Outlet.objects.create(tenant=org.tb, branch=org.b1, code="XO2", name="Stray outlet of tenant B")
    # Company of tenant B with rows that claim tenant A below it: only the company-level tenant filter stops this.
    from core.orgctx import service
    from core.orgctx.models import Company

    ghost = Company.objects.create(tenant=org.tb, code="GH", name="Ghost company of tenant B", fy_start_month=4)
    ghost_branch = Branch.objects.create(tenant=org.ta, company=ghost, code="GB", name="Ghost branch")
    Outlet.objects.create(tenant=org.ta, branch=ghost_branch, code="GO", name="Ghost outlet")
    for y in service.generate_financial_years(ghost, 2025, 2025):
        type(y).objects.filter(pk=y.pk).update(tenant=org.ta)
    ContextGrant.objects.create(tenant=org.ta, user=org.clerk, company=ghost)
    from datetime import date as _d

    from core.orgctx.models import FinancialYear

    FinancialYear.objects.create(
        tenant=org.tb, company=org.a1, label="2099", start_date=_d(2099, 4, 1), end_date=_d(2100, 3, 31)
    )
    t = org.token(org.clerk)
    body = org.call(t, "get", "/api/v1/context/options").json()
    assert body["selected"]["company"] == str(org.a1.pk)  # still exactly one company: A1
    assert str(org.tb_company.pk) not in str(body) and str(ghost.pk) not in str(body)
    branches = org.call(t, "get", f"/api/v1/context/options?company={org.a1.pk}").json()["options"]
    assert str(stray_branch.pk) not in ids(branches) and ids(branches) == {str(org.b1.pk), str(org.b2.pk)}
    problem(
        org.call(t, "put", "/api/v1/context", org.full(org.tb_company, org.tb_branch, org.tb_outlet, org.tb_year[0])),
        404,
        "NOT_FOUND",
    )
    outlets = org.call(t, "get", f"/api/v1/context/options?company={org.a1.pk}&branch={org.b1.pk}").json()["options"]
    assert ids(outlets) == {str(org.o1.pk), str(org.o2.pk)}
    years = org.call(
        t, "get", f"/api/v1/context/options?company={org.a1.pk}&branch={org.b1.pk}&outlet={org.o1.pk}"
    ).json()
    assert {y["label"] for y in years["options"]} == {
        "2025-26",
        "2026-27",
    }  # the stray 2099 year of tenant B is not offered


def test_removed_membership_ends_the_session_before_any_context_is_read(org):
    from core.identity.models import Membership

    t = org.token(org.clerk)
    Membership.objects.filter(user=org.clerk).update(is_active=False)
    problem(org.call(t, "get", "/api/v1/context/options"), 401, "AUTH_SESSION_ENDED")


# ---------------------------------------------------------------- 9: live permission removal
def test_live_permission_removal_clears_the_stored_context(org):
    from django.db.models import F

    from core.identity.models import IdentityUser
    from core.orgctx.models import ContextGrant, ContextSelection

    t = org.token(org.clerk)
    assert org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0])).status_code == 200
    ContextGrant.objects.filter(user=org.clerk).delete()
    IdentityUser.objects.filter(pk=org.clerk.pk).update(permission_epoch=F("permission_epoch") + 1)
    problem(org.call(t, "get", "/api/v1/context"), 403, "CONTEXT_REVOKED")
    assert ContextSelection.objects.filter(user=org.clerk).count() == 0
    assert org.call(t, "get", "/api/v1/context").json() == {"state": "none"}  # cleared, stays cleared


# ---------------------------------------------------------------- 10 and 18: financial-year definition is data
def test_each_company_lists_its_own_years(org):
    t = org.token(org.multi)
    a1 = org.call(t, "get", f"/api/v1/context/options?company={org.a1.pk}&branch={org.b2.pk}").json()
    a2 = org.call(t, "get", f"/api/v1/context/options?company={org.a2.pk}").json()
    assert a1["level"] == "financial_year" and a2["level"] == "financial_year"
    assert {y["start_date"] for y in a1["options"]} == {"2025-04-01", "2026-04-01"}
    assert {y["start_date"] for y in a2["options"]} == {"2025-01-01", "2026-01-01"}
    assert {y["label"] for y in a1["options"]} == {"2025-26", "2026-27"}
    assert {y["label"] for y in a2["options"]} == {"2025", "2026"}


def test_financial_year_start_is_never_hardcoded(org):
    from core.orgctx import service
    from core.orgctx.models import Company

    july = Company.objects.create(tenant=org.ta, code="A3", name="July Mills", fy_start_month=7)
    years = service.generate_financial_years(july, 2025, 2025)
    assert (years[0].start_date, years[0].end_date) == (date(2025, 7, 1), date(2026, 6, 30))
    assert years[0].label == "2025-26"
    jan = service.generate_financial_years(org.a2, 2030, 2030)
    assert (jan[0].start_date, jan[0].end_date) == (date(2030, 1, 1), date(2030, 12, 31))
    for bad in (0, 13, -1):
        with pytest.raises(ValueError):
            service.generate_financial_years(Company(tenant=org.ta, code="X", name="X", fy_start_month=bad), 2025, 2025)


# ---------------------------------------------------------------- 11: strict identifiers
@pytest.mark.parametrize("bad", BAD_IDS)
def test_malformed_identifiers_are_rejected_not_normalized(org, bad):
    t = org.token(org.clerk)
    from urllib.parse import quote

    problem(org.call(t, "get", f"/api/v1/context/options?company={quote(bad)}"), 400, "VALIDATION_ERROR")
    body = org.full(org.a1, org.b1, org.o1, org.y1[0])
    body["company"] = bad
    problem(org.call(t, "put", "/api/v1/context", body), 400, "VALIDATION_ERROR")


def test_wrong_json_shapes_are_rejected(org):
    t = org.token(org.clerk)
    bodies: list[Any] = [
        [],
        "x",
        7,
        {"company": 5},
        {"company": str(org.a1.pk)},
        {**org.full(org.a1, org.b1, org.o1, org.y1[0]), "extra": 1},
    ]
    for body in bodies:
        problem(org.call(t, "put", "/api/v1/context", body), 400, "VALIDATION_ERROR")


# ---------------------------------------------------------------- 12 and 14: devices and concurrency
def test_two_devices_keep_independent_selections(org):
    t1, t2 = org.token(org.clerk), org.token(org.clerk)  # two sessions of one user
    org.call(t1, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0]))
    org.call(t2, "put", "/api/v1/context", org.full(org.a1, org.b2, org.o3, org.y1[1]))
    assert org.call(t1, "get", "/api/v1/context").json()["branch"] == str(org.b1.pk)
    assert org.call(t2, "get", "/api/v1/context").json()["branch"] == str(org.b2.pk)


def test_twenty_concurrent_selections_leave_one_consistent_row(org):
    from core.orgctx import service
    from core.orgctx.models import ContextSelection

    sid = uuid.uuid4()
    choices = [(org.b1, org.o1, org.y1[0]), (org.b1, org.o2, org.y1[1]), (org.b2, org.o3, org.y1[0])]
    tenant_id, user_id = org.ta.pk, org.clerk.pk

    def run(i: int) -> str:
        close_old_connections()
        try:
            from core.identity.models import IdentityUser

            b, o, y = choices[i % 3]
            ctx = service.select_context(
                IdentityUser.objects.get(pk=user_id), tenant_id, sid, org.a1.pk, b.pk, o.pk, y.pk
            )
            return str(ctx.branch_id)
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=20) as pool:
        results = list(pool.map(run, range(20)))
    assert len(results) == 20
    rows = ContextSelection.objects.filter(user_id=user_id, session_id=sid)
    assert rows.count() == 1
    row = rows.get()
    assert (row.branch_id, row.outlet_id, row.financial_year_id) in {(b.pk, o.pk, y.pk) for b, o, y in choices}


# ---------------------------------------------------------------- 13: database down
def test_database_outage_is_503_never_500(org, monkeypatch):
    from core.orgctx import service

    def boom(*a: Any, **k: Any) -> Any:
        raise OperationalError("db down")

    t = org.token(org.clerk)
    monkeypatch.setattr(service, "options", boom)
    problem(org.call(t, "get", "/api/v1/context/options"), 503, "AUTH_UNAVAILABLE")


# ---------------------------------------------------------------- 16 and 17: organization-configurable outlets
def test_outlets_disabled_skips_the_level_and_rejects_outlet_ids(org):
    from core.identity.models import Tenant

    Tenant.objects.filter(pk=org.ta.pk).update(outlets_enabled=False)
    t = org.token(org.clerk)
    body = org.call(t, "get", f"/api/v1/context/options?company={org.a1.pk}&branch={org.b1.pk}").json()
    assert body["level"] == "financial_year" and "outlet" in body["skipped"] and body["selected"]["outlet"] is None
    ok = org.full(org.a1, org.b1, None, org.y1[0])
    assert org.call(t, "put", "/api/v1/context", ok).status_code == 200
    with_outlet = org.full(org.a1, org.b1, org.o1, org.y1[0])
    problem(org.call(t, "put", "/api/v1/context", with_outlet), 400, "VALIDATION_ERROR")


def test_outlets_enabled_requires_an_outlet(org):
    t = org.token(org.clerk)
    problem(org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, None, org.y1[0])), 400, "VALIDATION_ERROR")


def test_skipping_never_widens_access(org):
    from core.identity.models import Tenant

    Tenant.objects.filter(pk=org.ta.pk).update(outlets_enabled=False)
    t = org.token(org.branch_only)  # granted only Surat
    problem(org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b2, None, org.y1[0])), 404, "NOT_FOUND")
    assert org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, None, org.y1[0])).status_code == 200


def test_outlet_scoped_grant_offers_only_that_outlet(org):
    body = org.call(org.token(org.branch_only), "get", "/api/v1/context/options").json()
    assert body["selected"]["outlet"] == str(org.o1.pk) and "outlet" in body["auto_selected"]
    problem(
        org.call(org.token(org.branch_only), "put", "/api/v1/context", org.full(org.a1, org.b1, org.o2, org.y1[0])),
        404,
        "NOT_FOUND",
    )


# ---------------------------------------------------------------- 19: duplicate usernames across tenants
def test_same_username_in_two_tenants_resolves_to_the_right_organization(org):
    twin = org.make_user("U1", "clerk twin", org.tb)  # same ERP user reference as tenant A's clerk
    from core.orgctx.models import ContextGrant

    ContextGrant.objects.create(tenant=org.tb, user=twin, company=org.tb_company)
    assert twin.erp_user_ref == org.clerk.erp_user_ref and twin.site != org.clerk.site
    twin_body = org.call(org.token(twin, org.tb), "get", "/api/v1/context/options").json()
    clerk_body = org.call(org.token(org.clerk), "get", "/api/v1/context/options").json()
    assert twin_body["selected"]["company"] == str(org.tb_company.pk)
    assert clerk_body["selected"]["company"] == str(org.a1.pk)
    r = org.env.internal_post("/internal/v1/identity/resolve", {"erp_user_ref": "U1", "site": org.tb.site})
    assert r.status_code == 200 and r.json()["user_id"] == str(twin.pk)


# ---------------------------------------------------------------- 20: migrations
def test_orgctx_tables_are_migration_managed_and_reversible(transactional_db):
    names = set(connection.introspection.table_names())
    assert {
        "orgctx_company",
        "orgctx_branch",
        "orgctx_outlet",
        "orgctx_financialyear",
        "orgctx_contextgrant",
        "orgctx_contextselection",
    } <= names
    call_command("makemigrations", "--check", "--dry-run", verbosity=0)  # no drift
    call_command("migrate", "orgctx", "zero", verbosity=0)
    assert "orgctx_company" not in set(connection.introspection.table_names())
    call_command("migrate", "orgctx", verbosity=0)
    assert "orgctx_company" in set(connection.introspection.table_names())


# ---------------------------------------------------------------- real-world and safety
def test_unauthenticated_and_oversized_requests_are_refused(org):
    problem(org.env.client.get("/api/v1/context/options"), 401, "AUTH_REQUIRED")
    t = org.token(org.clerk)
    big = {"company": "a" * 200_000, "branch": "b", "outlet": None, "financial_year": "c"}
    assert org.call(t, "put", "/api/v1/context", big).status_code == 400


def test_second_identical_selection_is_idempotent(org):
    t = org.token(org.clerk)
    body = org.full(org.a1, org.b1, org.o1, org.y1[0])
    first, second = org.call(t, "put", "/api/v1/context", body), org.call(t, "put", "/api/v1/context", body)
    assert first.status_code == second.status_code == 200 and first.json() == second.json()


def test_delete_clears_the_selection(org):
    t = org.token(org.clerk)
    org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0]))
    assert org.call(t, "delete", "/api/v1/context").status_code == 200
    assert org.call(t, "get", "/api/v1/context").json() == {"state": "none"}
    problem(org.call(t, "get", "/api/v1/test-context/"), 403, "CONTEXT_REQUIRED")


def test_responses_are_not_cacheable_and_leak_nothing(org):
    r = org.call(org.token(org.clerk), "get", "/api/v1/context/options")
    assert r.headers["Cache-Control"] == "no-store"
    raw = r.content.decode()
    assert "tenant" not in raw.lower() or "tenant_id" not in raw  # internal tenant ids are never returned
    assert str(org.ta.pk) not in raw


def test_seed_is_deterministic_and_refuses_outside_local_and_ci(transactional_db, settings, monkeypatch):
    from core.orgctx.models import Branch, Company, ContextGrant, FinancialYear, Outlet

    call_command("seed_t04_synthetic", verbosity=0)
    call_command("seed_t05_synthetic", verbosity=0)
    first = tuple(m.objects.count() for m in (Company, Branch, Outlet, FinancialYear, ContextGrant))
    call_command("seed_t05_synthetic", verbosity=0)  # idempotent
    assert tuple(m.objects.count() for m in (Company, Branch, Outlet, FinancialYear, ContextGrant)) == first
    assert first[0] >= 4 and first[3] >= 8
    assert (
        FinancialYear.objects.filter(start_date__month=4).exists()
        and FinancialYear.objects.filter(start_date__month=1).exists()
    )
    monkeypatch.setenv("APP_ENV", "production")
    with pytest.raises(Exception, match="refused"):
        call_command("seed_t05_synthetic", verbosity=0)
