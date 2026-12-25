"""Synthetic change source. TEMP: serves generated data only; never used in production.

Records are sorted once per company when the source is built. A page is then a binary
search for the cursor plus a slice, so cost does not grow with the size of the whole dataset.
Results are identical to aisync.synthetic.feed.changes_since (checked by tests).
"""

from __future__ import annotations

from bisect import bisect_right
from collections.abc import Sequence

from aisync.synthetic.feed import (
    DEFAULT_PAGE_SIZE,
    SCHEMA_TAG,
    FeedPage,
    FeedError,
    SyntheticRecord,
    decode_cursor,
    encode_cursor,
    validate_tenant_id,
)
from aisync.synthetic.feed import _validate_page_size as validate_page_size


class InMemorySource:
    name = "synthetic"
    schema_version = SCHEMA_TAG

    def __init__(self, records: Sequence[SyntheticRecord]) -> None:
        by_tenant: dict[str, list[SyntheticRecord]] = {}
        for record in records:
            by_tenant.setdefault(record.tenant_id, []).append(record)
        self._keys: dict[str, list[tuple[str, str]]] = {}
        self._rows: dict[str, list[SyntheticRecord]] = {}
        for tenant, rows in by_tenant.items():
            rows.sort(key=lambda r: r.cursor_key())
            self._rows[tenant] = rows
            self._keys[tenant] = [r.cursor_key() for r in rows]

    def changes_since(self, tenant_id: str, cursor: str | None, page_size: int = DEFAULT_PAGE_SIZE) -> FeedPage:
        tenant = validate_tenant_id(tenant_id)
        size = validate_page_size(page_size)
        after = None if cursor is None else decode_cursor(cursor)
        rows = self._rows.get(tenant, [])
        keys = self._keys.get(tenant, [])
        start = 0 if after is None else bisect_right(keys, after)
        page = tuple(rows[start : start + size])
        has_more = start + size < len(rows)
        if page:
            next_cursor: str | None = encode_cursor(page[-1])
        elif cursor is not None:
            next_cursor = str(cursor)
        else:
            next_cursor = None
        return FeedPage(records=page, next_cursor=next_cursor, has_more=has_more)
