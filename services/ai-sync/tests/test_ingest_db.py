"""T13c slice 2: the cloud end of the connector, against a REAL PostgreSQL (docs/briefs/T13C.md, slice 2 rows).

Site credentials, authentication, checkpoint continuity, duplicates, limits, no skipped rows under concurrency, and the
hand-off into the T13a sync engine. Synthetic data only.
"""

import hashlib
import json
import threading
import uuid
from pathlib import Path
from typing import Any

import httpx
import psycopg
import pytest

from aisync.sync import ingest, sites
from aisync.sync.contracts import CanonicalRecord, Rejection, SourceEvent
from aisync.sync.engine import PostgresSink, sync_batch
from aisync.sync.registry import MapperRegistry
from tests import test_sync_db
from tests.conftest import FakeBroker, build_app, ok_db_ping

db = test_sync_db.db  # the shared real-database fixture
GOLDEN = Path(__file__).resolve().parents[3] / "connector/tests/Connector.Tests/Contract/batch-v1.json"


def _site(db: str, tenant: str | None = None) -> tuple[str, str, str]:
    site_id, tenant_id = f"site-{uuid.uuid4().hex[:10]}", tenant or f"tenant-{uuid.uuid4().hex[:10]}"
    return site_id, tenant_id, sites.create_site(db, site_id=site_id, tenant_id=tenant_id)


def _event(
    site: str, stream: str, n: int, *, epoch: str = "e1", event_type: str = "posted", **extra: Any
) -> dict[str, Any]:
    entity = "Party" if stream.startswith("ct:") else "SalesInvoice"
    return {
        "event_id": str(uuid.uuid4()),
        "site_id": site,
        "source_epoch": epoch,
        "stream": stream,
        "position": f"p{n}",
        "seq": n,
        "entity_type": entity,
        "entity_id": f"DOC-{n}",
        "event_type": event_type,
        "doc_version": 1,
        "schema_version": 1,
        "occurred_at": "2026-12-19T00:00:00.000Z",
        "payload": {"amount": f"{n}.50"},
        "payload_error": None,
        **extra,
    }


def _batch(
    site: str, stream: str, frm: str | None, to: str, events: list[dict[str, Any]], epoch: str = "e1"
) -> dict[str, Any]:
    return {
        "batch_id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"{site}|{epoch}|{stream}|{frm}|{to}")),
        "site_id": site,
        "source_epoch": epoch,
        "stream": stream,
        "from": frm,
        "to": to,
        "events": events,
    }


def _http(db: str) -> Any:
    """A synchronous facade over the ASGI app (the app is async; tests read better sequentially)."""
    import anyio

    environ = {"APP_ENV": "ci", "VALKEY_BROKER_URL": "redis://:change-me-test@127.0.0.1:1/0", "DATABASE_URL": db}
    app = build_app(environ, FakeBroker(), db_ping=ok_db_ping)

    class Http:
        def request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
            async def go() -> httpx.Response:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://aisync") as c:
                    return await c.request(method, url, **kwargs)

            return anyio.run(go)

        def post(self, url: str, **kwargs: Any) -> httpx.Response:
            return self.request("POST", url, **kwargs)

        def get(self, url: str, **kwargs: Any) -> httpx.Response:
            return self.request("GET", url, **kwargs)

    return Http()


def _auth(site: str, secret: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {site}.{secret}", "X-Connector-Version": "1.0.0"}


def _count(db: str, sql: str, *params: object) -> int:
    with psycopg.connect(db) as conn:
        row = conn.execute(sql, params).fetchone()
    return int(row[0]) if row else 0


# Credentials: shown once, stored only as a hash, rotation and revocation take effect at once.
def test_site_secret_is_shown_once_and_stored_only_as_a_hash(db: str) -> None:
    site, _, secret = _site(db)
    assert len(secret) >= 43
    with psycopg.connect(db) as conn:
        row = conn.execute("SELECT secret_hash FROM aisync.sync_sites WHERE site_id=%s", (site,)).fetchone()
        dump = conn.execute("SELECT row_to_json(s)::text FROM aisync.sync_sites s WHERE site_id=%s", (site,)).fetchone()
    assert row is not None and bytes(row[0]) == hashlib.sha256(secret.encode()).digest()
    assert dump is not None and secret not in dump[0]
    with pytest.raises(sites.SiteExists):
        sites.create_site(db, site_id=site, tenant_id="other")


def test_rotation_and_revocation_take_effect_at_once(db: str) -> None:
    site, _, old = _site(db)
    http = _http(db)
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, old)).status_code == 404
    new = sites.rotate_site(db, site_id=site)
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, old)).status_code == 401
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, new)).status_code == 404
    sites.revoke_site(db, site_id=site)
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, new)).status_code == 401


