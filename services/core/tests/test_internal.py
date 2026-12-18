import logging
import uuid

import pytest


def test_legacy_service_check_endpoint_is_removed(client):
    res = client.get("/internal/v1/service-check", HTTP_X_REQUEST_ID="abcd1234efgh5678")
    assert res.status_code == 404
    assert res["Content-Type"] == "application/problem+json"
    assert res.json()["code"] == "NOT_FOUND"


@pytest.mark.parametrize(
    ("method", "path", "payload"),
    [
        ("post", "/internal/v1/identity/resolve", {"erp_user_ref": "U1", "site": "site-a"}),
        ("get", f"/internal/v1/identity/users/{uuid.uuid4()}", None),
        (
            "post",
            "/internal/v1/identity/events",
            {"event_id": "evt-1", "type": "credential_changed", "erp_user_ref": "U1", "site": "site-a"},
        ),
    ],
)
def test_internal_identity_endpoints_reject_missing_wrong_and_bearer(client, caplog, method, path, payload):
    rid = "abcd1234efgh5678"
    for headers in (
        {"HTTP_X_REQUEST_ID": rid},
        {"HTTP_X_REQUEST_ID": rid, "HTTP_X_SERVICE_TOKEN": ""},
        {"HTTP_X_REQUEST_ID": rid, "HTTP_X_SERVICE_TOKEN": "wrong-token"},
        {"HTTP_X_REQUEST_ID": rid, "HTTP_AUTHORIZATION": "Bearer fake-jwt"},
    ):
        with caplog.at_level(logging.INFO):
            kwargs = {"data": payload, "content_type": "application/json"} if payload is not None else {}
            res = getattr(client, method)(path, **kwargs, **headers)
        assert res.status_code == 401
        assert res["Content-Type"] == "application/problem+json"
        assert res["X-Request-ID"] == rid
        body = res.json()
        assert body["status"] == 401
        assert body["code"] == "SERVICE_UNAUTHORIZED"
        assert body["request_id"] == rid
    assert "wrong-token" not in caplog.text


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/internal/v1/identity/resolve"),
        ("put", "/internal/v1/identity/resolve"),
        ("post", f"/internal/v1/identity/users/{uuid.uuid4()}"),
        ("delete", f"/internal/v1/identity/users/{uuid.uuid4()}"),
        ("get", "/internal/v1/identity/events"),
        ("put", "/internal/v1/identity/events"),
    ],
)
def test_internal_identity_endpoints_reject_wrong_method_with_valid_token(client, settings, method, path):
    rid = "abcd1234efgh5678"
    res = getattr(client, method)(
        path,
        HTTP_X_REQUEST_ID=rid,
        HTTP_X_SERVICE_TOKEN=settings.SERVICE_TOKEN_FROM_AUTH,
    )
    assert res.status_code == 405
    assert res["Content-Type"] == "application/problem+json"
    assert res["X-Request-ID"] == rid
    assert res.json()["code"] == "METHOD_NOT_ALLOWED"


@pytest.mark.django_db
def test_internal_resolve_accepts_valid_credential_and_echoes_request_id(client, settings, caplog):
    from core.identity.models import IdentityUser, Membership, Tenant

    tenant = Tenant.objects.create(site="site-a", name="Tenant A")
    user = IdentityUser.objects.create(site="site-a", erp_user_ref="U1", display_name="Clerk")
    Membership.objects.create(user=user, tenant=tenant)

    rid = "abcd1234efgh5678"
    with caplog.at_level(logging.INFO):
        res = client.post(
            "/internal/v1/identity/resolve",
            data={"erp_user_ref": "U1", "site": "site-a"},
            content_type="application/json",
            HTTP_X_REQUEST_ID=rid,
            HTTP_X_SERVICE_TOKEN=settings.SERVICE_TOKEN_FROM_AUTH,
        )
    assert res.status_code == 200
    assert res["Cache-Control"] == "no-store"
    assert res["X-Request-ID"] == rid
    assert res.json() == {
        "user_id": str(user.pk),
        "tenant_id": str(tenant.pk),
        "cep": 1,
        "pep": 1,
    }
    assert settings.SERVICE_TOKEN_FROM_AUTH not in caplog.text
