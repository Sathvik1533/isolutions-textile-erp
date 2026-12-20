"""Report manifest v1: strict validation shared by publish and read, and the client view (T07, DECISIONS #63).

Unknown keys are refused at every level, so a manifest can never carry SQL or an expression. Every column, filter,
sort, group and summary must exist in the manifest's registered source with a matching type. Pure functions, no I/O.
"""

from __future__ import annotations

import json
import re
from typing import Any

from core.reports.sources import REGISTRY, DataSource

MAX_BYTES = 64 * 1024
REPORT_ID = re.compile(r"^[a-z][a-z0-9_]{2,63}$")
SLUG = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
PERMISSION = re.compile(r"^[a-z][a-z0-9_.:-]{2,99}$")
QUICK_RANGES = frozenset({"today", "yesterday", "this_week", "this_month", "last_month", "this_financial_year"})
PAGE_SIZES = frozenset({10, 25, 50, 100})
OUTPUTS = ("excel", "pdf", "print")
OPS = frozenset({"count", "sum", "avg", "min", "max"})
NUMERIC = frozenset({"decimal", "integer"})
FEATURES = ("resize", "reorder", "hide_show", "freeze", "page_size")  # grid switches, each default on (T09)


class ManifestError(ValueError):
    """The message names the failing field only; it never echoes manifest content."""


def _fail(where: str) -> ManifestError:
    return ManifestError(f"invalid manifest: {where}")


def _obj(raw: Any, where: str, required: set[str], optional: frozenset[str] = frozenset()) -> dict[str, Any]:
    if not isinstance(raw, dict) or not required <= raw.keys() or not raw.keys() <= required | optional:
        raise _fail(where)
    return raw


def _int(raw: Any, where: str, low: int, high: int) -> int:
    if type(raw) is not int or not low <= raw <= high:  # bool is not an int here
        raise _fail(where)
    return raw


def _text(raw: Any, where: str, max_len: int) -> str:
    if not isinstance(raw, str) or not 1 <= len(raw) <= max_len or any(ord(c) < 32 or ord(c) == 127 for c in raw):
        raise _fail(where)
    return raw


def _match(raw: Any, where: str, pattern: re.Pattern[str]) -> str:
    if not isinstance(raw, str) or not pattern.fullmatch(raw):
        raise _fail(where)
    return raw


def _list(raw: Any, where: str, low: int, high: int) -> list[Any]:
    if not isinstance(raw, list) or not low <= len(raw) <= high:
        raise _fail(where)
    return raw


def _unique(values: list[Any], where: str) -> None:
    if len(set(values)) != len(values):
        raise _fail(where)


def _default(ptype: str, raw: Any, where: str) -> Any:
    if raw is None:
        return None
    if ptype == "date_range" and raw in QUICK_RANGES:
        return raw
    if ptype == "multi_select" and (raw == "all" or isinstance(raw, list)):
        return raw if raw == "all" else [_text(v, where, 100) for v in _list(raw, where, 1, 50)]
    if ptype in ("select", "text"):
        return _text(raw, where, 100)
    raise _fail(where)


def _parameters(raw: Any, source: DataSource) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for i, p in enumerate(_list(raw, "parameters", 0, 20)):
        w = f"parameters.{i}"
        _obj(p, w, {"id", "label", "type", "filter"}, frozenset({"required", "default", "depends_on"}))
        pid = _match(p["id"], w + ".id", SLUG)
        ptype = p["type"]
        if source.filters.get(_match(p["filter"], w + ".filter", SLUG)) != ptype:
            raise _fail(w + ".type")  # unknown filter, or a type the source does not offer for it
        required = p.get("required", False)
        if not isinstance(required, bool):
            raise _fail(w + ".required")
        earlier = {q["id"] for q in out}
        deps = _list(p.get("depends_on", []), w + ".depends_on", 0, 5)
        _unique(deps, w + ".depends_on")
        if not all(isinstance(d, str) and d in earlier for d in deps):
            raise _fail(w + ".depends_on")  # only earlier parameters: no cycles, a fixed evaluation order
        out.append(
            {
                "id": pid,
                "label": _text(p["label"], w + ".label", 80),
                "type": ptype,
                "filter": p["filter"],
                "required": required,
                "default": _default(ptype, p.get("default"), w + ".default"),
                "depends_on": deps,
            }
        )
    _unique([p["id"] for p in out], "parameters.id")
    return out


def _columns(raw: Any, source: DataSource) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for i, c in enumerate(_list(raw, "columns", 1, 60)):
        w = f"columns.{i}"
        _obj(c, w, {"id", "label"}, frozenset({"visible", "width"}))
        if c["id"] not in source.columns:
            raise _fail(w + ".id")
        visible = c.get("visible", True)
        if not isinstance(visible, bool):
            raise _fail(w + ".visible")
        width = c.get("width")
        out.append(
            {
                "id": c["id"],
                "label": _text(c["label"], w + ".label", 80),
                "visible": visible,
                "width": None if width is None else _int(width, w + ".width", 40, 600),
            }
        )
    _unique([c["id"] for c in out], "columns.id")
    return out


