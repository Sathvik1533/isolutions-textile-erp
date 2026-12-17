import logging

import pytest


def test_service_check_rejects_missing_wrong_and_bearer(client, caplog):
    rid = "abcd1234efgh5678"
    for headers in (
        {"HTTP_X_REQUEST_ID": rid},
        {"HTTP_X_REQUEST_ID": rid, "HTTP_X_SERVICE_TOKEN": ""},
        {"HTTP_X_REQUEST_ID": rid, "HTTP_X_SERVICE_TOKEN": "wrong-token"},
        {"HTTP_X_REQUEST_ID": rid, "HTTP_AUTHORIZATION": "Bearer fake-jwt"},
    ):
        with caplog.at_level(logging.INFO):
            res = client.get("/internal/v1/service-check", **headers)
        assert res.status_code == 401
        assert res["Content-Type"] == "application/problem+json"
        assert res["X-Request-ID"] == rid
        body = res.json()
        assert body["status"] == 401
        assert body["code"] == "SERVICE_UNAUTHORIZED"
        assert body["request_id"] == rid
    assert "wrong-token" not in caplog.text


@pytest.mark.parametrize("method", ["post", "put", "delete"])
def test_service_check_rejects_wrong_method_with_valid_token(client, settings, method):
    rid = "abcd1234efgh5678"
    res = getattr(client, method)(
        "/internal/v1/service-check",
        HTTP_X_REQUEST_ID=rid,
        HTTP_X_SERVICE_TOKEN=settings.SERVICE_TOKEN_FROM_AUTH,
    )
    assert res.status_code == 405
    assert res["Content-Type"] == "application/problem+json"
    assert res["X-Request-ID"] == rid
    assert res.json()["code"] == "METHOD_NOT_ALLOWED"


def test_service_check_accepts_valid_credential_and_echoes_request_id(client, settings, caplog):
    rid = "abcd1234efgh5678"
    with caplog.at_level(logging.INFO):
        res = client.get(
            "/internal/v1/service-check",
            HTTP_X_REQUEST_ID=rid,
            HTTP_X_SERVICE_TOKEN=settings.SERVICE_TOKEN_FROM_AUTH,
        )
    assert res.status_code == 200
    assert res["Cache-Control"] == "no-store"
    assert res["X-Request-ID"] == rid
    assert res.json() == {"status": "ok"}
    assert settings.SERVICE_TOKEN_FROM_AUTH not in caplog.text
