"""T09 acceptance: paging inside a snapshot, current record, saved grid preferences. Written BEFORE the code.

Source of truth: docs/briefs/T09.md (13 rows). Contract defined here:
  POST  /api/v1/snapshots/{snapshot_id}/page      {"page_size": n, "page": k} | {"page_size": n, "around": row_id}
  GET   /api/v1/reports/{id}/preferences          {"saved", "effective", "features"}
  PATCH /api/v1/reports/{id}/preferences          parts: order, widths, visibility, frozen, page_size (null = reset)
  manifest grid.features (optional)              resize, reorder, hide_show, freeze, page_size (default on)
"""

from __future__ import annotations

import copy
import uuid
from datetime import timedelta
from typing import Any

import pytest

from tests.conftest import problem
from tests.test_report_search import search_manifest, srch  # noqa: F401  (fixture)
from tests.test_reports import rep  # noqa: F401  (fixture)

COLS = ["piece_no", "quality", "design", "colour", "lot", "meters", "received_on"]


@pytest.fixture
def pg(srch: Any) -> Any:  # noqa: F811
    def twelve() -> None:
        for i in range(1, 13):
            srch.piece(f"P{i:03d}", meters=f"{i}.00")

    def page(t: str, snapshot_id: str, **body: Any) -> Any:
        return srch.call(t, "post", f"/api/v1/snapshots/{snapshot_id}/page", body)

    def ok_page(t: str, snapshot_id: str, **body: Any) -> dict[str, Any]:
        r = page(t, snapshot_id, **body)
        assert r.status_code == 200, r.content
        assert r.headers["Cache-Control"] == "no-store"
        out: dict[str, Any] = r.json()
        return out

    def prefs(t: str, body: Any = None, report: str = "stock_pieces") -> Any:
        path = f"/api/v1/reports/{report}/preferences"
        return srch.call(t, "patch", path, body) if body is not None else srch.call(t, "get", path)

    def ok_prefs(t: str, body: Any = None) -> dict[str, Any]:
        r = prefs(t, body)
        assert r.status_code == 200, r.content
        assert r.headers["Cache-Control"] == "no-store"
        out: dict[str, Any] = r.json()
        return out

    def id_of(t: str, snapshot_id: str, piece_no: str) -> str:
        for size, number in ((10, 1), (10, 2)):
            for row in ok_page(t, snapshot_id, page_size=size, page=number)["rows"]:
                if row["piece_no"] == piece_no:
                    return str(row["id"])
        raise AssertionError(piece_no)

    srch.twelve, srch.page, srch.ok_page, srch.prefs, srch.ok_prefs, srch.id_of = (
        twelve,
        page,
        ok_page,
        prefs,
        ok_prefs,
        id_of,
    )
    return srch


def nos(body: dict[str, Any]) -> list[str]:
    return [row["piece_no"] for row in body["rows"]]


# ---------------------------------------------------------------- 1: pages
def test_pages_walk_the_snapshot(pg):
    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, page_size=10)
    p1 = pg.ok_page(t, s["snapshot_id"], page_size=10, page=1)
    assert nos(p1) == [f"P{i:03d}" for i in range(1, 11)]
    assert (p1["page"], p1["pages"], p1["page_size"], p1["total_rows"]) == (1, 2, 10, 12)
    assert p1["summary"] == s["summary"]
    assert p1["summary"][1]["value"] == "78.00"
    assert p1["rows"] == s["rows"]  # page 1 is exactly what Search returned
    p2 = pg.ok_page(t, s["snapshot_id"], page_size=10, page=2)
    assert nos(p2) == ["P011", "P012"]
    assert p2["summary"] == s["summary"]  # paging never changes totals
    whole = pg.ok_page(t, s["snapshot_id"], page_size=25, page=1)
    assert (len(whole["rows"]), whole["pages"]) == (12, 1)


# ---------------------------------------------------------------- 2: live re-check
def test_pages_recheck_rows_live(pg):
    from decimal import Decimal

    from core.reports.models import Piece

    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, {"quality": ["Cotton 60"]}, page_size=10)
    Piece.objects.using(pg.db).filter(piece_no="P002").delete()
    Piece.objects.using(pg.db).filter(piece_no="P003").update(quality="Silk")  # no longer matches the search
    Piece.objects.using(pg.db).filter(piece_no="P004").update(meters=Decimal("99.99"))
    p1 = pg.ok_page(t, s["snapshot_id"], page_size=10, page=1)
    assert nos(p1) == ["P001", "P004", "P005", "P006", "P007", "P008", "P009", "P010"]
    assert p1["rows"][1]["meters"] == "99.99"
    assert p1["total_rows"] == 12  # the snapshot itself does not move
    pg.piece("P000")  # a new matching row is not added until the next Search
    assert nos(pg.ok_page(t, s["snapshot_id"], page_size=25, page=1))[0] == "P001"


