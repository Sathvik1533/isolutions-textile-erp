"""Synthetic fake ERP source and mappers for T13a tests only (DECISIONS #66). Nothing here is a real ERP table.

The stream is deterministic for a seed and contains inserts, updates, revised documents (higher version),
cancelled documents, deletes, out-of-order (an older version re-sent after a newer one), exact duplicates and a
schema-version bump in which the source renames `amount` to `total`.
"""

import random
import re
from collections.abc import Sequence
from dataclasses import dataclass, field

from aisync.sync.contracts import CanonicalRecord, Rejection, SourceEvent

SOURCE = "fake-erp"


@dataclass
class FakeSource:
    events: dict[str, list[SourceEvent]] = field(default_factory=dict)  # tenant -> events in position order
    source: str = SOURCE

    def fetch(self, tenant_id: str, after: int, limit: int) -> Sequence[SourceEvent]:
        return [e for e in self.events.get(tenant_id, []) if e.position > after][:limit]


def make_stream(seed: int, documents: int = 40) -> list[SourceEvent]:
    rng = random.Random(seed)
    events: list[SourceEvent] = []
    versions: dict[str, int] = {}
    first_amount: dict[str, str] = {}

    def emit(key: str, version: int, op: str, amount: str, status: str, again: bool = False) -> None:
        position = len(events) + 1
        schema = 1 if position <= documents + documents // 3 else 2  # the source upgrades mid-stream
        data = {"doc_no": key, "status": status, ("amount" if schema == 1 else "total"): amount}
        events.append(SourceEvent(position, schema, "invoice", key, version, op, data))  # type: ignore[arg-type]
        if again:  # an exact duplicate delivery at a later position
            events.append(SourceEvent(len(events) + 1, schema, "invoice", key, version, op, data))  # type: ignore[arg-type]

    for n in range(documents):
        key = f"INV-{n:04d}"
        versions[key] = 1
        first_amount[key] = f"{rng.randint(100, 99999)}.{rng.randint(0, 99):02d}"
        emit(key, 1, "upsert", first_amount[key], "open")
    for key in sorted(versions):
        roll = rng.random()
        if roll < 0.3:  # revised document: same record, higher version
            versions[key] += 1
            emit(key, versions[key], "upsert", f"{rng.randint(100, 99999)}.25", "revised", again=rng.random() < 0.5)
        elif roll < 0.45:  # cancelled: the original re-exported with status cancelled
            versions[key] += 1
            emit(key, versions[key], "upsert", "0.00", "cancelled")
        elif roll < 0.55:
            versions[key] += 1
            emit(key, versions[key], "delete", "0.00", "deleted")
    for key in sorted(versions)[::7]:  # out of order: the original version 1 re-sent late, in the current schema
        emit(key, 1, "upsert", first_amount[key], "open")
    return events


def expected_state(events: Sequence[SourceEvent]) -> dict[str, tuple[int, bool]]:
    """Independent oracle: the highest version of each record wins; returns key -> (version, deleted)."""
    state: dict[str, tuple[int, bool]] = {}
    for e in events:
        if e.record_key not in state or e.version > state[e.record_key][0]:
            state[e.record_key] = (e.version, e.op == "delete")
    return state


def expected_records(events: Sequence[SourceEvent], upto: int) -> list[CanonicalRecord]:
    """Independent oracle for reconciliation: the source's mapped state as of position `upto`, sorted by key."""
    mappers = {1: MapperV1(), 2: MapperV2()}
    best: dict[tuple[str, str], CanonicalRecord] = {}
    for event in events:
        if event.position > upto:
            break
        record = mappers[event.schema_version].map(event)
        if isinstance(record, Rejection):
            continue
        current = best.get((record.entity, record.record_key))
        if current is None or record.version > current.version:
            best[(record.entity, record.record_key)] = record
    return [best[key] for key in sorted(best)]


class MapperV1:
    source = SOURCE
    schema_version = 1
    mapping_version = "fake-v1"
    amount_field = "amount"

    def map(self, event: SourceEvent) -> CanonicalRecord | Rejection:
        amount = event.data.get(self.amount_field)
        if not isinstance(amount, str):
            return Rejection(f"missing {self.amount_field}")
        if not re.fullmatch(r"-?[0-9]+\.[0-9]{2}", amount, re.ASCII):
            return Rejection(f"{self.amount_field} is not a decimal string")
        return CanonicalRecord(
            entity=event.entity,
            record_key=event.record_key,
            version=event.version,
            deleted=event.op == "delete",
            fields={"amount": amount, "status": str(event.data.get("status", ""))},
        )


class MapperV2(MapperV1):
    schema_version = 2
    mapping_version = "fake-v2"
    amount_field = "total"
