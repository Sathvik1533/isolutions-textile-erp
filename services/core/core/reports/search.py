"""Manual report Search and filter options (T08): strict filters, one vetted query, exact summary, stable snapshot.

Order on every call: live permission (service.visible_manifest), filter validation, query in the selected context,
then the snapshot is stored only if no newer search of the same report and session already was (late responses).
A refused or failed search changes nothing, so the previous result stays (docs/DOMAIN-REPORTING.md).
"""

from __future__ import annotations

import re
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db.models import Q

from core.identity.models import IdentityUser
from core.orgctx.models import ContextSelection
from core.reports import manifest as mf
from core.reports import repository, service
from core.reports.models import Snapshot

MAX_ROWS = 50_000  # shortcut: provisional cap; T18 measures 10 lakh / 1 crore rows and sets the real one
MAX_OPTIONS = 500
TIMEOUT_MS = 5_000
SNAPSHOT_TTL = timedelta(hours=1)
PURGE_BATCH = 100
MAX_LIST, MAX_TEXT = 100, 100
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

Invalid = mf.ManifestError  # same meaning: input that does not fit the manifest; mapped to 400
Superseded, SearchTimeout = repository.Superseded, repository.SearchTimeout


class TooManyRows(Exception):
    pass


def _bad(where: str) -> Invalid:
    return Invalid(f"invalid search: {where}")


def _text(raw: Any, where: str) -> str:
    try:
        return mf._text(raw, where, MAX_TEXT)
    except mf.ManifestError:
        raise _bad(where) from None


def _day(raw: Any, where: str) -> date:
    if not isinstance(raw, str) or not ISO_DATE.fullmatch(raw):
        raise _bad(where)
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise _bad(where) from None


def _quick(name: str, sel: ContextSelection) -> tuple[date, date]:
    today = datetime.now(ZoneInfo(settings.REPORT_TIME_ZONE)).date()
    month_start = today.replace(day=1)
    next_month = (month_start + timedelta(days=32)).replace(day=1)
    if name == "today":
        return today, today
    if name == "yesterday":
        return today - timedelta(days=1), today - timedelta(days=1)
    if name == "this_week":
        monday = today - timedelta(days=today.weekday())
        return monday, monday + timedelta(days=6)
    if name == "this_month":
        return month_start, next_month - timedelta(days=1)
    if name == "last_month":
        end = month_start - timedelta(days=1)
        return end.replace(day=1), end
    year = sel.financial_year  # this_financial_year: the selected year, whatever month it starts in
    return year.start_date, year.end_date


def _value(p: dict[str, Any], raw: Any, sel: ContextSelection) -> Any:
    """One parameter value, validated against its type and resolved (quick ranges become dates)."""
    where, ptype = f"filters.{p['id']}", p["type"]
    if ptype == "date_range":
        if isinstance(raw, str):
            if raw not in mf.QUICK_RANGES:
                raise _bad(where)
            start, end = _quick(raw, sel)
        else:
            if not isinstance(raw, dict) or raw.keys() != {"from", "to"}:
                raise _bad(where)
            start, end = _day(raw["from"], where), _day(raw["to"], where)
            if start > end:
                raise _bad(where)
        return {"from": start.isoformat(), "to": end.isoformat()}
    if raw == "all" and ptype in ("select", "multi_select"):
        return "all"
    if ptype == "multi_select":
        if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_LIST:
            raise _bad(where)
        return list(dict.fromkeys(_text(v, where) for v in raw))
    if ptype == "select":
        return _text(raw, where)
    if not isinstance(raw, str) or len(raw) > MAX_TEXT:  # text
        raise _bad(where)
    return _text(raw.strip(), where) if raw.strip() else None


