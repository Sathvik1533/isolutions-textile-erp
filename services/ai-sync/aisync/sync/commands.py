"""T14 slice 1: control commands for the connector, their acknowledgements, and site status (docs/briefs/T14.md).

Control and read class only: no command can write to the ERP. Issue and rebuild with the owner credential:

    AISYNC_ADMIN_DATABASE_URL=... python -m aisync.sync.commands issue SITE (ping | source.verify)
    AISYNC_ADMIN_DATABASE_URL=... python -m aisync.sync.commands rebuild SITE STREAM
"""

import json
import os
import re
import sys
import uuid
from datetime import datetime, timedelta
from typing import Any, Literal

import psycopg
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, JsonValue, field_validator

from aisync.sync.ingest import CONNECT_TIMEOUT_SECONDS, STREAM, Site

CONNECTOR_KINDS = ("ping", "source.verify")
MAX_SERVED = 50
MAX_RESULT_BYTES = 8 * 1024
ONLINE_WINDOW_SECONDS = 90  # three 30-second polls
VERSION_HEADER = "X-Connector-Version"
# Oldest connector this cloud accepts. Raise it when the protocol changes; a new MAJOR is a protocol this cloud does
# not know, so it is refused too (T14 slice 2).
MIN_CONNECTOR_VERSION = (1, 0, 0)
_SEMVER = re.compile(r"(\d{1,4})\.(\d{1,4})\.(\d{1,4})", re.ASCII)


class UnknownSite(Exception):
    pass


class CommandNotFound(Exception):
    pass


class AckConflict(Exception):
    """The command was already acknowledged differently."""


