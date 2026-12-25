"""Synthetic change source. TEMP: serves generated data only; never used in production."""

from __future__ import annotations

from collections.abc import Sequence

from aisync.synthetic.feed import SCHEMA_TAG, FeedPage, SyntheticRecord, changes_since


class InMemorySource:
    name = "synthetic"
    schema_version = SCHEMA_TAG

    def __init__(self, records: Sequence[SyntheticRecord]) -> None:
        self._records = tuple(records)

    def changes_since(self, tenant_id: str, cursor: str | None, page_size: int) -> FeedPage:
        return changes_since(self._records, tenant_id, cursor, page_size)