# ---------------------------------------------------------------- 3: current record
def test_around_keeps_current_record(pg):
    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, page_size=10)
    current = pg.id_of(t, s["snapshot_id"], "P011")
    at10 = pg.ok_page(t, s["snapshot_id"], page_size=10, around=current)
    assert (at10["page"], at10["current_id"], nos(at10)) == (2, current, ["P011", "P012"])
    at25 = pg.ok_page(t, s["snapshot_id"], page_size=25, around=current)
    assert (at25["page"], at25["current_id"]) == (1, current)
    by_page = pg.ok_page(t, s["snapshot_id"], page_size=10, page=1)
    assert by_page["current_id"] is None  # a plain page request names no current record


# ---------------------------------------------------------------- 4: current record fallback
def test_current_record_falls_back_next_then_previous(pg):
    from core.reports.models import Piece

    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, page_size=10)
    ids = {f"P{i:03d}": pg.id_of(t, s["snapshot_id"], f"P{i:03d}") for i in (4, 5, 6, 11)}
    Piece.objects.using(pg.db).filter(piece_no="P005").delete()
    got = pg.ok_page(t, s["snapshot_id"], page_size=10, around=ids["P005"])
    assert (got["current_id"], got["page"]) == (ids["P006"], 1)
    Piece.objects.using(pg.db).filter(piece_no__in=[f"P{i:03d}" for i in range(6, 13)]).delete()
    got = pg.ok_page(t, s["snapshot_id"], page_size=10, around=ids["P005"])
    assert got["current_id"] == ids["P004"]  # nothing valid after it: the previous one
    got = pg.ok_page(t, s["snapshot_id"], page_size=10, around=ids["P011"])
    assert (got["current_id"], got["page"]) == (ids["P004"], 1)  # previous search crosses pages
    Piece.objects.using(pg.db).all().delete()
    got = pg.ok_page(t, s["snapshot_id"], page_size=10, around=ids["P005"])
    assert (got["current_id"], got["page"], got["rows"]) == (None, 1, [])


# ---------------------------------------------------------------- 5: private and live
def test_page_is_private_and_live(pg):
    from django.core.management import call_command

    from core.identity.models import Grant

    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, page_size=10)
    sid = s["snapshot_id"]
    pg.grant(pg.multi)
    problem(pg.page(pg.ready(pg.multi), sid, page_size=10, page=1), 404, "NOT_FOUND")  # another user
    problem(pg.page(pg.ready(pg.clerk), sid, page_size=10, page=1), 404, "NOT_FOUND")  # same user, other session
    for bad in (str(uuid.uuid4()), "not-a-uuid"):
        problem(pg.page(t, bad, page_size=10, page=1), 404, "NOT_FOUND")
    newer = pg.ok(t, page_size=10)
    problem(pg.page(t, sid, page_size=10, page=1), 404, "NOT_FOUND")  # replaced by the newer Search
    sid = newer["snapshot_id"]
    pg.ok_page(t, sid, page_size=10, page=1)
    Grant.objects.filter(user=pg.clerk, permission="report.stock_pieces.view").delete()
    problem(pg.page(t, sid, page_size=10, page=1), 404, "NOT_FOUND")  # revoked: next request
    pg.grant(pg.clerk)
    pg.ok_page(t, sid, page_size=10, page=1)
    call_command("retire_report", "site-a", "stock_pieces")
    problem(pg.page(t, sid, page_size=10, page=1), 404, "NOT_FOUND")


# ---------------------------------------------------------------- 6: stale
def test_stale_snapshot_is_409(pg):
    from django.utils import timezone

    from core.reports.models import Snapshot

    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, page_size=10)
    Snapshot.objects.using(pg.db).filter(pk=s["snapshot_id"]).update(expires_at=timezone.now() - timedelta(seconds=1))
    r = problem(pg.page(t, s["snapshot_id"], page_size=10, page=1), 409, "STALE_SNAPSHOT")
    assert r["retryable"] is False
    s = pg.ok(t, page_size=10)
    switched = pg.call(t, "put", "/api/v1/context", pg.full(pg.a1, pg.b1, pg.o2, pg.y1[0]))
    assert switched.status_code == 200, switched.content
    problem(pg.page(t, s["snapshot_id"], page_size=10, page=1), 409, "STALE_SNAPSHOT")
    s = pg.ok(t, page_size=10)
    pg.publish(search_manifest(version=2))
    problem(pg.page(t, s["snapshot_id"], page_size=10, page=1), 409, "STALE_SNAPSHOT")


