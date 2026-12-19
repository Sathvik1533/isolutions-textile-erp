"""T13c slice 2: the cloud end of the Desktop ERP connector (contract sections 5, 10, 13).

A batch is stored durably and the stream's checkpoint moves in the same transaction; then "received" is returned.
The checkpoint is the connector's only watermark, so a batch must start exactly where the checkpoint is. Stored events
feed the T13a engine through IngestedSource, which is where "applied" happens.
"""

import hashlib
import hmac
import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Self

import psycopg
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator

from aisync.sync.contracts import SourceEvent

MAX_BODY_BYTES = 16 * 1024 * 1024
MAX_EVENTS = 5000
CONNECT_TIMEOUT_SECONDS = 2
SITE_ID = r"^[A-Za-z0-9._-]{1,64}$"
STREAM = r"^(outbox|ct:[A-Za-z][A-Za-z0-9_]{0,63})$"
EPOCH = r"^[A-Za-z0-9-]{1,128}$"
_NO_SITE = hashlib.sha256(b"no such site").digest()  # compared against when the site is unknown, so timing matches


class EventIn(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)  # unknown fields ignored (contract section 14)

    event_id: uuid.UUID
    site_id: str = Field(pattern=SITE_ID)
    source_epoch: str = Field(pattern=EPOCH)
    stream: str = Field(pattern=STREAM)
    position: str = Field(min_length=1, max_length=2048)
    seq: int | None = None
    entity_type: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,63}$")
    entity_id: str = Field(max_length=512)
    event_type: str = Field(pattern=r"^[a-z][a-z._]{0,39}$")
    doc_version: int = Field(ge=-(2**63), le=2**63 - 1)
    schema_version: int = Field(ge=1, le=32767)
    occurred_at: str | None = Field(default=None, max_length=40)
    payload: JsonValue = None
    payload_error: str | None = Field(default=None, max_length=200)


class BatchIn(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True, populate_by_name=True)

    batch_id: uuid.UUID
    site_id: str = Field(pattern=SITE_ID)
    source_epoch: str = Field(pattern=EPOCH)
    stream: str = Field(pattern=STREAM)
    from_: str | None = Field(default=None, alias="from", min_length=1, max_length=2048)
    to: str = Field(min_length=1, max_length=2048)
    events: list[EventIn] = Field(max_length=MAX_EVENTS)

    @model_validator(mode="after")
    def _events_belong_to_the_batch(self) -> Self:
        scope = (self.site_id, self.source_epoch, self.stream)
        if any((e.site_id, e.source_epoch, e.stream) != scope for e in self.events):
            raise ValueError("every event must carry the batch's site, source epoch and stream")
        return self


@dataclass(frozen=True)
class Site:
    site_id: str
    tenant_id: str


@dataclass(frozen=True)
class Received:
    position: str
    duplicate: bool


class CheckpointMismatch(Exception):
    """The batch does not start at the stream's checkpoint: storing it could hide a gap."""


def authenticate(database_url: str, authorization: str | None) -> Site | None:
    scheme, _, token = (authorization or "").partition(" ")
    site_id, dot, secret = token.rpartition(".")
    if scheme.lower() != "bearer" or not dot or not site_id or not secret or len(token) > 256:
        return None
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
        row = conn.execute(
            "SELECT tenant_id, secret_hash FROM aisync.sync_sites WHERE site_id = %s AND revoked_at IS NULL", (site_id,)
        ).fetchone()
    expected = bytes(row[1]) if row else _NO_SITE
    matches = hmac.compare_digest(hashlib.sha256(secret.encode()).digest(), expected)
    return Site(site_id, row[0]) if row is not None and matches else None


def checkpoint(database_url: str, site: Site, stream: str) -> tuple[str, str] | None:
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
        row = conn.execute(
            "SELECT source_epoch, position FROM aisync.ingest_checkpoints "
            "WHERE site_id = %s AND stream = %s AND position IS NOT NULL",
            (site.site_id, stream),
        ).fetchone()
    return None if row is None else (row[0], row[1])


