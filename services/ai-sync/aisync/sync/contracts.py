"""Versioned synchronization contracts (T13a slice 1, DECISIONS #66). Schema-independent: no real ERP table or column.

A SourceAdapter yields SourceEvents after a watermark; a Mapper (one per source and schema version) turns each into a
CanonicalRecord or a typed Rejection; a Sink applies canonical records idempotently. The real Desktop ERP connector
(T13c) and mapping (T13b) plug in here later without changing the engine.
"""

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal, Protocol

import psycopg

# ASCII only and matched with fullmatch: `\d` accepts regional digits and `$` accepts a trailing newline.
RECORD_KEY = re.compile(r"[A-Za-z0-9_.:/-]{1,128}", re.ASCII)
NAME = re.compile(r"[a-z][a-z0-9_]{0,62}", re.ASCII)


@dataclass(frozen=True)
class SourceEvent:
    position: int  # source watermark, strictly increasing per (tenant, source)
    schema_version: int
    entity: str
    record_key: str
    version: int  # the record's version at the source: a revised document has a higher version
    op: Literal["upsert", "delete"]
    data: Mapping[str, object]


@dataclass(frozen=True)
class CanonicalRecord:
    entity: str
    record_key: str
    version: int
    deleted: bool
    fields: Mapping[str, str]  # money, quantities and dates travel as strings, never floats


@dataclass(frozen=True)
class Rejection:
    reason: str


class SourceAdapter(Protocol):
    source: str

    def fetch(self, tenant_id: str, after: int, limit: int) -> Sequence[SourceEvent]: ...


class Mapper(Protocol):
    source: str
    schema_version: int
    mapping_version: str

    def map(self, event: SourceEvent) -> CanonicalRecord | Rejection: ...


class Sink(Protocol):
    def apply(
        self, conn: psycopg.Connection, tenant_id: str, source: str, mapping_version: str, record: CanonicalRecord
    ) -> bool:
        """Apply inside the caller's transaction; True if it changed state, False for an older or equal version."""
        ...


def validate_record(record: CanonicalRecord) -> str | None:
    """The canonical record schema. Returns the reason a record is invalid, or None."""
    if not isinstance(record.entity, str) or not NAME.fullmatch(record.entity):
        return "entity must be a lowercase name"
    if not isinstance(record.record_key, str) or not RECORD_KEY.fullmatch(record.record_key):
        return "record_key must be 1-128 ASCII letters, digits or _.:/-"
    if not isinstance(record.version, int) or isinstance(record.version, bool) or record.version < 1:
        return "version must be a positive integer"
    if not isinstance(record.deleted, bool):
        return "deleted must be a boolean"
    for name, value in record.fields.items():
        if not isinstance(name, str) or not NAME.fullmatch(name) or not isinstance(value, str):
            return "fields must map lowercase names to strings"
    return None