# ---------------------------------------------------------------- 7: invalid page requests
BAD_PAGES: list[tuple[str, dict[str, Any]]] = [
    ("neither page nor around", {"page_size": 10}),
    ("both page and around", {"page_size": 10, "page": 1, "around": "ROW"}),
    ("page zero", {"page_size": 10, "page": 0}),
    ("page past the end", {"page_size": 10, "page": 3}),
    ("page bool", {"page_size": 10, "page": True}),
    ("page size not offered", {"page_size": 50, "page": 1}),
    ("page size missing", {"page": 1}),
    ("around not a uuid", {"page_size": 10, "around": "x"}),
    ("around not in snapshot", {"page_size": 10, "around": "OTHER"}),
    ("unknown key", {"page_size": 10, "page": 1, "cursor": "abc"}),
]


@pytest.mark.parametrize("case", BAD_PAGES, ids=[c[0] for c in BAD_PAGES])
def test_invalid_page_requests(pg, case):
    pg.twelve()
    t = pg.clerk_ready()
    s = pg.ok(t, page_size=10)
    body = copy.deepcopy(case[1])
    if body.get("around") == "ROW":
        body["around"] = s["rows"][0]["id"]
    if body.get("around") == "OTHER":
        body["around"] = str(uuid.uuid4())
    problem(pg.page(t, s["snapshot_id"], **body), 400, "VALIDATION_ERROR")


# ---------------------------------------------------------------- 8: preferences
def test_preferences_save_per_user_and_report(pg):
    t = pg.clerk_ready()
    first = pg.ok_prefs(t)
    assert first == {
        "saved": {},
        "effective": {
            "order": COLS,
            "widths": dict.fromkeys(COLS),
            "visibility": dict.fromkeys(COLS, True),
            "frozen": 0,
            "page_size": 25,
        },
        "features": {"resize": True, "reorder": True, "hide_show": True, "freeze": True, "page_size": True},
    }
    body = pg.ok_prefs(t, {"widths": {"piece_no": 150}, "frozen": 1})
    assert body["saved"] == {"widths": {"piece_no": 150}, "frozen": 1}
    assert body["effective"]["widths"]["piece_no"] == 150
    assert body["effective"]["frozen"] == 1
    body = pg.ok_prefs(t, {"page_size": 10})  # merges: other parts untouched
    assert body["saved"] == {"widths": {"piece_no": 150}, "frozen": 1, "page_size": 10}
    assert pg.ok_prefs(pg.ready(pg.clerk))["saved"] == body["saved"]  # same user, another device session
    pg.grant(pg.multi)
    assert pg.ok_prefs(pg.ready(pg.multi))["saved"] == {}  # private to the user


# ---------------------------------------------------------------- 9: independent resets
def test_preference_resets_are_independent(pg):
    t = pg.clerk_ready()
    everything = {
        "order": list(reversed(COLS)),
        "widths": {"meters": 90},
        "visibility": {"lot": False},
        "frozen": 2,
        "page_size": 10,
    }
    assert pg.ok_prefs(t, everything)["saved"] == everything
    remaining = dict(everything)
    for part in ("widths", "order", "visibility", "frozen", "page_size"):
        body = pg.ok_prefs(t, {part: None})
        del remaining[part]
        assert body["saved"] == remaining
    assert pg.ok_prefs(t)["effective"]["order"] == COLS


# ---------------------------------------------------------------- 10: invalid preferences
BAD_PREFS: list[tuple[str, Any]] = [
    ("empty", {}),
    ("not an object", ["widths"]),
    ("reset all key", {"reset_all": True}),
    ("width unknown column", {"widths": {"nope": 100}}),
    ("width too small", {"widths": {"piece_no": 39}}),
    ("width too large", {"widths": {"piece_no": 601}}),
    ("width bool", {"widths": {"piece_no": True}}),
    ("widths as list", {"widths": [100]}),
    ("order unknown column", {"order": [*COLS[:-1], "nope"]}),
    ("order duplicate", {"order": [*COLS[:-1], COLS[0]]}),
    ("order incomplete", {"order": COLS[:-1]}),
    ("all hidden", {"visibility": dict.fromkeys(COLS, False)}),
    ("visibility not bool", {"visibility": {"lot": "no"}}),
    ("frozen too many", {"frozen": 4}),
    ("frozen negative", {"frozen": -1}),
    ("frozen bool", {"frozen": True}),
    ("page size not offered", {"page_size": 50}),
    ("page size text", {"page_size": "25"}),
]


@pytest.mark.parametrize("case", BAD_PREFS, ids=[c[0] for c in BAD_PREFS])
def test_invalid_preferences(pg, case):
    t = pg.clerk_ready()
    pg.ok_prefs(t, {"frozen": 2})
    problem(pg.prefs(t, case[1]), 400, "VALIDATION_ERROR")
    assert pg.ok_prefs(t)["saved"] == {"frozen": 2}


