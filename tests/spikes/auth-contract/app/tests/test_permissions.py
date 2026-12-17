"""Authorization stays in Django: 403 for missing permission, tenant from the token, live permission changes."""
from authsvc.config import settings as auth_settings
from coresvc.identity.models import Grant, IdentityUser, Membership
from django.db.models import F

from .conftest import problem


def test_missing_permission_is_403(env):
    problem(env.api(env.tokens("viewer")["access"]), 403, "PERMISSION_DENIED")


def test_live_permission_removal_applies_on_next_request(env):
    t = env.tokens()
    assert env.api(t["access"]).headers["X-Permission-Epoch"] == "1"
    Grant.objects.filter(user=env.people["clerk"]).delete()
    IdentityUser.objects.filter(pk=env.people["clerk"].pk).update(permission_epoch=F("permission_epoch") + 1)
    r = problem(env.api(t["access"]), 403, "PERMISSION_DENIED")    # same token, no wait for expiry
    assert env.api(t["access"], "/api/v1/sync-status/").headers["X-Permission-Epoch"] == "2"
    assert r["detail"] == "You don't have access to this. Contact your administrator."


def test_cross_tenant_path_is_denied(env):
    r = env.api(env.tokens()["access"], f"/api/v1/tenants/{env.tb.pk}/reports/")
    problem(r, 403, "TENANT_ACCESS_DENIED")
    assert "Stock B" not in r.text


def test_client_supplied_tenant_header_is_ignored(env):
    r = env.api(env.tokens()["access"], headers={"X-Tenant-ID": str(env.tb.pk)})
    assert r.status_code == 200 and r.json() == {"tenant_id": str(env.ta.pk), "reports": ["Stock A"]}


def test_token_for_tenant_without_membership_is_rejected(env):
    t = env.tokens()
    import jwt
    sid = jwt.decode(t["access"], options={"verify_signature": False})["sid"]
    forged_tenant = env.mint(sid=sid, tid=str(env.tb.pk))  # validly signed but wrong tenant (issuer bug)
    problem(env.api(forged_tenant), 401, "AUTH_SESSION_ENDED")


def test_removed_membership_ends_access(env):
    t = env.tokens()
    Membership.objects.filter(user=env.people["clerk"]).update(is_active=False)
    problem(env.api(t["access"]), 401, "AUTH_SESSION_ENDED")


def test_internal_endpoints_require_service_credential(env):
    t = env.tokens()
    body = {"erp_user_ref": "U1", "site": "site-a"}
    problem(env.core.post("/internal/v1/identity/resolve", json=body), 401, "SERVICE_UNAUTHORIZED")
    problem(env.core.post("/internal/v1/identity/resolve", json=body,
                          headers={"Authorization": f"Bearer {t['access']}"}), 401, "SERVICE_UNAUTHORIZED")
    problem(env.core.post("/internal/v1/identity/resolve", json=body, headers={"X-Service-Token": "guess"}),
            401, "SERVICE_UNAUTHORIZED")
    check = {"sid": str(env.ta.pk), "uid": str(env.ta.pk), "tid": str(env.ta.pk), "cep": 1}
    problem(env.auth.post("/internal/v1/sessions/introspect", json=check), 401, "SERVICE_UNAUTHORIZED")
    problem(env.auth.post(f"/internal/v1/users/{env.people['clerk'].pk}/revoke-all",
                          json={"reason": "x", "event_id": "e"}, headers={"Authorization": f"Bearer {t['access']}"}),
            401, "SERVICE_UNAUTHORIZED")
    ok = env.core.post("/internal/v1/identity/resolve", json=body,
                       headers={"X-Service-Token": auth_settings.service_token})
    assert ok.status_code == 200 and set(ok.json()) == {"user_id", "tenant_id", "cep", "pep"}