def receive(database_url: str, site: Site, batch: BatchIn, before_commit: Callable[[], None] | None = None) -> Received:
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn, conn.transaction():
        conn.execute("SET LOCAL statement_timeout = '30s'")
        # One writer per tenant at a time, so ingest_events.seq becomes visible in increasing order. Without it, a
        # reader could pass seq 11 while seq 10 is still uncommitted in another stream's transaction, and skip it.
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", ("aisync.ingest:" + site.tenant_id,))
        duplicate = conn.execute(
            "SELECT to_position FROM aisync.ingest_batches WHERE site_id = %s AND batch_id = %s",
            (site.site_id, batch.batch_id),
        ).fetchone()
        if duplicate is not None:
            # Its events are already stored. If it starts exactly at the checkpoint (a rebuild cleared it, and batch
            # ids are deterministic), move the checkpoint on; otherwise the connector would resend it forever.
            conn.execute(
                "UPDATE aisync.ingest_checkpoints SET position = %s, updated_at = now() "
                "WHERE site_id = %s AND stream = %s AND source_epoch = %s AND position IS NOT DISTINCT FROM %s",
                (duplicate[0], site.site_id, batch.stream, batch.source_epoch, batch.from_),
            )
            return Received(duplicate[0], duplicate=True)
        conn.execute(
            "INSERT INTO aisync.ingest_checkpoints (site_id, stream, source_epoch, position) VALUES (%s, %s, %s, NULL) "
            "ON CONFLICT (site_id, stream) DO NOTHING",
            (site.site_id, batch.stream, batch.source_epoch),
        )
        row = conn.execute(
            "SELECT source_epoch, position FROM aisync.ingest_checkpoints "
            "WHERE site_id = %s AND stream = %s FOR UPDATE",
            (site.site_id, batch.stream),
        ).fetchone()
        if row is None:
            raise RuntimeError("checkpoint row vanished inside its own transaction")
        epoch, position = row
        # After a restore (new epoch) the old position means nothing: only a restart from the beginning is accepted.
        expected = position if epoch == batch.source_epoch else None
        if batch.from_ != expected:
            raise CheckpointMismatch
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO aisync.ingest_events (tenant_id, site_id, event_id, batch_id, stream, source_epoch,
                    position, source_seq, entity_type, entity_id, event_type, doc_version, schema_version,
                    occurred_at, payload, payload_error)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (site_id, event_id) DO NOTHING
                """,
                [
                    (
                        site.tenant_id,
                        site.site_id,
                        e.event_id,
                        batch.batch_id,
                        e.stream,
                        e.source_epoch,
                        e.position,
                        e.seq,
                        e.entity_type,
                        e.entity_id,
                        e.event_type,
                        e.doc_version,
                        e.schema_version,
                        e.occurred_at,
                        None if e.payload is None else Jsonb(e.payload),
                        e.payload_error,
                    )
                    for e in batch.events
                ],
            )
        conn.execute(
            "INSERT INTO aisync.ingest_batches (site_id, batch_id, stream, source_epoch, from_position, to_position, "
            "event_count) VALUES (%s, %s, %s, %s, %s, %s, %s)",
            (site.site_id, batch.batch_id, batch.stream, batch.source_epoch, batch.from_, batch.to, len(batch.events)),
        )
        conn.execute(
            "UPDATE aisync.ingest_checkpoints SET source_epoch = %s, position = %s, updated_at = now() "
            "WHERE site_id = %s AND stream = %s",
            (batch.source_epoch, batch.to, site.site_id, batch.stream),
        )
        if before_commit is not None:  # test hook: hold the transaction open, as a slow writer would
            before_commit()
    return Received(batch.to, duplicate=False)


class IngestedSource:
    """A T13a SourceAdapter over received events, in arrival order. Control events (stream.*) are not records: they
    stay in ingest_events for the rebuild workflow (T13a slice 3)."""

    source = "erp-connector"

    def __init__(self, database_url: str) -> None:
        self.database_url = database_url

    def fetch(self, tenant_id: str, after: int, limit: int) -> Sequence[SourceEvent]:
        with psycopg.connect(self.database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
            rows = conn.execute(
                """
                SELECT seq, schema_version, entity_type, entity_id, doc_version, event_type, event_id, payload
                FROM aisync.ingest_events
                WHERE tenant_id = %s AND seq > %s AND event_type NOT LIKE 'stream.%%'
                ORDER BY seq LIMIT %s
                """,
                (tenant_id, after, limit),
            ).fetchall()
        return [
            SourceEvent(
                position=seq,
                schema_version=schema,
                entity=entity,
                record_key=key,
                version=version,
                op="delete" if event_type == "master.delete" else "upsert",
                data={"event_id": str(event_id), "event_type": event_type, "payload": payload},
            )
            for seq, schema, entity, key, version, event_type, event_id, payload in rows
        ]