# ---------------------------------------------------------------- 11: manifest changes
def test_preferences_follow_manifest_changes(pg):
    t = pg.clerk_ready()
    pg.ok_prefs(t, {"order": list(reversed(COLS)), "widths": {"lot": 80}, "visibility": {"colour": False}})
    columns: list[dict[str, Any]] = [{"id": c, "label": c.title()} for c in COLS if c != "lot"]
    columns.append({"id": "shade", "label": "Shade", "width": 90, "visible": False})
    pg.publish(search_manifest(version=2, columns=columns))
    body = pg.ok_prefs(t)
    expected_order = [c for c in reversed(COLS) if c != "lot"] + ["shade"]
    assert body["effective"]["order"] == expected_order  # removed column dropped, new one appended
    assert body["effective"]["widths"] == {**dict.fromkeys(expected_order), "shade": 90}
    assert body["effective"]["visibility"] == {**dict.fromkeys(expected_order, True), "colour": False, "shade": False}
    assert body["saved"]["widths"] == {"lot": 80}  # kept: the column may come back


# ---------------------------------------------------------------- 12: feature switches
def test_feature_off_keeps_saved_value(pg):
    t = pg.clerk_ready()
    pg.ok_prefs(t, {"widths": {"meters": 90}, "page_size": 10})
    off = {
        "page_size": 25,
        "page_sizes": [10, 25],
        "default_sort": [],
        "features": {"resize": False, "page_size": False},
    }
    pg.publish(search_manifest(version=2, grid=off))
    body = pg.ok_prefs(t)
    assert body["features"] == {"resize": False, "reorder": True, "hide_show": True, "freeze": True, "page_size": False}
    assert body["effective"]["widths"]["meters"] is None  # default applies
    assert body["effective"]["page_size"] == 25
    assert body["saved"] == {"widths": {"meters": 90}, "page_size": 10}  # kept untouched
    for change in ({"widths": {"meters": 100}}, {"widths": None}, {"page_size": 10}, {"page_size": None}):
        problem(pg.prefs(t, change), 400, "VALIDATION_ERROR")
    assert pg.ok_prefs(t, {"frozen": 1})["saved"]["frozen"] == 1  # other features still work
    pg.five()
    problem(pg.search(t, page_size=10), 400, "VALIDATION_ERROR")  # page size choice is off: default only
    s = pg.ok(t, page_size=25)
    problem(pg.page(t, s["snapshot_id"], page_size=10, page=1), 400, "VALIDATION_ERROR")
    pg.ok_page(t, s["snapshot_id"], page_size=25, page=1)
    pg.publish(search_manifest(version=3))
    body = pg.ok_prefs(t)
    assert (body["effective"]["widths"]["meters"], body["effective"]["page_size"]) == (90, 10)  # restored


# ---------------------------------------------------------------- 13: access
def test_preferences_and_pages_access(pg):
    pg.publish(search_manifest())
    t = pg.ready(pg.clerk)
    problem(pg.prefs(t), 404, "NOT_FOUND")  # not granted
    problem(pg.prefs(t, {"frozen": 1}), 404, "NOT_FOUND")
    problem(pg.prefs(t, report="no_such_report"), 404, "NOT_FOUND")
    pg.grant(pg.clerk)
    pg.five()
    s = pg.ok(t)
    bare = pg.token(pg.clerk)
    problem(pg.prefs(bare), 403, "CONTEXT_REQUIRED")
    problem(pg.page(bare, s["snapshot_id"], page_size=25, page=1), 403, "CONTEXT_REQUIRED")
    pg.ta.routing_state = "suspended"
    pg.ta.save(update_fields=["routing_state"])
    problem(pg.prefs(t), 503, "TENANT_UNAVAILABLE")
    problem(pg.page(t, s["snapshot_id"], page_size=25, page=1), 503, "TENANT_UNAVAILABLE")


@pytest.mark.parametrize("features", [{"resize": "no"}, {"zoom": True}, ["resize"], {"page_size": 1}])
def test_manifest_feature_switches_are_validated(features):
    from core.reports import manifest as mf

    grid = {"page_size": 25, "page_sizes": [10, 25], "default_sort": [], "features": features}
    with pytest.raises(mf.ManifestError):
        mf.validate(search_manifest(grid=grid))
    grid["features"] = {"freeze": False}
    assert mf.validate(search_manifest(grid=grid))["grid"]["features"] == {
        "resize": True,
        "reorder": True,
        "hide_show": True,
        "freeze": False,
        "page_size": True,
    }