@pytest.mark.parametrize(
    "header",
    [
        None,
        "Basic abc",
        "Bearer",
        "Bearer nodot",
        "Bearer {site}.wrong-secret",
        "Bearer unknown-site.{secret}",
        "bearer {site}.{secret}x",
    ],
    ids=["missing", "basic", "empty", "no-dot", "wrong-secret", "unknown-site", "tampered"],
)
def test_authentication_failures_are_401_and_indistinguishable(db: str, header: str | None) -> None:
    site, _, secret = _site(db)
    headers = {} if header is None else {"Authorization": header.format(site=site, secret=secret)}
    response = _http(db).post("/ingest/v1/batches", json=_batch(site, "outbox", None, "p1", []), headers=headers)
    assert response.status_code == 401
    body = response.json()
    assert body["code"] == "E_UNAUTHENTICATED" and body["retryable"] is False
    assert site not in response.text and "secret" not in response.text.lower()


def test_a_site_cannot_write_or_read_as_another_site(db: str) -> None:
    a, _, secret_a = _site(db)
    b, _, _ = _site(db)
    http = _http(db)
    response = http.post(
        "/ingest/v1/batches", json=_batch(b, "outbox", None, "p1", [_event(b, "outbox", 1)]), headers=_auth(a, secret_a)
    )
    assert response.status_code == 403 and response.json()["code"] == "E_FORBIDDEN"
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id=%s", b) == 0


def test_tenant_comes_from_the_site_never_from_the_request(db: str) -> None:
    site, tenant, secret = _site(db)
    event = _event(site, "outbox", 1, tenant_id="someone-else")
    batch = {**_batch(site, "outbox", None, "p1", [event]), "tenant_id": "someone-else"}
    assert _http(db).post("/ingest/v1/batches", json=batch, headers=_auth(site, secret)).status_code == 200
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id=%s AND tenant_id=%s", site, tenant) == 1
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE tenant_id='someone-else'") == 0


# Checkpoint continuity and duplicates.
def test_batches_chain_and_the_checkpoint_follows_acknowledgements(db: str) -> None:
    site, _, secret = _site(db)
    http, h = _http(db), _auth(site, secret)
    first = http.post(
        "/ingest/v1/batches",
        json=_batch(site, "outbox", None, "p2", [_event(site, "outbox", 1), _event(site, "outbox", 2)]),
        headers=h,
    )
    assert first.status_code == 200 and first.json() == {"status": "received", "position": "p2", "duplicate": False}
    second = http.post(
        "/ingest/v1/batches", json=_batch(site, "outbox", "p2", "p3", [_event(site, "outbox", 3)]), headers=h
    )
    assert second.status_code == 200
    checkpoint = http.get("/ingest/v1/checkpoint?stream=outbox", headers=h)
    assert checkpoint.json() == {"source_epoch": "e1", "position": "p3"}
    assert http.get("/ingest/v1/checkpoint?stream=ct%3AParty", headers=h).status_code == 404


def test_a_resent_batch_is_acknowledged_again_without_storing_twice(db: str) -> None:
    site, _, secret = _site(db)
    http, h = _http(db), _auth(site, secret)
    batch = _batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)])
    assert http.post("/ingest/v1/batches", json=batch, headers=h).json()["duplicate"] is False
    again = http.post("/ingest/v1/batches", json=batch, headers=h)
    assert again.status_code == 200 and again.json() == {"status": "received", "position": "p1", "duplicate": True}
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id=%s", site) == 1


def test_a_batch_that_does_not_start_at_the_checkpoint_is_refused_and_stores_nothing(db: str) -> None:
    site, _, secret = _site(db)
    http, h = _http(db), _auth(site, secret)
    http.post("/ingest/v1/batches", json=_batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)]), headers=h)
    gap = http.post(
        "/ingest/v1/batches", json=_batch(site, "outbox", "p5", "p6", [_event(site, "outbox", 6)]), headers=h
    )
    assert gap.status_code == 409 and gap.json()["code"] == "E_CHECKPOINT_MISMATCH"
    restart = http.post(
        "/ingest/v1/batches", json=_batch(site, "outbox", None, "p9", [_event(site, "outbox", 9)]), headers=h
    )
    assert restart.status_code == 409  # same epoch: starting over would hide a gap
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id=%s", site) == 1


def test_a_restored_source_may_start_again_only_from_the_beginning(db: str) -> None:
    site, _, secret = _site(db)
    http, h = _http(db), _auth(site, secret)
    http.post("/ingest/v1/batches", json=_batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)]), headers=h)
    resumed = _batch(site, "outbox", "p1", "p2", [_event(site, "outbox", 2, epoch="e2")], epoch="e2")
    assert http.post("/ingest/v1/batches", json=resumed, headers=h).status_code == 409
    fresh = _batch(site, "outbox", None, "p1", [_event(site, "outbox", 1, epoch="e2")], epoch="e2")
    assert http.post("/ingest/v1/batches", json=fresh, headers=h).status_code == 200
    assert http.get("/ingest/v1/checkpoint?stream=outbox", headers=h).json() == {"source_epoch": "e2", "position": "p1"}


