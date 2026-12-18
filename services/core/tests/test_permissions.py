"""Authorization stays in Django: 403 for missing permission, tenant from token, live permission changes."""

from __future__ import annotations

import jwt
from django.db.models import F

from tests.conftest import problem


def test_missing_permission_is_403(env):
    problem(env.api(env.tokens("viewer")["access"], "/api/v1/test-grants/"), 403, "PERMISSION_DENIED")


def test_live_permission_removal_applies_on_next_request(env):
    from core.identity.models import Grant, IdentityUser

    t = env.tokens()
    assert env.api(t["access"], "/api/v1/test-grants/").headers["X-Permission-Epoch"] == "1"

    Grant.objects.filter(user=env.people["clerk"]).delete()
    IdentityUser.objects.filter(pk=env.people["clerk"].pk).update(permission_epoch=F("permission_epoch") + 1)

    r = problem(env.api(t["access"], "/api/v1/test-grants/"), 403, "PERMISSION_DENIED")
    assert r["detail"] == "You don't have access to this. Contact your administrator."

    sync_res = env.api(t["access"], "/api/v1/sync-status/")
    assert sync_res.status_code == 200
    assert sync_res.headers["X-Permission-Epoch"] == "2"

    me_res = env.api(t["access"], "/api/v1/me")
    assert me_res.status_code == 200
    assert me_res.json()["permission_epoch"] == 2
    assert me_res.headers["X-Permission-Epoch"] == "2"


def test_cross_tenant_path_is_denied(env):
    r = env.api(env.tokens()["access"], f"/api/v1/test-tenants/{env.tb.pk}/grants/")
    problem(r, 403, "TENANT_ACCESS_DENIED")


def test_client_supplied_tenant_header_is_ignored(env):
    r = env.api(env.tokens()["access"], "/api/v1/test-grants/", headers={"X-Tenant-ID": str(env.tb.pk)})
    assert r.status_code == 200
    assert r.json() == {"tenant_id": str(env.ta.pk), "ok": True}


def test_token_for_tenant_without_membership_is_rejected(env):
    t = env.tokens()
    sid = jwt.decode(t["access"], options={"verify_signature": False})["sid"]
    forged_tenant = env.mint(sid=sid, tid=str(env.tb.pk))
    problem(env.api(forged_tenant, "/api/v1/me"), 401, "AUTH_SESSION_ENDED")


def test_removed_membership_ends_access(env):
    from core.identity.models import Membership

    t = env.tokens()
    Membership.objects.filter(user=env.people["clerk"]).update(is_active=False)
    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_SESSION_ENDED")


def test_authenticated_wrong_method_on_me_is_405(env):
    t = env.tokens()
    problem(env.api(t["access"], "/api/v1/me", method="post"), 405, "METHOD_NOT_ALLOWED")


def test_internal_endpoints_require_service_credential(env):
    t = env.tokens()
    body = {"erp_user_ref": "U1", "site": "site-a"}
    problem(
        env.client.post("/internal/v1/identity/resolve", data=body, content_type="application/json"),
        401,
        "SERVICE_UNAUTHORIZED",
    )
    problem(
        env.client.post(
            "/internal/v1/identity/resolve",
            data=body,
            content_type="application/json",
            headers={"Authorization": f"Bearer {t['access']}"},
        ),
        401,
        "SERVICE_UNAUTHORIZED",
    )
    problem(
        env.client.post(
            "/internal/v1/identity/resolve",
            data=body,
            content_type="application/json",
            headers={"X-Service-Token": "guess"},
        ),
        401,
        "SERVICE_UNAUTHORIZED",
    )
    ok = env.internal_post("/internal/v1/identity/resolve", body)
    assert ok.status_code == 200
    assert set(ok.json()) == {"user_id", "tenant_id", "cep", "pep"}
