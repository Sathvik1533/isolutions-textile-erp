"""Paging inside a snapshot and saved grid preferences (T09).

Pages index the snapshot's frozen id list (no skipped or repeated rows), but every row is re-read live: still there,
still in the snapshot's scope and still matching its filters, under the user's current permission and context.
Preferences are per user and report; the manifest has priority (removed columns dropped, switched-off features use
their defaults) and a saved value is never deleted except by its own reset.
"""

from __future__ import annotations

import math
import uuid
from typing import Any

from django.utils import timezone

from core.identity.models import IdentityUser
from core.orgctx.models import ContextSelection
from core.reports import repository, search, service
from core.reports.models import Snapshot

CHUNK = 500  # ids checked per query when looking for the nearest valid current record
MAX_FROZEN = 3
PART_FEATURE = {
    "order": "reorder",
    "widths": "resize",
    "visibility": "hide_show",
    "frozen": "freeze",
    "page_size": "page_size",
}


class StaleSnapshot(Exception):
    pass


def _bad(where: str) -> search.Invalid:
    return search.Invalid(f"invalid request: {where}")


def _uuid(raw: Any) -> uuid.UUID | None:
    try:
        return uuid.UUID(raw) if isinstance(raw, str) else None
    except ValueError:
        return None


def open_snapshot(
    user: IdentityUser, tenant_id: uuid.UUID, session_id: uuid.UUID, sel: ContextSelection, snapshot_id: str
) -> tuple[Snapshot, dict[str, Any]]:
    """The owner's snapshot (same session) and its manifest, re-checked live; shared by page, group and drill."""
    sid = _uuid(snapshot_id)
    snap = repository.load_snapshot(tenant_id, sid, user.pk, session_id) if sid else None
    if snap is None:
        raise service.NotFound
    m = service.visible_manifest(user, tenant_id, snap.report_id)
    scope = (sel.company_id, sel.branch_id, sel.outlet_id, sel.financial_year_id)
    if (
        snap.expires_at <= timezone.now()
        or snap.manifest_version != m["version"]
        or scope != (snap.company_id, snap.branch_id, snap.outlet_id, snap.financial_year_id)
    ):
        raise StaleSnapshot  # the client runs Search again
    return snap, m


def page(
    user: IdentityUser,
    tenant_id: uuid.UUID,
    session_id: uuid.UUID,
    sel: ContextSelection,
    snapshot_id: str,
    raw: Any,
) -> dict[str, Any]:
    snap, m = open_snapshot(user, tenant_id, session_id, sel, snapshot_id)
    if not isinstance(raw, dict) or "page_size" not in raw or len(raw.keys() & {"page", "around"}) != 1:
        raise _bad("body")
    if not raw.keys() <= {"page_size", "page", "around"}:
        raise _bad("body")
    size = search.page_size_of(m, raw["page_size"])
    ids: list[uuid.UUID] = list(snap.row_ids)
    pages = max(1, math.ceil(len(ids) / size))
    where = search.conditions(m, snap.filters)
    columns = [c["id"] for c in m["columns"]]
    current: uuid.UUID | None = None
    if "page" in raw:
        number = raw["page"]
        if type(number) is not int or not 1 <= number <= pages:
            raise _bad("page")
    else:
        around = _uuid(raw["around"])
        if around is None or around not in ids:
            raise _bad("around")
        found = repository.nearest_live(tenant_id, m["data_source"], sel, where, ids, ids.index(around), CHUNK)
        number = 1 if found is None else found // size + 1
        current = None if found is None else ids[found]
    rows = repository.live_rows(
        tenant_id, m["data_source"], sel, where, ids[(number - 1) * size : number * size], columns
    )
    return {
        "snapshot_id": str(snap.pk),
        "page": number,
        "pages": pages,
        "page_size": size,
        "total_rows": len(ids),
        "current_id": str(current) if current else None,
        "summary": snap.summary,
        "rows": [search.row_out(r, columns) for r in rows],
    }