def _filters(m: dict[str, Any], raw: Any, sel: ContextSelection, *, defaults: bool) -> dict[str, Any]:
    if not isinstance(raw, dict) or not raw.keys() <= {p["id"] for p in m["parameters"]}:
        raise _bad("filters")
    out: dict[str, Any] = {}
    for p in m["parameters"]:
        given = raw.get(p["id"])
        if given is None and defaults:
            given = p["default"]
        out[p["id"]] = None if given is None else _value(p, given, sel)
        if defaults and p["required"] and out[p["id"]] in (None, "all"):
            raise _bad(f"filters.{p['id']}")
    return out


def conditions(m: dict[str, Any], resolved: dict[str, Any], only: set[str] | None = None) -> list[Q]:
    """ORM conditions. Field names come from the registry via the validated manifest; values are bound parameters."""
    out: list[Q] = []
    for p in m["parameters"]:
        v, field = resolved.get(p["id"]), p["filter"]
        if v in (None, "all") or (only is not None and p["id"] not in only):
            continue
        if p["type"] == "date_range":
            out.append(Q(**{f"{field}__gte": v["from"], f"{field}__lte": v["to"]}))
        elif p["type"] == "multi_select":
            out.append(Q(**{f"{field}__in": v}))
        elif p["type"] == "select":
            out.append(Q(**{field: v}))
        else:
            out.append(Q(**{f"{field}__icontains": v}))
    return out


def _json(v: Any) -> Any:
    if isinstance(v, Decimal | uuid.UUID):
        return str(v)
    if isinstance(v, date):
        return v.isoformat()
    return v


def summary_from(
    m: dict[str, Any], count: int, sums: dict[str, Any], mins: dict[str, Any], maxs: dict[str, Any]
) -> list[dict[str, Any]]:
    """The manifest summary from exact aggregates. Averages are sum / count, rounded half-up once to the column's
    scale: never an average of averages (DOMAIN-REPORTING). Shared by Search and groups (T10)."""
    out: list[dict[str, Any]] = []
    for s in m["summary"]:
        op, col = s["op"], s.get("column")
        value: Any
        if op == "count":
            value = count
        elif op in ("sum", "avg"):
            step = Decimal(1).scaleb(-repository.decimal_places(m["data_source"], col))
            total = sums.get(col) or Decimal(0)
            if op == "sum":
                value = total.quantize(step)
            else:
                value = (total / count).quantize(step, ROUND_HALF_UP) if count else None
        else:
            value = (mins if op == "min" else maxs).get(col)
        out.append({**s, "value": _json(value)})
    return out


def summary_columns(m: dict[str, Any]) -> dict[str, list[str]]:
    """Which columns each aggregate is needed for: sums (sum and avg), mins, maxs."""
    pick = {"sums": ("sum", "avg"), "mins": ("min",), "maxs": ("max",)}
    return {k: sorted({s["column"] for s in m["summary"] if s["op"] in ops}) for k, ops in pick.items()}


