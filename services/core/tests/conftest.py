"""Shared test fixtures for core identity, JWT verifier, permissions, and resilience tests."""

from __future__ import annotations

import json
import secrets
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import httpx
import psycopg
import pytest
from django.test import override_settings
from django.test.client import Client

from tests.auth_harness import FakeAuthServer


def problem(response: Any, status: int, code: str) -> dict[str, Any]:
    """Assert RFC 9457 problem+json contract and ensure zero internal leakage."""
    assert response.status_code == status, (response.status_code, response.content)
    content_type = response.headers.get("Content-Type", "")
    assert content_type.startswith("application/problem+json"), content_type
    body = response.json()
    assert body["code"] == code and body["status"] == status
    assert body["request_id"]
    assert response.headers.get("X-Request-ID") == body["request_id"]
    raw_text = response.content.decode("utf-8", errors="replace")
    assert "Traceback" not in raw_text
    assert "psycopg" not in raw_text
    assert "select " not in raw_text.lower()
    return dict(body)


TENANT_SITES = ("site-a", "site-b")
ORGCTX_TABLES = (
    "orgctx_contextselection",
    "orgctx_contextgrant",
    "orgctx_financialyear",
    "orgctx_outlet",
    "orgctx_branch",
    "orgctx_company",
    "orgctx_userepoch",
    "reports_reportdefinition",
    "reports_snapshot",
    "reports_piece",
    "reports_preference",
    "reports_favourite",
    "reports_recent",
)


def tenant_db_name(site: str) -> str:
    from django.conf import settings

    return f"{settings.DATABASES['default']['NAME']}_{site.replace('-', '_')}"[:63]


def tenant_role(site: str) -> str:
    return f"erp_tenant_{site.replace('-', '_')}"


def _admin_connect(dbname: str) -> psycopg.Connection[Any]:
    from django.conf import settings

    d = settings.DATABASES["default"]
    return psycopg.connect(
        dbname=dbname, user=d["USER"], password=d["PASSWORD"], host=d["HOST"], port=d["PORT"], autocommit=True
    )


@pytest.fixture(scope="session")
def tenant_databases(
    django_db_setup: Any, django_db_blocker: Any, tmp_path_factory: Any
) -> Iterator[dict[str, dict[str, str]]]:
    """Two real tenant databases on the test server (ADR-61), each with its own non-superuser role (T06.2).

    The role may CONNECT only to its own database; the test user (superuser) owns the tables and runs migrations.
    Credentials live in one file per database under the secrets directory, as in production.
    """
    from django.conf import settings

    from core import tenancy

    secrets_dir = tmp_path_factory.mktemp("tenant-secrets")
    info: dict[str, dict[str, str]] = {}
    with django_db_blocker.unblock():
        with _admin_connect(settings.DATABASES["default"]["NAME"]) as admin:
            for site in TENANT_SITES:
                db, role, password = tenant_db_name(site), tenant_role(site), secrets.token_urlsafe(24)
                admin.execute(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)')
                admin.execute(f'CREATE DATABASE "{db}"')
                exists = admin.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [role]).fetchone()
                verb = "ALTER" if exists else "CREATE"
                admin.execute(
                    psycopg.sql.SQL(
                        verb + " ROLE {} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD {}"
                    ).format(psycopg.sql.Identifier(role), psycopg.sql.Literal(password))
                )
                admin.execute(f'REVOKE CONNECT ON DATABASE "{db}" FROM PUBLIC')
                admin.execute(f'GRANT CONNECT ON DATABASE "{db}" TO "{role}"')
                (secrets_dir / f"{db}.json").write_text(json.dumps({"user": role, "password": password}))
                info[site] = {"db": db, "role": role, "password": password}
        settings.TENANT_ROUTING = {**settings.TENANT_ROUTING, "SECRETS_DIR": str(secrets_dir)}
        for site in TENANT_SITES:
            tenancy.migrate_tenant(info[site]["db"])
        tenancy.reset_for_tests()  # no tenant alias may exist when a test case sets up its database guards
    yield info
    with django_db_blocker.unblock():
        tenancy.reset_for_tests()
        with _admin_connect(settings.DATABASES["default"]["NAME"]) as admin:
            for site in TENANT_SITES:
                admin.execute(f'DROP DATABASE IF EXISTS "{info[site]["db"]}" WITH (FORCE)')