def _defaults(m: dict[str, Any]) -> tuple[list[str], dict[str, Any], dict[str, bool]]:
    return (
        [c["id"] for c in m["columns"]],
        {c["id"]: c["width"] for c in m["columns"]},
        {c["id"]: c["visible"] for c in m["columns"]},
    )


def _visibility(m: dict[str, Any], saved: dict[str, Any]) -> dict[str, bool]:
    _, _, visibility = _defaults(m)
    if m["grid"]["features"]["hide_show"]:
        visibility.update({k: v for k, v in saved.get("visibility", {}).items() if k in visibility})
    return visibility


def effective(m: dict[str, Any], saved: dict[str, Any]) -> dict[str, Any]:
    """What the grid uses now: the manifest first, then the saved parts whose feature is on."""
    features = m["grid"]["features"]
    order, widths, _ = _defaults(m)
    if features["reorder"] and "order" in saved:
        kept = [c for c in saved["order"] if c in widths]
        order = kept + [c for c in order if c not in kept]  # new columns take their default place at the end
    if features["resize"]:
        widths.update({k: v for k, v in saved.get("widths", {}).items() if k in widths})
    visibility = _visibility(m, saved)
    if not any(visibility.values()):
        visibility = _defaults(m)[2]  # saved choices would hide everything after a manifest change
    page_size = saved.get("page_size")
    if not features["page_size"] or page_size not in m["grid"]["page_sizes"]:
        page_size = m["grid"]["page_size"]  # kept in `saved`, restored when available again
    frozen = min(saved.get("frozen", 0), MAX_FROZEN, len(order)) if features["freeze"] else 0
    return {"order": order, "widths": widths, "visibility": visibility, "frozen": frozen, "page_size": page_size}


def _check_part(m: dict[str, Any], part: str, value: Any) -> None:
    columns = [c["id"] for c in m["columns"]]
    if part == "order":
        ok = isinstance(value, list) and len(value) == len(columns) and set(value) == set(columns)
    elif part == "widths":
        ok = isinstance(value, dict) and all(
            k in columns and type(v) is int and 40 <= v <= 600 for k, v in value.items()
        )
    elif part == "visibility":
        ok = isinstance(value, dict) and all(k in columns and isinstance(v, bool) for k, v in value.items())
    elif part == "frozen":
        ok = type(value) is int and 0 <= value <= MAX_FROZEN
    else:
        ok = type(value) is int and value in m["grid"]["page_sizes"]
    if not ok:
        raise _bad(part)


def _view(m: dict[str, Any], saved: dict[str, Any]) -> dict[str, Any]:
    return {"saved": saved, "effective": effective(m, saved), "features": m["grid"]["features"]}


def preferences(user: IdentityUser, tenant_id: uuid.UUID, report_id: str) -> dict[str, Any]:
    m = service.visible_manifest(user, tenant_id, report_id)
    return _view(m, repository.load_preferences(tenant_id, user.pk, m["id"]))


def update_preferences(user: IdentityUser, tenant_id: uuid.UUID, report_id: str, raw: Any) -> dict[str, Any]:
    """Set or reset (null) the named parts only. Changing a part whose feature is off is refused."""
    m = service.visible_manifest(user, tenant_id, report_id)
    if not isinstance(raw, dict) or not raw or not raw.keys() <= PART_FEATURE.keys():
        raise _bad("body")
    for part, value in raw.items():
        if not m["grid"]["features"][PART_FEATURE[part]]:
            raise _bad(part)
        if value is not None:
            _check_part(m, part, value)

    def change(saved: dict[str, Any]) -> dict[str, Any]:
        for part, value in raw.items():
            if value is None:
                saved.pop(part, None)
            else:
                saved[part] = value
        if not any(_visibility(m, saved).values()):
            raise _bad("visibility")  # at least one column stays visible
        return saved

    return _view(m, repository.update_preferences(tenant_id, user.pk, m["id"], change))
