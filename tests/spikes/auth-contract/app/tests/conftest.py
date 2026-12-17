"""Wires the two services together in one test process WITHOUT either importing the other:
the auth service reaches Django over WSGI-HTTP, Django reaches the auth service over ASGI-HTTP.
Real PostgreSQL 17 and real Valkey 9.2 (started by run_spike.sh)."""
import dataclasses
import os
import secrets
import time
import uuid
from types import SimpleNamespace

import httpx
import psycopg
import pytest
import redis
from django.core.wsgi import get_wsgi_application
from django.db import connection
from fastapi.testclient import TestClient

from authsvc import app as auth_module
from authsvc import clients as auth_clients
from authsvc import store as auth_store
from authsvc.config import Settings
from authsvc.config import settings as auth_settings
from authsvc.keys import keyring
from coresvc.identity import runtime
from coresvc.identity.models import Grant, IdentityUser, Membership, Report, Tenant

VALKEY_URL = os.environ.get("SPIKE_VALKEY_URL", "redis://127.0.0.1:63799/0")
DEAD_VALKEY = "redis://127.0.0.1:1/0"  # nothing listens here: simulates a Valkey outage
PASSWORD = "correct-horse-1"


def failing_client(base_url: str) -> httpx.Client:
    def boom(request):
        raise httpx.ConnectError("service down", request=request)
    return httpx.Client(transport=httpx.MockTransport(boom), base_url=base_url)


@pytest.fixture(scope="session")
def auth_dsn(django_db_setup, django_db_blocker):
    with django_db_blocker.unblock():
        s = connection.settings_dict
        dsn = f"host={s['HOST']} port={s['PORT']} dbname={s['NAME']} user={s['USER']}"
    with psycopg.connect(dsn) as conn:
        conn.execute(auth_store.SCHEMA_SQL)
    return dsn


@pytest.fixture
def env(transactional_db, auth_dsn, settings):
    # --- fresh auth-service settings for every test ---
    for f in dataclasses.fields(Settings):
        setattr(auth_settings, f.name, getattr(Settings(), f.name))
    token = secrets.token_hex(16)
    auth_settings.db_dsn, auth_settings.valkey_url = auth_dsn, VALKEY_URL
    auth_settings.service_token, auth_settings.refresh_secret = token, secrets.token_bytes(32)
    settings.AUTH_CONTRACT = {**settings.AUTH_CONTRACT, "SERVICE_TOKEN": token, "VALKEY_URL": VALKEY_URL}
    auth_store.reset_valkey_client()
    auth_clients.core_breaker.reset()
    auth_module._fallback_hits.clear()
    runtime.set_valkey_url(VALKEY_URL)
    runtime.auth_breaker.reset()
    runtime.jwks.clear()
    redis.Redis.from_url(VALKEY_URL).flushdb()
    with psycopg.connect(auth_dsn) as conn:
        conn.execute("truncate auth.refresh_token, auth.device_session, auth.pending_cache_invalidation,"
                     " auth.audit_event")

    # --- wiring over HTTP only ---
    wsgi = get_wsgi_application()
    auth_clients.core_http = httpx.Client(transport=httpx.WSGITransport(app=wsgi), base_url="http://core")
    runtime.auth_http = TestClient(auth_module.app, base_url="http://auth")
    auth_clients.verifier.users, auth_clients.verifier.down = {}, False

    # --- synthetic data (no real users) ---
    ta = Tenant.objects.create(site="site-a", name="Tenant A")
    tb = Tenant.objects.create(site="site-b", name="Tenant B")
    people = {}
    for username, ref, tenant, grant in [("clerk", "U1", ta, True), ("viewer", "U2", ta, False),
                                         ("other", "U9", tb, True)]:
        u = IdentityUser.objects.create(site=tenant.site, erp_user_ref=ref, display_name=username)
        Membership.objects.create(user=u, tenant=tenant)
        if grant:
            Grant.objects.create(user=u, tenant=tenant, permission="reports.view")
        auth_clients.verifier.users[username] = (PASSWORD, ref, tenant.site)
        people[username] = u
    Report.objects.create(tenant=ta, name="Stock A")
    Report.objects.create(tenant=tb, name="Stock B")

    auth = TestClient(auth_module.app, base_url="http://auth")
    core = httpx.Client(transport=httpx.WSGITransport(app=wsgi), base_url="http://core")

    def login(username="clerk", password=PASSWORD, **extra):
        return auth.post("/api/v1/auth/login", json={"username": username, "password": password, **extra})

    def tokens(username="clerk", **extra):
        r = login(username, **extra)
        assert r.status_code == 200, r.text
        return r.json()

    def api(access, path="/api/v1/reports/", headers=None):
        h = {"Authorization": f"Bearer {access}", **(headers or {})}
        return core.get(path, headers=h)

    def refresh(raw):
        return auth.post("/api/v1/auth/refresh", json={"refresh": raw})

    def mint(kid=None, **overrides):
        """Test-only: sign arbitrary claims with the auth service key (simulates a buggy or hostile issuer path)."""
        u = people["clerk"]
        now = int(time.time())
        claims = {"iss": "isolutions-auth", "aud": "isolutions-core", "sub": str(u.pk), "tid": str(ta.pk),
                  "sid": str(uuid.uuid4()), "cep": 1, "pep": 1, "iat": now, "nbf": now, "exp": now + 300,
                  "jti": uuid.uuid4().hex}
        claims.update(overrides)
        claims = {k: v for k, v in claims.items() if v is not None}
        return keyring.sign(claims, kid)

    def pg(sql, params=()):
        with psycopg.connect(auth_dsn) as conn:
            return conn.execute(sql, params).fetchall()

    def auth_valkey_down():
        auth_settings.valkey_url = DEAD_VALKEY
        auth_store.reset_valkey_client()

    def auth_valkey_up():
        auth_settings.valkey_url = VALKEY_URL
        auth_store.reset_valkey_client()

    yield SimpleNamespace(auth=auth, core=core, login=login, tokens=tokens, api=api, refresh=refresh, mint=mint,
                          pg=pg, people=people, ta=ta, tb=tb, valkey=redis.Redis.from_url(VALKEY_URL),
                          auth_valkey_down=auth_valkey_down, auth_valkey_up=auth_valkey_up)
    auth.close()
    core.close()


def problem(r, status, code):
    """Every error must follow the problem+json contract and expose nothing internal."""
    assert r.status_code == status, (r.status_code, r.text)
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["code"] == code and body["status"] == status
    assert body["request_id"] and r.headers["X-Request-ID"] == body["request_id"]
    assert "Traceback" not in r.text and "psycopg" not in r.text and "select" not in r.text.lower()
    return body
