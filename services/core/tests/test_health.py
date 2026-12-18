import json
from unittest import mock

import pytest
from django.db.utils import OperationalError


def test_healthz_is_ok_without_touching_the_database(client):
    # No django_db mark: any database access in this test raises, which proves liveness is DB-free.
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "no-store" in response["Cache-Control"]


@pytest.mark.django_db
def test_readyz_ready_with_database(client):
    response = client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


@pytest.mark.django_db
def test_readyz_503_when_database_fails_and_does_not_leak_the_error(client, caplog):
    boom = OperationalError("connection to server at 10.0.0.9 failed: password authentication failed for user erp")
    with mock.patch("core.health.connection.cursor", side_effect=boom):
        response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}
    assert "10.0.0.9" not in response.content.decode()
    record = next(r for r in caplog.records if r.name == "core.health")
    assert record.error == "OperationalError" and "10.0.0.9" not in record.getMessage()


@pytest.mark.parametrize("path", ["/healthz", "/readyz"])
def test_probes_reject_non_safe_methods(client, path):
    assert client.post(path).status_code == 405


def test_django_error_log_gets_request_id_from_the_attached_request_object():
    import logging
    from types import SimpleNamespace

    from core.jsonlog import JsonFormatter

    record = logging.makeLogRecord(
        {
            "name": "django.request",
            "levelname": "WARNING",
            "msg": "Not Found: /x",
            "request": SimpleNamespace(request_id="abcd1234efgh5678"),
        }
    )
    data = json.loads(JsonFormatter().format(record))
    assert data["request_id"] == "abcd1234efgh5678"
    assert "request" not in data


def test_json_log_line_shape():
    import logging

    from core.jsonlog import JsonFormatter, request_id_var

    token = request_id_var.set("abc12345")
    try:
        record = logging.makeLogRecord(
            {"name": "t", "levelname": "INFO", "msg": "hello %s", "args": ("x",), "status": 200}
        )
        data = json.loads(JsonFormatter().format(record))
    finally:
        request_id_var.reset(token)
    assert data["msg"] == "hello x" and data["request_id"] == "abc12345" and data["status"] == 200
    assert {"ts", "level", "logger"} <= data.keys()
