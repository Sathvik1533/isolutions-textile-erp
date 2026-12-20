"""T14 slice 2: connector version compatibility and site-scoped sync alerts, against a REAL PostgreSQL
(docs/briefs/T14.md rows 13 to 20). Written BEFORE the code. Synthetic data only.

evaluate() looks at every site in the shared test database, so each test checks only its own sites.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
import pytest

from aisync.sync import alerts, commands, ingest, schedule, sites
from aisync.sync.registry import MapperRegistry
from tests import test_sync_db
from tests.test_ingest_db import _auth, _batch, _count, _event, _http, _InvoiceMapper, _site

db = test_sync_db.db


def _open(db: str, site: str) -> dict[str, str]:
    with psycopg.connect(db) as conn:
        rows = conn.execute("SELECT kind, detail FROM aisync.sync_alerts WHERE site_id = %s", (site,)).fetchall()
    return dict(rows)


def _later(seconds: float) -> datetime:
    return datetime.now(UTC) + timedelta(seconds=seconds)


def _receive(db: str, site: str, tenant: str, events: list[dict[str, Any]]) -> None:
    batch = ingest.BatchIn.model_validate(_batch(site, "outbox", None, events[-1]["position"], events))
    ingest.receive(db, ingest.Site(site, tenant), batch)


def _with_version(site: str, secret: str, version: str | None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {site}.{secret}"}
    if version is not None:
        headers[commands.VERSION_HEADER] = version
    return headers


# Row 13: every connector endpoint refuses an incompatible connector, after authentication.
@pytest.mark.parametrize("version", [None, "", "1.0", "v1.0.0", "1.0.0-beta", "0.9.9", "2.0.0", "1" * 40])
def test_incompatible_connector_is_refused_with_426(db: str, version: str | None) -> None:
    site, _, secret = _site(db)
    command = commands.issue(db, site_id=site, kind="ping")
    http = _http(db)
    headers = _with_version(site, secret, version)
    batch = _batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)])

    responses = [
        http.get("/ingest/v1/commands", headers=headers),
        http.post(f"/ingest/v1/commands/{command}/ack", headers=headers, json={"status": "done"}),
        http.get("/ingest/v1/checkpoint?stream=outbox", headers=headers),
        http.post("/ingest/v1/batches", headers=headers, json=batch),
    ]
    assert [r.status_code for r in responses] == [426] * 4
    assert {r.json()["code"] for r in responses} == {"E_CONNECTOR_UPGRADE"}
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id = %s", site) == 0
    unauthenticated = {commands.VERSION_HEADER: version or "0.0.1"}
    assert http.get("/ingest/v1/commands", headers=unauthenticated).status_code == 401


@pytest.mark.parametrize("version", ["1.0.0", "1.0.1", "1.7.0"])
def test_compatible_connector_is_served(db: str, version: str) -> None:
    site, _, secret = _site(db)
    response = _http(db).get("/ingest/v1/commands", headers=_with_version(site, secret, version))
    assert response.status_code == 200, response.text


def test_raising_the_minimum_refuses_older_connectors_of_the_same_major(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(commands, "MIN_CONNECTOR_VERSION", (1, 2, 0))
    assert [commands.compatible(v) for v in ("1.1.9", "1.2.0", "1.10.0", "2.2.0")] == [False, True, True, False]
    assert commands.upgrade_detail("1.1.9") == "connector 1.1.9 is not supported; install 1.2.0 or later"


# Row 14: a refused poll is still a heartbeat, and the status says which version needs replacing.
def test_refused_poll_records_heartbeat_and_version(db: str) -> None:
    site, tenant, secret = _site(db)
    assert _http(db).get("/ingest/v1/commands", headers=_with_version(site, secret, "0.9.9")).status_code == 426
    [status] = commands.site_status(db, tenant, now=datetime.now(UTC))
    assert status["online"] is True and status["connector_version"] == "0.9.9"


# Row 15: offline for a silent or never-seen site; a poll clears it.
def test_offline_raised_and_cleared(db: str) -> None:
    site, _, secret = _site(db)
    alerts.evaluate(db, now=datetime.now(UTC))
    assert set(_open(db, site)) == {"offline"}  # never seen

    _http(db).get("/ingest/v1/commands", headers=_auth(site, secret))
    alerts.evaluate(db, now=datetime.now(UTC))
    assert _open(db, site) == {}
    alerts.evaluate(db, now=_later(commands.ONLINE_WINDOW_SECONDS + 1))
    assert set(_open(db, site)) == {"offline"}


# Row 16: an old connector raises connector_upgrade until a compatible one polls.
def test_connector_upgrade_raised_and_cleared(db: str) -> None:
    site, _, secret = _site(db)
    http = _http(db)
    http.get("/ingest/v1/commands", headers=_with_version(site, secret, "0.9.9"))
    alerts.evaluate(db, now=datetime.now(UTC))
    assert _open(db, site) == {"connector_upgrade": "connector 0.9.9 is not supported; install 1.0.0 or later"}

    http.get("/ingest/v1/commands", headers=_auth(site, secret))
    alerts.evaluate(db, now=datetime.now(UTC))
    assert _open(db, site) == {}


# Row 17: a blocked scheduled sync raises sync_blocked on the tenant's sites, with the recorded error.
def test_sync_blocked_raised_from_last_error_and_cleared(db: str) -> None:
    site, tenant, secret = _site(db)
    _http(db).get("/ingest/v1/commands", headers=_auth(site, secret))
    _receive(db, site, tenant, [_event(site, "outbox", 1)])
    blocked = schedule.run_tenant(db, tenant, MapperRegistry())
    assert blocked.status == "blocked" and blocked.error

    alerts.evaluate(db, now=datetime.now(UTC))
    assert _open(db, site) == {"sync_blocked": blocked.error}
    with psycopg.connect(db) as conn:  # a different failure while still blocked updates the open alert's detail
        conn.execute("UPDATE aisync.sync_checkpoints SET last_error = 'another error' WHERE tenant_id = %s", (tenant,))
    alerts.evaluate(db, now=datetime.now(UTC))
    assert _open(db, site) == {"sync_blocked": "another error"}

    registry = MapperRegistry()
    registry.register(_InvoiceMapper())
    assert schedule.run_tenant(db, tenant, registry).status == "caught_up"
    alerts.evaluate(db, now=datetime.now(UTC))
    assert _open(db, site) == {}


# Row 18: lag counts unapplied records only, and only past the threshold.
def test_sync_lag_raised_past_threshold_for_unapplied_records_only(db: str) -> None:
    site, tenant, _ = _site(db)
    control, control_tenant, _ = _site(db)
    _receive(db, site, tenant, [_event(site, "outbox", 1)])
    _receive(db, control, control_tenant, [_event(control, "outbox", 1, event_type="stream.rebuild")])

    alerts.evaluate(db, now=_later(alerts.LAG_SECONDS - 30))
    assert "sync_lag" not in _open(db, site)
    alerts.evaluate(db, now=_later(alerts.LAG_SECONDS + 1))
    assert "sync_lag" in _open(db, site)
    assert "sync_lag" not in _open(db, control)

    registry = MapperRegistry()
    registry.register(_InvoiceMapper())
    assert schedule.run_tenant(db, tenant, registry).status == "caught_up"
    alerts.evaluate(db, now=_later(alerts.LAG_SECONDS + 1))
    assert "sync_lag" not in _open(db, site)


# Row 19: one log line when raised, one when cleared, none while unchanged; revoked sites clear.
def test_alerts_log_once_and_revoked_sites_clear(db: str, caplog: pytest.LogCaptureFixture) -> None:
    site, tenant, _ = _site(db)
    caplog.set_level(logging.INFO, logger="aisync.sync")

    def mine(message: str) -> list[logging.LogRecord]:
        return [r for r in caplog.records if r.getMessage() == message and getattr(r, "site_id", None) == site]

    now = datetime.now(UTC)
    alerts.evaluate(db, now=now)
    alerts.evaluate(db, now=now)
    [raised] = mine("sync alert raised")
    assert raised.levelno == logging.WARNING
    assert (raised.tenant_id, raised.kind) == (tenant, "offline")  # type: ignore[attr-defined]

    sites.revoke_site(db, site_id=site)
    alerts.evaluate(db, now=now)
    alerts.evaluate(db, now=now)
    assert _open(db, site) == {}
    assert len(mine("sync alert cleared")) == 1


# Row 20: the runtime role manages alert rows, nothing more; status shows version and open alerts.
def test_alert_privileges_and_status(db: str) -> None:
    def can(privilege: str) -> int:
        return _count(db, "SELECT has_table_privilege('aisync_app', 'aisync.sync_alerts', %s)::int", privilege)

    assert [can(p) for p in ("SELECT", "INSERT", "UPDATE", "DELETE")] == [1, 1, 1, 1]
    assert [can(p) for p in ("TRUNCATE", "REFERENCES", "TRIGGER")] == [0, 0, 0]

    seen, tenant, secret = _site(db)
    quiet, _, _ = _site(db, tenant)
    _http(db).get("/ingest/v1/commands", headers=_auth(seen, secret))
    alerts.evaluate(db, now=datetime.now(UTC))
    status = {s["site_id"]: s for s in commands.site_status(db, tenant, now=datetime.now(UTC))}
    assert status[seen]["connector_version"] == "1.0.0" and status[seen]["alerts"] == []
    assert status[quiet]["connector_version"] is None
    assert [a["kind"] for a in status[quiet]["alerts"]] == ["offline"]
    assert status[quiet]["alerts"][0]["since"] is not None