class AckIn(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    status: Literal["done", "rejected"]
    detail: str | None = Field(default=None, max_length=200)
    result: dict[str, JsonValue] | None = None

    @field_validator("result")
    @classmethod
    def _small(cls, value: dict[str, JsonValue] | None) -> dict[str, JsonValue] | None:
        if value is not None and len(json.dumps(value).encode()) > MAX_RESULT_BYTES:
            raise ValueError("result is larger than 8 KiB")
        return value


def compatible(version: str | None) -> bool:
    match = _SEMVER.fullmatch(version or "")
    if match is None:
        return False
    parsed = tuple(int(part) for part in match.groups())
    return parsed[0] == MIN_CONNECTOR_VERSION[0] and parsed >= MIN_CONNECTOR_VERSION


def upgrade_detail(version: str | None) -> str:
    wanted = ".".join(map(str, MIN_CONNECTOR_VERSION))
    return f"connector {version or 'without a version'} is not supported; install {wanted} or later"


def _insert(conn: psycopg.Connection[Any], site_id: str, kind: str, args: dict[str, str], status: str) -> uuid.UUID:
    command_id = uuid.uuid4()
    try:
        conn.execute(
            "INSERT INTO aisync.connector_commands (command_id, site_id, kind, args, status, acked_at) "
            "VALUES (%s, %s, %s, %s, %s, CASE WHEN %s = 'pending' THEN NULL ELSE now() END)",
            (command_id, site_id, kind, Jsonb(args), status, status),
        )
    except psycopg.errors.ForeignKeyViolation:
        raise UnknownSite(site_id) from None
    return command_id


def issue(database_url: str, *, site_id: str, kind: str) -> uuid.UUID:
    if kind not in CONNECTOR_KINDS:
        raise ValueError(f"kind must be one of {', '.join(CONNECTOR_KINDS)}")
    with psycopg.connect(database_url) as conn:
        return _insert(conn, site_id, kind, {}, "pending")


def rebuild(database_url: str, *, site_id: str, stream: str) -> uuid.UUID:
    """Clear the stream's cloud checkpoint: the connector's next batch is refused (409), it re-reads the checkpoint
    and starts again from the beginning. Already stored events stay; the engine ignores versions it already has."""
    if not re.fullmatch(STREAM, stream):
        raise ValueError("stream must be outbox or ct:<EntityType>")
    with psycopg.connect(database_url) as conn, conn.transaction():
        command_id = _insert(conn, site_id, "stream.rebuild", {"stream": stream}, "done")
        conn.execute(
            "UPDATE aisync.ingest_checkpoints SET position = NULL, updated_at = now() "
            "WHERE site_id = %s AND stream = %s",
            (site_id, stream),
        )
    return command_id


def heartbeat(database_url: str, site: Site, version: str | None) -> None:
    """Being polled is the site's heartbeat. Recorded before the version check, so a refused connector stays visible."""
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
        conn.execute(
            "INSERT INTO aisync.sync_site_status (site_id, last_seen_at, connector_version) VALUES (%s, now(), %s) "
            "ON CONFLICT (site_id) DO UPDATE "
            "SET last_seen_at = excluded.last_seen_at, connector_version = excluded.connector_version",
            (site.site_id, None if version is None else version[:32]),
        )


def pending(database_url: str, site: Site) -> list[dict[str, Any]]:
    """Commands waiting for this site, oldest first."""
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
        rows = conn.execute(
            "SELECT command_id, kind, args FROM aisync.connector_commands "
            "WHERE site_id = %s AND status = 'pending' AND kind = ANY(%s) ORDER BY created_at, command_id LIMIT %s",
            (site.site_id, list(CONNECTOR_KINDS), MAX_SERVED),
        ).fetchall()
    return [{"command_id": str(c), "kind": k, "args": a} for c, k, a in rows]


def acknowledge(database_url: str, site: Site, command_id: uuid.UUID, ack: AckIn) -> bool:
    """Store the acknowledgement once. Returns True when it repeats one already stored."""
    result = None if ack.result is None else Jsonb(ack.result)
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn, conn.transaction():
        row = conn.execute(
            "SELECT status, detail, result FROM aisync.connector_commands "
            "WHERE command_id = %s AND site_id = %s AND kind = ANY(%s) FOR UPDATE",
            (command_id, site.site_id, list(CONNECTOR_KINDS)),
        ).fetchone()
        if row is None:
            raise CommandNotFound
        if row[0] != "pending":
            if (row[0], row[1], row[2]) == (ack.status, ack.detail, ack.result):
                return True
            raise AckConflict
        conn.execute(
            "UPDATE aisync.connector_commands SET status = %s, detail = %s, result = %s, acked_at = now() "
            "WHERE command_id = %s",
            (ack.status, ack.detail, result, command_id),
        )
    return False


def site_status(database_url: str, tenant_id: str, *, now: datetime) -> list[dict[str, Any]]:
    """Per site of the tenant: when the connector was last seen and with which version, whether it counts as online,
    each stream's checkpoint and the open alerts. For the app's sync status and freshness view (T16, F08)."""
    window = timedelta(seconds=ONLINE_WINDOW_SECONDS)
    with psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
        sites = conn.execute(
            "SELECT s.site_id, st.last_seen_at, st.connector_version FROM aisync.sync_sites s "
            "LEFT JOIN aisync.sync_site_status st USING (site_id) "
            "WHERE s.tenant_id = %s AND s.revoked_at IS NULL ORDER BY s.site_id",
            (tenant_id,),
        ).fetchall()
        streams = conn.execute(
            "SELECT c.site_id, c.stream, c.position, c.updated_at FROM aisync.ingest_checkpoints c "
            "JOIN aisync.sync_sites s USING (site_id) WHERE s.tenant_id = %s ORDER BY c.site_id, c.stream",
            (tenant_id,),
        ).fetchall()
        alerts = conn.execute(
            "SELECT a.site_id, a.kind, a.since, a.detail FROM aisync.sync_alerts a "
            "JOIN aisync.sync_sites s USING (site_id) WHERE s.tenant_id = %s ORDER BY a.site_id, a.kind",
            (tenant_id,),
        ).fetchall()
    return [
        {
            "site_id": site_id,
            "last_seen_at": seen,
            "online": seen is not None and now - seen <= window,
            "connector_version": version,
            "streams": [
                {"stream": stream, "position": position, "updated_at": updated}
                for owner, stream, position, updated in streams
                if owner == site_id
            ],
            "alerts": [
                {"kind": kind, "since": since, "detail": detail}
                for owner, kind, since, detail in alerts
                if owner == site_id
            ],
        }
        for site_id, seen, version in sites
    ]


def main(argv: list[str]) -> int:
    url = os.environ.get("AISYNC_ADMIN_DATABASE_URL", "")
    if not url:
        print("AISYNC_ADMIN_DATABASE_URL is required (the owner credential)", file=sys.stderr)
        return 2
    match argv:
        case ["issue", site_id, kind]:
            print(issue(url, site_id=site_id, kind=kind))
        case ["rebuild", site_id, stream]:
            print(rebuild(url, site_id=site_id, stream=stream))
        case _:
            print("usage: python -m aisync.sync.commands (issue SITE KIND | rebuild SITE STREAM)", file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
