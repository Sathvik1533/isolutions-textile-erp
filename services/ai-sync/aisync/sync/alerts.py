"""T14 slice 2: site-scoped sync alerts (docs/briefs/T14.md, DESKTOP-SYNC line 15, OBSERVABILITY-RECOVERY alert matrix).

Each beat tick works out which alerts should be open now and reconciles aisync.sync_alerts with that: one row per
(site, kind), a warning when one is raised and an info line when it clears, nothing while it stays the same. The
warning is what an Azure Monitor log alert will match once the notification channel exists (before pilot).
"""

import logging
from datetime import datetime, timedelta
from typing import Any

import psycopg

from aisync.db import DB_CONNECT_TIMEOUT_SECONDS
from aisync.sync import commands
from aisync.sync.ingest import IngestedSource

# shortcut: the matrix proposes p95 > 30 s, which the 30 s schedule cannot show; tighten after the N09 load measurement.
LAG_SECONDS = 120
log = logging.getLogger("aisync.sync")

# Per site: heartbeat, reported version, the tenant's scheduled-sync error and its oldest change not yet applied.
# The oldest change comes from the (tenant_id, seq) index, read forward from the tenant's checkpoint.
_SITES = (
    "SELECT s.site_id, s.tenant_id, s.revoked_at IS NOT NULL, st.last_seen_at, st.connector_version, c.last_error, "
    "(SELECT e.received_at FROM aisync.ingest_events e WHERE e.tenant_id = s.tenant_id "
    "AND e.seq > COALESCE(c.position, 0) AND e.event_type NOT LIKE 'stream.%%' ORDER BY e.seq LIMIT 1) "
    "FROM aisync.sync_sites s LEFT JOIN aisync.sync_site_status st USING (site_id) "
    "LEFT JOIN aisync.sync_checkpoints c ON c.tenant_id = s.tenant_id AND c.source = %s"
)


def _wanted(
    seen: datetime | None, version: str | None, error: str | None, oldest: datetime | None, now: datetime
) -> dict[str, str]:
    found: dict[str, str] = {}
    if seen is None:
        found["offline"] = "the connector has never polled"
    elif now - seen > timedelta(seconds=commands.ONLINE_WINDOW_SECONDS):
        found["offline"] = f"last seen {seen.isoformat(timespec='seconds')}"
    if seen is not None and not commands.compatible(version):
        found["connector_upgrade"] = commands.upgrade_detail(version)
    if error is not None:
        found["sync_blocked"] = error
    if oldest is not None and now - oldest > timedelta(seconds=LAG_SECONDS):
        found["sync_lag"] = f"oldest unapplied change received {oldest.isoformat(timespec='seconds')}"
    return found


def evaluate(database_url: str, *, now: datetime) -> None:
    """Ticks never overlap (the worker runs one task at a time), and the primary key refuses a second open copy."""
    raised: list[dict[str, Any]] = []
    cleared: list[dict[str, Any]] = []
    with psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn, conn.transaction():
        tenant_of: dict[str, str] = {}
        wanted: dict[tuple[str, str], str] = {}
        for site_id, tenant_id, revoked, seen, version, error, oldest in conn.execute(
            _SITES, (IngestedSource.source,)
        ).fetchall():
            tenant_of[site_id] = tenant_id
            if not revoked:
                for kind, detail in _wanted(seen, version, error, oldest, now).items():
                    wanted[(site_id, kind)] = detail
        open_now = {(s, k): d for s, k, d in conn.execute("SELECT site_id, kind, detail FROM aisync.sync_alerts")}
        for site_id, kind in open_now.keys() - wanted.keys():
            conn.execute("DELETE FROM aisync.sync_alerts WHERE site_id = %s AND kind = %s", (site_id, kind))
            cleared.append({"site_id": site_id, "tenant_id": tenant_of.get(site_id), "kind": kind})
        for (site_id, kind), detail in wanted.items():
            if (site_id, kind) not in open_now:
                conn.execute(
                    "INSERT INTO aisync.sync_alerts (site_id, kind, since, detail) VALUES (%s, %s, %s, %s)",
                    (site_id, kind, now, detail),
                )
                raised.append({"site_id": site_id, "tenant_id": tenant_of[site_id], "kind": kind, "detail": detail})
            elif open_now[(site_id, kind)] != detail:
                conn.execute(
                    "UPDATE aisync.sync_alerts SET detail = %s WHERE site_id = %s AND kind = %s",
                    (detail, site_id, kind),
                )
    # Logged only after the commit, so a line always matches a stored change.
    for alert in raised:
        log.warning("sync alert raised", extra=alert)
    for alert in cleared:
        log.info("sync alert cleared", extra=alert)