def _truncate_tenant_tables(info: dict[str, dict[str, str]]) -> None:
    for site in TENANT_SITES:
        with _admin_connect(info[site]["db"]) as admin:
            admin.execute("TRUNCATE " + ", ".join(ORGCTX_TABLES))
            admin.execute("DELETE FROM orgctx_userepoch")  # the TRUNCATE trigger just bumped the tenant-wide row


@pytest.fixture
def env(transactional_db: Any, settings: Any, tenant_databases: Any, monkeypatch: Any) -> Iterator[SimpleNamespace]:
    from core.identity import runtime
    from core.identity.models import Grant, IdentityUser, Membership, Tenant

    core_to_auth_token = f"core-to-auth-{secrets.token_hex(8)}"
    auth_to_core_token = f"auth-to-core-{secrets.token_hex(8)}"
    settings.SERVICE_TOKEN_FROM_CORE = core_to_auth_token
    settings.SERVICE_TOKEN_FROM_AUTH = auth_to_core_token

    fake_auth = FakeAuthServer(service_token=core_to_auth_token)
    runtime.reset_runtime_for_tests(client=fake_auth.client())

    from django.db import connections as db_connections

    from core import tenancy

    # Django's test guard blocks aliases that exist in settings but were not declared; it allows "dynamically
    # created connections". Tenant aliases are created at run time by core.tenancy, so they count as dynamic here.
    handler = type(db_connections)
    monkeypatch.setattr(
        handler,
        "__contains__",
        lambda self, alias: alias in self.settings and not alias.startswith("tenant_"),
        raising=False,
    )
    tenancy.reset_for_tests()
    _truncate_tenant_tables(tenant_databases)
    ta = Tenant.objects.create(
        site="site-a", name="Tenant A", db_name=tenant_databases["site-a"]["db"], routing_state="active"
    )
    tb = Tenant.objects.create(
        site="site-b", name="Tenant B", db_name=tenant_databases["site-b"]["db"], routing_state="active"
    )

    people: dict[str, IdentityUser] = {}
    for username, ref, tenant, grant in [
        ("clerk", "U1", ta, True),
        ("viewer", "U2", ta, False),
        ("other", "U9", tb, True),
    ]:
        user = IdentityUser.objects.create(site=tenant.site, erp_user_ref=ref, display_name=username)
        Membership.objects.create(user=user, tenant=tenant)
        if grant:
            Grant.objects.create(user=user, tenant=tenant, permission="reports.view")
        people[username] = user

    test_client = Client()

    def tokens(username: str = "clerk") -> dict[str, Any]:
        u = people[username]
        u.refresh_from_db()
        tid = str(ta.pk if u.site == "site-a" else tb.pk)
        return fake_auth.create_session(str(u.pk), tid, cep=u.credential_epoch, pep=u.permission_epoch)

    def api(
        access: str,
        path: str = "/api/v1/test-grants/",
        headers: dict[str, str] | None = None,
        method: str = "get",
    ) -> Any:
        req_headers = {"Authorization": f"Bearer {access}", **(headers or {})}
        return getattr(test_client, method)(path, headers=req_headers)

    def mint(username: str = "clerk", kid: str | None = None, **overrides: Any) -> str:
        u = people[username]
        tid = str(ta.pk if u.site == "site-a" else tb.pk)
        return fake_auth.mint_token(str(u.pk), tid, kid=kid, **overrides)

    def internal_post(path: str, payload: dict[str, Any], headers: dict[str, str] | None = None) -> Any:
        req_headers = {"X-Service-Token": auth_to_core_token, **(headers or {})}
        return test_client.post(path, data=payload, content_type="application/json", headers=req_headers)

    def internal_get(path: str, headers: dict[str, str] | None = None) -> Any:
        req_headers = {"X-Service-Token": auth_to_core_token, **(headers or {})}
        return test_client.get(path, headers=req_headers)

    def failing_auth_client() -> httpx.Client:
        def boom(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("auth service down", request=request)

        return httpx.Client(transport=httpx.MockTransport(boom), base_url="http://auth")

    with override_settings(ROOT_URLCONF="tests.urls_auth"):
        yield SimpleNamespace(
            client=test_client,
            auth=fake_auth,
            tokens=tokens,
            api=api,
            mint=mint,
            internal_post=internal_post,
            internal_get=internal_get,
            failing_auth_client=failing_auth_client,
            people=people,
            ta=ta,
            tb=tb,
            tenant_dbs=tenant_databases,
            db_a=tenancy.admin_alias(tenant_databases["site-a"]["db"]),
            db_b=tenancy.admin_alias(tenant_databases["site-b"]["db"]),
            core_to_auth_token=core_to_auth_token,
            auth_to_core_token=auth_to_core_token,
        )

    runtime.reset_runtime_for_tests()
    tenancy.reset_for_tests()


@pytest.fixture
def org(env: SimpleNamespace) -> SimpleNamespace:
    """Tenant A organization. Company A1 has an April year, company A2 a January year (definition is data)."""
    from core.identity.models import Grant, IdentityUser, Membership
    from core.orgctx import service
    from core.orgctx.models import Branch, Company, ContextGrant, Outlet

    ta = env.ta
    a1 = Company.objects.using(env.db_a).create(tenant=ta, code="A1", name="Alpha Textiles", fy_start_month=4)
    a2 = Company.objects.using(env.db_a).create(tenant=ta, code="A2", name="Beta Weaves", fy_start_month=1)
    b1 = Branch.objects.using(env.db_a).create(tenant=ta, company=a1, code="SUR", name="Surat")
    b2 = Branch.objects.using(env.db_a).create(tenant=ta, company=a1, code="ERO", name="Erode")
    b3 = Branch.objects.using(env.db_a).create(tenant=ta, company=a2, code="SAL", name="Salem")
    o1 = Outlet.objects.using(env.db_a).create(tenant=ta, branch=b1, code="S1", name="Surat Ring Road")
    o2 = Outlet.objects.using(env.db_a).create(tenant=ta, branch=b1, code="S2", name="Surat Varachha")
    o3 = Outlet.objects.using(env.db_a).create(tenant=ta, branch=b2, code="E1", name="Erode Main")
    o4 = Outlet.objects.using(env.db_a).create(tenant=ta, branch=b3, code="L1", name="Salem Main")
    y1 = service.generate_financial_years(a1, 2025, 2026)
    y2 = service.generate_financial_years(a2, 2025, 2026)

    # Tenant B has its own organization; ids must never be reachable from tenant A.
    tb_company = Company.objects.using(env.db_b).create(tenant=env.tb, code="B1", name="Other Org Co", fy_start_month=4)
    tb_branch = Branch.objects.using(env.db_b).create(tenant=env.tb, company=tb_company, code="BB", name="Other Branch")
    tb_outlet = Outlet.objects.using(env.db_b).create(tenant=env.tb, branch=tb_branch, code="BO", name="Other Outlet")
    tb_year = service.generate_financial_years(tb_company, 2025, 2025)

    clerk = env.people["clerk"]  # all branches of company A1
    ContextGrant.objects.using(env.db_a).create(tenant=ta, user=clerk, company=a1)

    def make_user(ref: str, name: str, tenant: Any = ta) -> IdentityUser:
        user: IdentityUser = IdentityUser.objects.create(site=tenant.site, erp_user_ref=ref, display_name=name)
        Membership.objects.create(user=user, tenant=tenant)
        Grant.objects.create(user=user, tenant=tenant, permission="reports.view")
        return user

    single = make_user("U20", "single")  # exactly one company, branch and outlet
    ContextGrant.objects.using(env.db_a).create(tenant=ta, user=single, company=a1, branch=b2)
    multi = make_user("U21", "multi")  # two companies
    ContextGrant.objects.using(env.db_a).create(tenant=ta, user=multi, company=a1)
    ContextGrant.objects.using(env.db_a).create(tenant=ta, user=multi, company=a2)
    nobody = make_user("U22", "nobody")  # member of the organization, no scope grants
    branch_only = make_user("U23", "branch_only")  # only Surat outlet S1
    ContextGrant.objects.using(env.db_a).create(tenant=ta, user=branch_only, company=a1, branch=b1, outlet=o1)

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
        db=env.db_a,
        db_b=env.db_b,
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