def _grid(raw: Any, columns: set[str]) -> dict[str, Any]:
    g = _obj(raw, "grid", {"page_size", "page_sizes", "default_sort"}, frozenset({"features"}))
    switches = _obj(g.get("features", {}), "grid.features", set(), frozenset(FEATURES))
    if not all(isinstance(v, bool) for v in switches.values()):
        raise _fail("grid.features")
    sizes = _list(g["page_sizes"], "grid.page_sizes", 1, len(PAGE_SIZES))
    if not all(type(s) is int and s in PAGE_SIZES for s in sizes):
        raise _fail("grid.page_sizes")
    _unique(sizes, "grid.page_sizes")
    if g["page_size"] not in sizes or type(g["page_size"]) is not int:
        raise _fail("grid.page_size")
    sort: list[dict[str, str]] = []
    for i, s in enumerate(_list(g["default_sort"], "grid.default_sort", 0, 3)):
        _obj(s, f"grid.default_sort.{i}", {"column", "direction"})
        if s["column"] not in columns or s["direction"] not in ("asc", "desc"):
            raise _fail(f"grid.default_sort.{i}")
        sort.append({"column": s["column"], "direction": s["direction"]})
    _unique([s["column"] for s in sort], "grid.default_sort")
    return {
        "page_size": g["page_size"],
        "page_sizes": sorted(sizes),
        "default_sort": sort,
        "features": {f: switches.get(f, True) for f in FEATURES},
    }


def _summary(raw: Any, source: DataSource, columns: set[str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for i, s in enumerate(_list(raw, "summary", 0, 10)):
        w = f"summary.{i}"
        _obj(s, w, {"id", "label", "op"}, frozenset({"column"}))
        op = s["op"]
        if op not in OPS:
            raise _fail(w + ".op")
        item = {"id": _match(s["id"], w + ".id", SLUG), "label": _text(s["label"], w + ".label", 80), "op": op}
        if op == "count":
            if "column" in s:
                raise _fail(w + ".column")
        else:
            col = s.get("column")
            if col not in columns or (op in ("sum", "avg") and source.columns[col].type not in NUMERIC):
                raise _fail(w + ".column")
            item["column"] = col
        out.append(item)
    _unique([s["id"] for s in out], "summary.id")
    return out


TOP_REQUIRED = {
    "schema_version",
    "id",
    "version",
    "name",
    "group",
    "permission",
    "data_source",
    "columns",
    "grid",
    "summary",
    "outputs",
}
TOP_OPTIONAL = frozenset({"sort_order", "parameters", "group_by"})


def validate(raw: Any) -> dict[str, Any]:
    """Return the normalized (defaults filled) manifest, or raise ManifestError."""
    try:
        size = len(json.dumps(raw, ensure_ascii=False).encode("utf-8"))
    except (TypeError, ValueError):
        raise _fail("not JSON") from None
    if size > MAX_BYTES:
        raise _fail("too large")
    m = _obj(raw, "top level", TOP_REQUIRED, TOP_OPTIONAL)
    if type(m["schema_version"]) is not int or m["schema_version"] != 1:
        raise _fail("schema_version")
    source = REGISTRY.get(m["data_source"]) if isinstance(m["data_source"], str) else None
    if source is None:
        raise _fail("data_source")
    group = _obj(m["group"], "group", {"id", "name"})
    columns = _columns(m["columns"], source)
    col_ids = {c["id"] for c in columns}
    group_by = _list(m.get("group_by", []), "group_by", 0, 10)
    _unique(group_by, "group_by")
    if not all(g in col_ids and source.columns[g].groupable for g in group_by):
        raise _fail("group_by")
    outputs = _list(m["outputs"], "outputs", 0, len(OUTPUTS))
    _unique(outputs, "outputs")
    if not all(o in OUTPUTS for o in outputs):
        raise _fail("outputs")
    return {
        "schema_version": 1,
        "id": _match(m["id"], "id", REPORT_ID),
        "version": _int(m["version"], "version", 1, 1_000_000),
        "name": _text(m["name"], "name", 120),
        "group": {"id": _match(group["id"], "group.id", SLUG), "name": _text(group["name"], "group.name", 80)},
        "sort_order": _int(m.get("sort_order", 0), "sort_order", 0, 9999),
        "permission": _match(m["permission"], "permission", PERMISSION),
        "data_source": source.name,
        "parameters": _parameters(m.get("parameters", []), source),
        "columns": columns,
        "grid": _grid(m["grid"], col_ids),
        "group_by": list(group_by),
        "summary": _summary(m["summary"], source, col_ids),
        "outputs": list(outputs),
    }


def client_view(m: dict[str, Any]) -> dict[str, Any]:
    """What the app renders from: types and units from the source; no source name, filter name or permission."""
    source = REGISTRY[m["data_source"]]
    return {
        "id": m["id"],
        "version": m["version"],
        "name": m["name"],
        "group": m["group"],
        "parameters": [{k: v for k, v in p.items() if k != "filter"} for p in m["parameters"]],
        "columns": [
            {
                "id": c["id"],
                "label": c["label"],
                "type": source.columns[c["id"]].type,
                "unit": source.columns[c["id"]].unit,
                "visible": c["visible"],
                "width": c["width"],
            }
            for c in m["columns"]
        ],
        "grid": m["grid"],
        "group_by": m["group_by"],
        "summary": m["summary"],
        "outputs": m["outputs"],
    }