def _summary(m: dict[str, Any], rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Exact, over every row of the snapshot (never the page)."""
    cols = summary_columns(m)
    return summary_from(
        m,
        len(rows),
        {c: sum((r[c] for r in rows), Decimal(0)) for c in cols["sums"]},
        {c: min((r[c] for r in rows), default=None) for c in cols["mins"]},
        {c: max((r[c] for r in rows), default=None) for c in cols["maxs"]},
    )


def page_size_of(m: dict[str, Any], raw: Any) -> int:
    """An offered page size; only the default when the manifest turns the page-size choice off (T09)."""
    grid = m["grid"]
    offered = grid["page_sizes"] if grid["features"]["page_size"] else [grid["page_size"]]
    if type(raw) is not int or raw not in offered:
        raise _bad("page_size")
    return raw


def row_out(r: dict[str, Any], columns: list[str]) -> dict[str, Any]:
    return {"id": str(r["id"]), **{c: _json(r[c]) for c in columns}}


def _body(raw: Any, m: dict[str, Any]) -> tuple[int, Any, int]:
    if not isinstance(raw, dict) or not {"search_seq", "filters"} <= raw.keys() <= {
        "search_seq",
        "filters",
        "page_size",
    }:
        raise _bad("body")
    seq = raw["search_seq"]
    if type(seq) is not int or not 1 <= seq <= 2**62:
        raise _bad("search_seq")
    page_size = page_size_of(m, raw.get("page_size", m["grid"]["page_size"]))
    return seq, raw["filters"], page_size


def utc(moment: datetime) -> str:
    """The contract's UtcTimestamp: ISO 8601 in UTC ending in Z."""
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def run(
    user: IdentityUser, tenant_id: uuid.UUID, session_id: uuid.UUID, sel: ContextSelection, report_id: str, raw: Any
) -> dict[str, Any]:
    m = service.visible_manifest(user, tenant_id, report_id)
    seq, raw_filters, page_size = _body(raw, m)
    resolved = _filters(m, raw_filters, sel, defaults=True)
    columns = [c["id"] for c in m["columns"]]
    found = repository.search(
        tenant_id,
        m["data_source"],
        sel,
        conditions(m, resolved),
        order_by=[("-" if s["direction"] == "desc" else "") + s["column"] for s in m["grid"]["default_sort"]],
        summary_fields=sorted({s["column"] for s in m["summary"] if "column" in s}),
        page_fields=columns,
        page_size=page_size,
        limit=MAX_ROWS,
        timeout_ms=TIMEOUT_MS,
    )
    if len(found.rows) > MAX_ROWS:
        raise TooManyRows  # never a silent cut: the user narrows the filters
    summary = _summary(m, found.rows)
    context = {
        "company_id": str(sel.company_id),
        "branch_id": str(sel.branch_id),
        "outlet_id": str(sel.outlet_id) if sel.outlet_id else None,
        "financial_year_id": str(sel.financial_year_id),
    }
    snap = Snapshot(
        tenant_id=tenant_id,
        user_id=user.pk,
        session_id=session_id,
        report_id=m["id"],
        manifest_version=m["version"],
        search_seq=seq,
        company_id=sel.company_id,
        branch_id=sel.branch_id,
        outlet_id=sel.outlet_id,
        financial_year_id=sel.financial_year_id,
        filters=resolved,
        row_ids=[r["id"] for r in found.rows],
        summary=summary,
        watermark=found.watermark,
        expires_at=found.watermark + SNAPSHOT_TTL,
    )
    repository.replace_snapshot(snap, purge=PURGE_BATCH)
    return {
        "snapshot_id": str(snap.pk),
        "summary": summary,
        "total_rows": len(found.rows),
        "page_size": page_size,
        "rows": [row_out(r, columns) for r in found.page],
        "report_id": m["id"],
        "manifest_version": m["version"],
        "context": context,
        "filters": resolved,
        "watermark": utc(snap.watermark),
        "expires_at": utc(snap.expires_at),
    }


def options(
    user: IdentityUser, tenant_id: uuid.UUID, sel: ContextSelection, report_id: str, raw: Any
) -> dict[str, Any]:
    """Distinct values for one select or multi-select parameter, narrowed only by the parameters it depends on."""
    m = service.visible_manifest(user, tenant_id, report_id)
    if not isinstance(raw, dict) or raw.keys() != {"parameter", "filters"}:
        raise _bad("body")
    target = next((p for p in m["parameters"] if p["id"] == raw["parameter"]), None)
    if target is None or target["type"] not in ("select", "multi_select"):
        raise _bad("parameter")
    resolved = _filters(m, raw["filters"], sel, defaults=False)
    values = repository.option_values(
        tenant_id,
        m["data_source"],
        sel,
        target["filter"],
        conditions(m, resolved, set(target["depends_on"])),
        MAX_OPTIONS,
    )
    return {"values": [_json(v) for v in values[:MAX_OPTIONS]], "truncated": len(values) > MAX_OPTIONS}