# Validation and limits at the trust boundary.
@pytest.mark.parametrize(
    "mutate",
    [
        lambda b: b["events"][0].update(site_id="other-site"),
        lambda b: b["events"][0].update(stream="ct:Party"),
        lambda b: b["events"][0].update(source_epoch="e9"),
        lambda b: b.update(stream="outbox; DROP TABLE x"),
        lambda b: b.update(batch_id="not-a-uuid"),
        lambda b: b["events"][0].update(event_type="POSTED!"),
        lambda b: b["events"][0].update(schema_version=0),
        lambda b: b.update(events=[b["events"][0]] * 5001),
        lambda b: b.update(to="x" * 2049),
    ],
    ids=[
        "event-site",
        "event-stream",
        "event-epoch",
        "stream-name",
        "batch-id",
        "event-type",
        "schema-version",
        "too-many",
        "long-position",
    ],
)
def test_malformed_batches_are_refused_and_store_nothing(db: str, mutate: Any) -> None:
    site, _, secret = _site(db)
    batch = _batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)])
    mutate(batch)
    response = _http(db).post("/ingest/v1/batches", json=batch, headers=_auth(site, secret))
    assert response.status_code == 400
    assert _count(db, "SELECT count(*) FROM aisync.ingest_events WHERE site_id=%s", site) == 0


def test_oversized_and_non_json_bodies_are_refused(db: str) -> None:
    site, _, secret = _site(db)
    http, h = _http(db), _auth(site, secret)
    big = http.post(
        "/ingest/v1/batches",
        content=b"x" * (ingest.MAX_BODY_BYTES + 1),
        headers={**h, "Content-Type": "application/json"},
    )
    assert big.status_code == 413 and big.json()["code"] == "E_TOO_LARGE"
    bad = http.post("/ingest/v1/batches", content=b"{not json", headers={**h, "Content-Type": "application/json"})
    assert bad.status_code == 400


