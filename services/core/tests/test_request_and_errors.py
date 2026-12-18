import json
import logging

from django.test import RequestFactory, override_settings

from core.problems import server_error


def test_valid_incoming_request_id_is_echoed(client):
    response = client.get("/healthz", headers={"X-Request-ID": "abcd1234efgh5678"})
    assert response["X-Request-ID"] == "abcd1234efgh5678"


def test_malformed_request_id_is_replaced(client):
    for bad in ["short", "has space and ! chars", "x" * 100]:
        response = client.get("/healthz", headers={"X-Request-ID": bad})
        assert response["X-Request-ID"] != bad and len(response["X-Request-ID"]) == 32


def test_request_log_line_carries_request_id_and_probes_are_quiet(client, caplog):
    with caplog.at_level(logging.DEBUG, logger="core.request"):
        client.get("/healthz", headers={"X-Request-ID": "abcd1234efgh5678"})
        client.get("/nope", headers={"X-Request-ID": "zzzz1234yyyy5678"})
    probe, other = [r for r in caplog.records if r.name == "core.request"]
    assert probe.levelno == logging.DEBUG and probe.path == "/healthz" and probe.status == 200
    assert other.levelno == logging.INFO and other.status == 404
    assert isinstance(other.duration_ms, float)


def test_unknown_path_is_problem_json_with_request_id(client):
    response = client.get("/api/v1/anything", headers={"X-Request-ID": "abcd1234efgh5678"})
    body = response.json()
    assert response.status_code == 404
    assert response["Content-Type"] == "application/problem+json"
    assert body["code"] == "NOT_FOUND" and body["request_id"] == "abcd1234efgh5678" and body["retryable"] is False


def test_server_error_is_problem_json_without_internals():
    response = server_error(RequestFactory().get("/x"))
    body = json.loads(response.content)
    assert response.status_code == 500 and body["code"] == "INTERNAL_ERROR"
    assert "Traceback" not in response.content.decode()


@override_settings(ROOT_URLCONF="tests.urls_deny")
def test_drf_view_without_permission_class_is_denied_by_default(client):
    response = client.get("/forgot", headers={"X-Request-ID": "abcd1234efgh5678"})
    assert response.status_code == 401
    assert response["Content-Type"] == "application/problem+json"
    assert response["WWW-Authenticate"] == 'Bearer realm="api"'
    assert response.json()["code"] == "AUTH_REQUIRED"
    assert response["X-Request-ID"] == "abcd1234efgh5678"
    assert "secret" not in response.content.decode()


def test_drf_method_not_allowed_is_problem_json(client):
    response = client.post("/api/v1/me", headers={"X-Request-ID": "abcd1234efgh5678"})
    # Unauthenticated request hits authentication/permission first (401);
    # authenticated wrong method is tested in test_permissions.py.
    assert response.status_code == 401
    assert response["Content-Type"] == "application/problem+json"
