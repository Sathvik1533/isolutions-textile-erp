"""TEMP synthetic change feed for the sync pull loop.

Schema tag: TEMP-SYNTHETIC-v1. This module does NOT use the Desktop ERP schema.
It is replaced when the real schema is mapped (T12). All data it produces is
generated; no client data is read or stored.

Pure functions only: no database, no network, no clock except the explicit
`start` argument. Same seed and inputs always produce the same dataset.
"""

from __future__ import annotations

import random
import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

SCHEMA_TAG = "TEMP-SYNTHETIC-v1"
ENTITIES: tuple[str, ...] = ("yarn", "fabric", "roll")

# SHORTCUT: page limits are provisional, upgrade when pagination is measured (NFR N03).
DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 500
MAX_RECORDS_PER_ENTITY = 10_000
MAX_TENANT_ID_LENGTH = 64

# Deletes are tombstones: about 1 in 20 generated records is deleted.
TOMBSTONE_RATE = 0.05

_TENANT_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
_TIMESTAMP_FORMAT = "%Y-%m-%dT%H:%M:%S.%fZ"
_CURSOR_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|"
    r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$"
)


class FeedError(ValueError):
    """Raised for any input the feed refuses. Callers show a plain error, never a guess."""


@dataclass(frozen=True)
class SyntheticRecord:
    tenant_id: str
    entity: str
    record_id: str
    updated_at: str  # UTC, microseconds, trailing Z
    version: int
    deleted: bool
    fields: tuple[tuple[str, str], ...]  # sorted (name, value) pairs; values are text

    def field_map(self) -> dict[str, str]:
        return dict(self.fields)

    def cursor_key(self) -> tuple[str, str]:
        return (self.updated_at, self.record_id)


@dataclass(frozen=True)
class FeedPage:
    records: tuple[SyntheticRecord, ...]
    next_cursor: str | None
    has_more: bool


def validate_tenant_id(tenant_id: object) -> str:
    if not isinstance(tenant_id, str):
        raise FeedError("tenant_id must be a string")
    if len(tenant_id) > MAX_TENANT_ID_LENGTH or not _TENANT_ID_RE.fullmatch(tenant_id):
        raise FeedError("tenant_id has an invalid format")
    return tenant_id


def _validate_start(start: object) -> datetime:
    if not isinstance(start, datetime):
        raise FeedError("start must be a datetime")
    if start.tzinfo is None or start.utcoffset() != timedelta(0):
        raise FeedError("start must be timezone-aware UTC")
    return start


def _format_timestamp(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime(_TIMESTAMP_FORMAT)


def _generated_fields(entity: str, index: int, rng: random.Random) -> dict[str, str]:
    if entity == "yarn":
        count = rng.choice(("20s", "30s", "40s", "60s"))
        weight = f"{rng.randint(1, 500)}.{rng.randint(0, 999):03d}"
        return {"code": f"YRN-{index:05d}", "count": count, "stock_kg": weight}
    if entity == "fabric":
        gsm = str(rng.randint(100, 300))
        width = str(rng.randint(36, 72))
        return {"code": f"FAB-{index:05d}", "gsm": gsm, "width_inch": width}
    # roll: gross weight is always at least the net weight, so the feed never
    # contains a roll that weighs less net than it does gross.
    net = rng.randint(5_000, 40_000) / 1000
    tare = rng.randint(0, 500) / 1000
    net_text = f"{net:.3f}"
    gross_text = f"{net + tare:.3f}"
    return {"code": f"ROL-{index:05d}", "net_kg": net_text, "gross_kg": gross_text}


def generate_dataset(
    seed: int,
    tenant_ids: Sequence[str],
    records_per_entity: int,
    start: datetime,
) -> list[SyntheticRecord]:
    """Deterministic synthetic records for the given tenants."""
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise FeedError("seed must be an integer")
    if isinstance(records_per_entity, bool) or not isinstance(records_per_entity, int):
        raise FeedError("records_per_entity must be an integer")
    if not 1 <= records_per_entity <= MAX_RECORDS_PER_ENTITY:
        raise FeedError(f"records_per_entity must be between 1 and {MAX_RECORDS_PER_ENTITY}")
    if not tenant_ids:
        raise FeedError("at least one tenant_id is required")
    checked_tenants = [validate_tenant_id(t) for t in tenant_ids]
    base = _validate_start(start)

    rng = random.Random(seed)
    records: list[SyntheticRecord] = []
    for tenant in checked_tenants:
        for entity in ENTITIES:
            for index in range(1, records_per_entity + 1):
                record_id = str(uuid.UUID(int=rng.getrandbits(128), version=4))
                offset_minutes = rng.randint(0, 100_000)
                updated = _format_timestamp(base + timedelta(minutes=offset_minutes))
                deleted = rng.random() < TOMBSTONE_RATE
                fields = _generated_fields(entity, index, rng)
                records.append(
                    SyntheticRecord(
                        tenant_id=tenant,
                        entity=entity,
                        record_id=record_id,
                        updated_at=updated,
                        version=1,
                        deleted=deleted,
                        fields=tuple(sorted(fields.items())),
                    )
                )
    return records


def encode_cursor(record: SyntheticRecord) -> str:
    return f"{record.updated_at}|{record.record_id}"


def decode_cursor(cursor: object) -> tuple[str, str]:
    if not isinstance(cursor, str):
        raise FeedError("cursor must be a string")
    match = _CURSOR_RE.fullmatch(cursor)
    if match is None:
        raise FeedError("cursor has an invalid format")
    try:
        datetime.strptime(match.group(1), _TIMESTAMP_FORMAT)
    except ValueError as exc:
        raise FeedError("cursor has an impossible timestamp") from exc
    return (match.group(1), match.group(2))


def _validate_page_size(page_size: object) -> int:
    if isinstance(page_size, bool) or not isinstance(page_size, int):
        raise FeedError("page_size must be an integer")
    if not 1 <= page_size <= MAX_PAGE_SIZE:
        raise FeedError(f"page_size must be between 1 and {MAX_PAGE_SIZE}")
    return page_size


def changes_since(
    records: Sequence[SyntheticRecord],
    tenant_id: object,
    cursor: object = None,
    page_size: object = DEFAULT_PAGE_SIZE,
) -> FeedPage:
    """One page of changes for one tenant, after `cursor`, in (updated_at, record_id) order.

    Tombstones (deleted=True) are included so clients can remove records they hold.
    Records of other tenants are never returned.
    """
    tenant = validate_tenant_id(tenant_id)
    size = _validate_page_size(page_size)
    after = None if cursor is None else decode_cursor(cursor)

    selected = [r for r in records if r.tenant_id == tenant]
    if after is not None:
        selected = [r for r in selected if r.cursor_key() > after]
    selected.sort(key=lambda r: r.cursor_key())

    page = tuple(selected[:size])
    has_more = len(selected) > size
    if page:
        next_cursor: str | None = encode_cursor(page[-1])
    elif cursor is not None:
        next_cursor = str(cursor)
    else:
        next_cursor = None
    return FeedPage(records=page, next_cursor=next_cursor, has_more=has_more)