def test_an_oversized_body_without_a_declared_length_is_refused_while_streaming(db: str) -> None:
    site, _, secret = _site(db)
    chunk = b"x" * (1024 * 1024)

    async def body() -> Any:
        for _ in range(ingest.MAX_BODY_BYTES // len(chunk) + 2):
            yield chunk

    headers = {**_auth(site, secret), "Content-Type": "application/json"}
    response = _http(db).post("/ingest/v1/batches", content=body(), headers=headers)
    assert response.status_code == 413


def test_database_down_is_a_retryable_503(db: str) -> None:
    site, _, secret = _site(db)
    http = _http("postgresql://aisync_app:change-me-test@127.0.0.1:1/erp_test")
    response = http.get("/ingest/v1/checkpoint?stream=outbox", headers=_auth(site, secret))
    assert response.status_code == 503 and response.json()["retryable"] is True


# Concurrency: the sync engine reading ingested rows never skips one, even while streams commit out of order.
def test_no_ingested_row_is_ever_skipped_by_a_concurrent_reader(db: str) -> None:
    site, tenant, _ = _site(db)
    streams = ["outbox", "ct:Party", "ct:User", "ct:Grant"]
    per_stream, done = 60, threading.Event()
    seen: set[str] = set()

    def writer(stream: str) -> None:
        previous: str | None = None
        for n in range(per_stream):
            batch = ingest.BatchIn.model_validate(_batch(site, stream, previous, f"p{n}", [_event(site, stream, n)]))
            ingest.receive(db, ingest.Site(site, tenant), batch)
            previous = f"p{n}"

    def reader() -> None:
        source, after = ingest.IngestedSource(db), 0
        while True:
            finished = done.is_set()
            for event in source.fetch(tenant, after, 500):
                assert event.position > after
                after = event.position
                seen.add(event.data["event_id"])  # type: ignore[arg-type]
            if finished:
                return

    threads = [threading.Thread(target=writer, args=(s,)) for s in streams]
    read = threading.Thread(target=reader)
    read.start()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    done.set()
    read.join()
    assert len(seen) == per_stream * len(streams)


def test_a_slow_writer_on_one_stream_never_lets_the_reader_skip_its_rows(db: str) -> None:
    """Deterministic: A has inserted but not committed when B (another stream, same tenant) tries to commit."""
    site, tenant, _ = _site(db)
    paused, release = threading.Event(), threading.Event()
    a = ingest.BatchIn.model_validate(_batch(site, "outbox", None, "p1", [_event(site, "outbox", 1)]))
    b = ingest.BatchIn.model_validate(_batch(site, "ct:Party", None, "p1", [_event(site, "ct:Party", 1)]))

    def hold() -> None:
        paused.set()
        release.wait(10)

    slow = threading.Thread(
        target=ingest.receive, args=(db, ingest.Site(site, tenant), a), kwargs={"before_commit": hold}
    )
    fast = threading.Thread(target=ingest.receive, args=(db, ingest.Site(site, tenant), b))
    slow.start()
    assert paused.wait(10)
    fast.start()
    fast.join(1.0)  # with the per-tenant lock, B waits for A; without it, B commits a higher seq now
    source, after, seen = ingest.IngestedSource(db), 0, []
    for event in source.fetch(tenant, after, 100):
        after = event.position
        seen.append(event.record_key)
    release.set()
    slow.join()
    fast.join()
    seen += [e.record_key for e in source.fetch(tenant, after, 100)]
    assert sorted(seen) == ["DOC-1", "DOC-1"] and len(seen) == 2


# Hand-off into the T13a engine: received events become canonical records; control events never do.
class _InvoiceMapper:
    source = ingest.IngestedSource.source
    schema_version = 1
    mapping_version = "connector-test-v1"

    def map(self, event: SourceEvent) -> CanonicalRecord | Rejection:
        payload = event.data.get("payload") or {}
        return CanonicalRecord(
            entity=event.entity.lower(),
            record_key=event.record_key,
            version=event.version,
            deleted=event.op == "delete",
            fields={"amount": str(payload.get("amount", "0.00")) if isinstance(payload, dict) else "0.00"},
        )


def test_received_events_flow_into_the_sync_engine(db: str) -> None:
    site, tenant, secret = _site(db)
    http, h = _http(db), _auth(site, secret)
    outbox = [_event(site, "outbox", 1), _event(site, "outbox", 2)]
    party = [
        _event(site, "ct:Party", 1, event_type="master.upsert"),
        _event(site, "ct:Party", 2, event_type="stream.rebuild", entity_id=""),
        _event(site, "ct:Party", 3, event_type="master.delete"),
    ]
    assert (
        http.post("/ingest/v1/batches", json=_batch(site, "outbox", None, "p2", outbox), headers=h).status_code == 200
    )
    assert (
        http.post("/ingest/v1/batches", json=_batch(site, "ct:Party", None, "p3", party), headers=h).status_code == 200
    )
    registry = MapperRegistry()
    registry.register(_InvoiceMapper())
    result = sync_batch(db, tenant_id=tenant, adapter=ingest.IngestedSource(db), registry=registry, sink=PostgresSink())
    assert (result.applied, result.processed) == (4, 4)  # the stream.rebuild control event is never a record
    with psycopg.connect(db) as conn:
        rows = conn.execute(
            "SELECT entity, record_key, deleted, fields->>'amount' FROM aisync.sync_records "
            "WHERE tenant_id=%s ORDER BY 1, 2",
            (tenant,),
        ).fetchall()
    assert rows == [
        ("party", "DOC-1", False, "1.50"),
        ("party", "DOC-3", True, "3.50"),
        ("salesinvoice", "DOC-1", False, "1.50"),
        ("salesinvoice", "DOC-2", False, "2.50"),
    ]


# Grants: the runtime role can authenticate sites but never mint or change a credential, and cannot rewrite history.
def test_runtime_role_grants(db: str) -> None:
    def can(table: str, privilege: str) -> bool:
        return _count(db, "SELECT has_table_privilege('aisync_app', %s, %s)::int", f"aisync.{table}", privilege) == 1

    assert can("sync_sites", "SELECT")
    assert not any(can("sync_sites", p) for p in ("INSERT", "UPDATE", "DELETE", "TRUNCATE"))
    assert can("ingest_events", "INSERT") and can("ingest_batches", "INSERT")
    for table in ("ingest_events", "ingest_batches"):
        assert not any(can(table, p) for p in ("UPDATE", "DELETE", "TRUNCATE"))
    assert can("ingest_checkpoints", "UPDATE") and not can("ingest_checkpoints", "DELETE")


# Cross-language contract: the exact JSON the .NET connector produces is accepted by the cloud's model.
def test_the_connector_golden_batch_parses() -> None:
    batch = ingest.BatchIn.model_validate(json.loads(GOLDEN.read_text()))
    assert batch.stream == "ct:Party" and batch.from_ is None and len(batch.events) == 2
    assert batch.events[1].event_type == "master.delete" and batch.events[0].payload == {
        "PartyId": "p-1",
        "Name": "Demo Mills",
        "IsActive": True,
    }
