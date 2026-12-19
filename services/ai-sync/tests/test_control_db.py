"""T14 slice 1: control commands, acknowledgements and connector status, against a REAL PostgreSQL
(docs/briefs/T14.md rows 1 to 7 and 11). Synthetic data only.
"""

import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psycopg
import pytest

from aisync.sync import commands
from tests import test_sync_db
from tests.test_ingest_db import _auth, _batch, _count, _event, _http, _site

db = test_sync_db.db
GOLDEN = Path(__file__).resolve().parents[3] / "connector/tests/Connector.Tests/Contract/commands-v1.json"


def _poll(http: object, site: str, secret: str) -> list[dict[str, object]]:
    response = http.get("/ingest/v1/commands", headers=_auth(site, secret))  # type: ignore[attr-defined]
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return list(response.json()["commands"])


def _ack(http: object, site: str, secret: str, command_id: object, body: object) -> int:
    response = http.post(  # type: ignore[attr-defined]
        f"/ingest/v1/commands/{command_id}/ack", headers=_auth(site, secret), json=body
    )
    return int(response.status_code)


# Row 1: served to its own site only, oldest first; polling is the heartbeat.
def test_commands_are_served_to_their_site_oldest_first_and_poll_is_a_heartbeat(db: str) -> None:
    site, tenant, secret = _site(db)
    other, _, other_secret = _site(db)
    first = commands.issue(db, site_id=site, kind="ping")
    second = commands.issue(db, site_id=site, kind="source.verify")
    commands.issue(db, site_id=other, kind="ping")
    http = _http(db)

    assert commands.site_status(db, tenant, now=datetime.now(UTC))[0]["last_seen_at"] is None
    served = _poll(http, site, secret)
    assert [c["command_id"] for c in served] == [str(first), str(second)]
    assert [c["kind"] for c in served] == ["ping", "source.verify"] and served[0]["args"] == {}
    assert len(_poll(http, other, other_secret)) == 1
    assert commands.site_status(db, tenant, now=datetime.now(UTC))[0]["last_seen_at"] is not None


# Row 2: acknowledgements are durable, repeatable and scoped to the site.
def test_ack_is_stored_repeatable_and_scoped_to_the_site(db: str) -> None:
    site, _, secret = _site(db)
    other, _, other_secret = _site(db)
    command = commands.issue(db, site_id=site, kind="ping")
    http = _http(db)
    done = {"status": "done", "detail": "pong", "result": {"connector_version": "1.0.0"}}

    assert _ack(http, other, other_secret, command, done) == 404
    assert _ack(http, site, secret, uuid.uuid4(), done) == 404
    assert _ack(http, site, secret, command, done) == 200
    assert _ack(http, site, secret, command, done) == 200  # resent after a lost response
    assert _ack(http, site, secret, command, {"status": "rejected", "detail": "x"}) == 409
    assert _poll(http, site, secret) == []
    with psycopg.connect(db) as conn:
        row = conn.execute(
            "SELECT status, detail, result, acked_at IS NOT NULL FROM aisync.connector_commands WHERE command_id=%s",
            (command,),
        ).fetchone()
    assert row == ("done", "pong", {"connector_version": "1.0.0"}, True)


# Row 3: only allowlisted kinds exist, in code and in the database.
def test_unknown_kinds_cannot_be_issued(db: str) -> None:
    site, _, _ = _site(db)
    for kind in ("sql", "erp.write", "stream.rebuild", "PING"):
        with pytest.raises(ValueError):
            commands.issue(db, site_id=site, kind=kind)
    with pytest.raises(psycopg.errors.CheckViolation), psycopg.connect(db) as conn:
        conn.execute(
            "INSERT INTO aisync.connector_commands (command_id, site_id, kind) VALUES (%s, %s, 'erp.write')",
            (uuid.uuid4(), site),
        )
    with pytest.raises(commands.UnknownSite):
        commands.issue(db, site_id="no-such-site", kind="ping")


# Row 4: credentials required; malformed acknowledgements refused.
@pytest.mark.parametrize(
    "body",
    [
        {"status": "maybe"},
        {"status": "done", "detail": "x" * 201},
        {"status": "done", "result": {"blob": "x" * 9000}},
        {"status": "done", "result": [1, 2]},
        "not json",
    ],
    ids=["status", "detail-too-long", "result-too-large", "result-not-object", "not-json"],
)
def test_malformed_acks_are_refused(db: str, body: object) -> None:
    site, _, secret = _site(db)
    command = commands.issue(db, site_id=site, kind="ping")
    http = _http(db)
    if isinstance(body, str):
        response = http.post(f"/ingest/v1/commands/{command}/ack", headers=_auth(site, secret), content=body)
        assert response.status_code == 400
    else:
        assert _ack(http, site, secret, command, body) == 400
    assert len(_poll(http, site, secret)) == 1  # still pending


def test_poll_and_ack_need_the_site_credential(db: str) -> None:
    site, _, secret = _site(db)
    command = commands.issue(db, site_id=site, kind="ping")
    http = _http(db)
    assert http.get("/ingest/v1/commands").status_code == 401
    assert http.get("/ingest/v1/commands", headers=_auth(site, "wrong")).status_code == 401
    assert _ack(http, site, "wrong", command, {"status": "done"}) == 401
    assert http.post("/ingest/v1/commands/not-a-uuid/ack", headers=_auth(site, secret), json={}).status_code == 404


