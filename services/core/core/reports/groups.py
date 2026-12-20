"""Grouping, exact group totals, nested piece details and drill over a snapshot (T10, mandatory Mama feature).

Totals come from the database (COUNT, SUM, MIN, MAX over the snapshot's still-valid rows), averages from exact sums
once at the end; the overall summary is built from the same group totals so groups always add up to it. Each inline
piece is one object with its own id and columns: identity is never split into per-attribute lists.
"""

from __future__ import annotations

import base64
import binascii
import json
import math
import uuid
from decimal import Decimal
from typing import Any

from core.identity.models import IdentityUser
from core.orgctx.models import ContextSelection
from core.reports import grid, repository, search

INLINE_MAX = 20  # pieces per group carried inline; bigger groups are drilled page by page
MAX_DIMS = 3
MAX_KEY = 2_000


def _bad(where: str) -> search.Invalid:
    return search.Invalid(f"invalid request: {where}")


def _dims(m: dict[str, Any], raw: Any) -> list[str]:
    if (
        not isinstance(raw, list)
        or not 1 <= len(raw) <= MAX_DIMS
        or len(set(map(str, raw))) != len(raw)
        or not all(isinstance(d, str) and d in m["group_by"] for d in raw)
    ):
        raise _bad("dimensions")  # an empty manifest group_by means grouping is off
    return list(raw)


def _key(values: dict[str, str]) -> str:
    raw = json.dumps(list(values.items()), separators=(",", ":"), ensure_ascii=False).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _unkey(m: dict[str, Any], raw: Any) -> dict[str, str]:
    """A group key back into dimension values, validated like any input (a forged key only filters the user's own
    snapshot inside their own scope)."""
    if not isinstance(raw, str) or not 1 <= len(raw) <= MAX_KEY:
        raise _bad("group_key")
    try:
        pairs = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
    except (binascii.Error, ValueError):
        raise _bad("group_key") from None
    if not isinstance(pairs, list) or not all(isinstance(p, list) and len(p) == 2 for p in pairs):
        raise _bad("group_key")
    dims = _dims(m, [p[0] for p in pairs])
    return {d: search._text(v, "group_key") for d, (_, v) in zip(dims, pairs, strict=True)}


def _paging(raw: Any, keys: set[str], m: dict[str, Any]) -> tuple[int, int]:
    if not isinstance(raw, dict) or raw.keys() != keys:
        raise _bad("body")
    size = search.page_size_of(m, raw["page_size"])
    if type(raw["page"]) is not int or raw["page"] < 1:
        raise _bad("page")
    return size, raw["page"]


def _ordered(rows: list[dict[str, Any]], position: dict[uuid.UUID, int]) -> list[dict[str, Any]]:
    return sorted(rows, key=lambda r: position[r["id"]])


def group(
    user: IdentityUser, tenant_id: uuid.UUID, session_id: uuid.UUID, sel: ContextSelection, snapshot_id: str, raw: Any
) -> dict[str, Any]:
    snap, m = grid.open_snapshot(user, tenant_id, session_id, sel, snapshot_id)
    size, number = _paging(raw, {"dimensions", "page_size", "page"}, m)
    dims = _dims(m, raw["dimensions"])
    ids: list[uuid.UUID] = list(snap.row_ids)
    where = search.conditions(m, snap.filters)
    cols = search.summary_columns(m)
    totals = repository.group_totals(
        tenant_id, m["data_source"], sel, where, ids, dims, **cols, timeout_ms=search.TIMEOUT_MS
    )
    pages = max(1, math.ceil(len(totals) / size))
    if number > pages:
        raise _bad("page")
    overall = search.summary_from(
        m,
        sum(t["row_count"] for t in totals),
        {c: sum((t[f"sum_{c}"] for t in totals), Decimal(0)) for c in cols["sums"]},
        {c: min((t[f"min_{c}"] for t in totals), default=None) for c in cols["mins"]},
        {c: max((t[f"max_{c}"] for t in totals), default=None) for c in cols["maxs"]},
    )
    shown = totals[(number - 1) * size : number * size]
    small = [{d: t[d] for d in dims} for t in shown if t["row_count"] <= INLINE_MAX]
    columns = [c["id"] for c in m["columns"]]
    position = {row_id: i for i, row_id in enumerate(ids)}
    inline: dict[tuple[str, ...], list[dict[str, Any]]] = {}
    for r in _ordered(repository.group_rows(tenant_id, m["data_source"], sel, where, ids, small, columns), position):
        inline.setdefault(tuple(r[d] for d in dims), []).append(search.row_out(r, columns))
    groups = []
    for t in shown:
        values = {d: t[d] for d in dims}
        drill = t["row_count"] > INLINE_MAX
        groups.append(
            {
                "key": _key(values),
                "values": values,
                "count": t["row_count"],
                "summary": search.summary_from(
                    m,
                    t["row_count"],
                    {c: t[f"sum_{c}"] for c in cols["sums"]},
                    {c: t[f"min_{c}"] for c in cols["mins"]},
                    {c: t[f"max_{c}"] for c in cols["maxs"]},
                ),
                "pieces": None if drill else inline.get(tuple(values.values()), []),
                "drill": drill,
            }
        )
    return {
        "snapshot_id": str(snap.pk),
        "dimensions": dims,
        "page": number,
        "pages": pages,
        "page_size": size,
        "total_groups": len(totals),
        "summary": overall,
        "groups": groups,
    }


def drill(
    user: IdentityUser, tenant_id: uuid.UUID, session_id: uuid.UUID, sel: ContextSelection, snapshot_id: str, raw: Any
) -> dict[str, Any]:
    snap, m = grid.open_snapshot(user, tenant_id, session_id, sel, snapshot_id)
    size, number = _paging(raw, {"group_key", "page_size", "page"}, m)
    values = _unkey(m, raw["group_key"])
    ids: list[uuid.UUID] = list(snap.row_ids)
    where = search.conditions(m, snap.filters)
    position = {row_id: i for i, row_id in enumerate(ids)}
    members = [
        r["id"]
        for r in _ordered(repository.group_rows(tenant_id, m["data_source"], sel, where, ids, [values], []), position)
    ]
    pages = max(1, math.ceil(len(members) / size))
    if number > pages:
        raise _bad("page")
    columns = [c["id"] for c in m["columns"]]
    rows = repository.live_rows(
        tenant_id, m["data_source"], sel, where, members[(number - 1) * size : number * size], columns
    )
    return {
        "snapshot_id": str(snap.pk),
        "group": {"key": raw["group_key"], "values": values, "count": len(members)},
        "page": number,
        "pages": pages,
        "page_size": size,
        "rows": [search.row_out(r, columns) for r in rows],
    }