# Row 5: rebuild clears the cloud checkpoint; the connector's stale batch is refused and a restart is accepted.
def test_rebuild_clears_the_checkpoint_and_is_audited(db: str) -> None:
    site, _, secret = _site(db)
    http = _http(db)
    first = _batch(site, "ct:Party", None, "p1", [_event(site, "ct:Party", 1)])
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=first).status_code == 200

    commands.rebuild(db, site_id=site, stream="ct:Party")
    assert http.get("/ingest/v1/checkpoint?stream=ct:Party", headers=_auth(site, secret)).status_code == 404
    stale = _batch(site, "ct:Party", "p1", "p2", [_event(site, "ct:Party", 2)])
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=stale).status_code == 409
    restart = _batch(site, "ct:Party", None, "s1", [_event(site, "ct:Party", 3)])
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=restart).status_code == 200
    assert (
        _count(
            db,
            "SELECT count(*) FROM aisync.connector_commands WHERE site_id=%s AND kind='stream.rebuild'"
            " AND status='done' AND args->>'stream'='ct:Party'",
            site,
        )
        == 1
    )
    assert _poll(http, site, secret) == []  # audit row, never served to the connector
    with pytest.raises(ValueError):
        commands.rebuild(db, site_id=site, stream="not a stream")
    with pytest.raises(commands.UnknownSite):
        commands.rebuild(db, site_id="no-such-site", stream="outbox")


# Row 6: the runtime role reads commands and fills in acknowledgements, nothing else.
def test_runtime_role_can_only_acknowledge(db: str) -> None:
    def can(privilege: str, column: str | None = None) -> bool:
        args: tuple[str, ...]
        if column is None:
            sql, args = "SELECT has_table_privilege('aisync_app', 'aisync.connector_commands', %s)::int", (privilege,)
        else:
            sql = "SELECT has_column_privilege('aisync_app', 'aisync.connector_commands', %s, %s)::int"
            args = (column, privilege)
        return _count(db, sql, *args) == 1

    assert can("SELECT")
    assert not any(can(p) for p in ("INSERT", "DELETE", "TRUNCATE"))
    assert all(can("UPDATE", c) for c in ("status", "detail", "result", "acked_at"))
    assert not any(can("UPDATE", c) for c in ("command_id", "site_id", "kind", "args", "created_at"))
    assert _count(db, "SELECT has_table_privilege('aisync_app', 'aisync.sync_site_status', 'INSERT')::int") == 1
    assert _count(db, "SELECT has_table_privilege('aisync_app', 'aisync.sync_site_status', 'DELETE')::int") == 0


# Row 7: status per site for the app (T16 shows it).
def test_site_status_reports_online_offline_and_streams(db: str) -> None:
    site, tenant, secret = _site(db)
    quiet, _, _ = _site(db, tenant)
    http = _http(db)
    batch = _batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)])
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=batch).status_code == 200
    _poll(http, site, secret)

    now = datetime.now(UTC)
    status = {s["site_id"]: s for s in commands.site_status(db, tenant, now=now)}
    assert set(status) == {site, quiet}
    assert status[site]["online"] is True and status[quiet]["online"] is False
    assert [(s["stream"], s["position"]) for s in status[site]["streams"]] == [("outbox", "p1")]
    later = commands.site_status(db, tenant, now=now + timedelta(seconds=commands.ONLINE_WINDOW_SECONDS + 1))
    assert all(s["online"] is False for s in later)
    assert commands.site_status(db, "tenant-with-no-sites", now=now) == []


# Row 11: the shared golden parses on this side too.
def test_command_contract_golden_parses(db: str) -> None:
    golden = json.loads(GOLDEN.read_text())
    commands.AckIn.model_validate(golden["ack"])
    assert {c["kind"] for c in golden["poll_response"]["commands"]} == set(commands.CONNECTOR_KINDS)


# Found by the live run: after a rebuild the connector re-reads from the start, so its first batch has the SAME
# deterministic batch id as before. The cloud must move the cleared checkpoint, or the connector resends forever.
def test_resent_first_batch_after_rebuild_moves_the_checkpoint(db: str) -> None:
    site, _, secret = _site(db)
    http = _http(db)
    events = [_event(site, "outbox", 1), _event(site, "outbox", 2)]
    first = _batch(site, "outbox", None, "p2", events)
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=first).status_code == 200

    commands.rebuild(db, site_id=site, stream="outbox")
    again = http.post("/ingest/v1/batches", headers=_auth(site, secret), json=first)
    assert again.status_code == 200 and again.json() == {"status": "received", "position": "p2", "duplicate": True}
    checkpoint = http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, secret))
    assert checkpoint.status_code == 200 and checkpoint.json()["position"] == "p2"
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id=%s", site) == 2  # nothing stored twice

    # An old batch resent later (checkpoint already past it) still leaves the checkpoint alone.
    second = _batch(site, "outbox", "p2", "p3", [_event(site, "outbox", 3)])
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=second).status_code == 200
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=first).json()["duplicate"] is True
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, secret)).json()["position"] == "p3"


def test_a_resent_batch_from_before_a_restore_never_moves_the_new_checkpoint(db: str) -> None:
    site, _, secret = _site(db)
    http = _http(db)
    old = _batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)], epoch="e1")
    new = _batch(site, "outbox", None, "q1", [_event(site, "outbox", 1, epoch="e2")], epoch="e2")
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=old).status_code == 200
    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=new).status_code == 200
    commands.rebuild(db, site_id=site, stream="outbox")

    assert http.post("/ingest/v1/batches", headers=_auth(site, secret), json=old).json()["duplicate"] is True
    # A position from the old database must not become the restored database's checkpoint.
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, secret)).status_code == 404
