"""T10 acceptance: grouping, exact group totals, nested piece details and drill. Written BEFORE the implementation.

Source of truth: docs/briefs/T10.md (9 rows). Contract defined here:
  POST /api/v1/snapshots/{id}/group  {"dimensions": [...], "page_size": n, "page": k}
  POST /api/v1/snapshots/{id}/drill  {"group_key": key, "page_size": n, "page": k}
"""

from __future__ import annotations

from typing import Any

import pytest

from tests.conftest import problem
from tests.test_report_paging import pg  # noqa: F401  (fixture)
from tests.test_report_search import search_manifest, srch  # noqa: F401  (fixture)
from tests.test_reports import rep  # noqa: F401  (fixture)

GROUP_BY = ["quality", "design", "colour", "lot"]


@pytest.fixture
def grp(pg: Any) -> Any:  # noqa: F811
    def ready() -> str:
        pg.grant(pg.clerk)
        pg.publish(search_manifest(group_by=GROUP_BY))
        return str(pg.ready(pg.clerk))

    def group(t: str, sid: str, dimensions: Any, **body: Any) -> Any:
        payload = {"dimensions": dimensions, "page_size": 10, "page": 1}
        payload.update(body)
        return pg.call(t, "post", f"/api/v1/snapshots/{sid}/group", payload)

    def ok_group(t: str, sid: str, dimensions: Any, **body: Any) -> dict[str, Any]:
        r = group(t, sid, dimensions, **body)
        assert r.status_code == 200, r.content
        assert r.headers["Cache-Control"] == "no-store"
        out: dict[str, Any] = r.json()
        return out

    def drill(t: str, sid: str, key: Any, **body: Any) -> Any:
        payload = {"group_key": key, "page_size": 10, "page": 1}
        payload.update(body)
        return pg.call(t, "post", f"/api/v1/snapshots/{sid}/drill", payload)

    def ok_drill(t: str, sid: str, key: Any, **body: Any) -> dict[str, Any]:
        r = drill(t, sid, key, **body)
        assert r.status_code == 200, r.content
        out: dict[str, Any] = r.json()
        return out

    pg.ready_groups, pg.group, pg.ok_group, pg.drill, pg.ok_drill = ready, group, ok_group, drill, ok_drill
    return pg


def values(body: dict[str, Any]) -> list[dict[str, str]]:
    return [g["values"] for g in body["groups"]]


def summary_values(item: dict[str, Any]) -> list[Any]:
    return [s["value"] for s in item["summary"]]


def seven(grp: Any) -> None:
    for no in ("P001", "P002", "P003", "P004"):
        grp.piece(no, quality="Cotton 60", design="D101", meters="10.00")
    for no in ("P005", "P006"):
        grp.piece(no, quality="Cotton 60", design="D102", meters="20.00")
    grp.piece("P007", quality="Rayon 40", design="D101", meters="30.00")


# ---------------------------------------------------------------- 1: the 5-piece fixture
def test_five_piece_fixture_grouped_by_lot(grp):
    grp.five()
    t = grp.ready_groups()
    s = grp.ok(t)
    body = grp.ok_group(t, s["snapshot_id"], ["lot"])
    assert body["dimensions"] == ["lot"]
    assert values(body) == [{"lot": "007"}, {"lot": "010"}, {"lot": "011"}]
    assert [g["count"] for g in body["groups"]] == [2, 2, 1]
    assert [summary_values(g) for g in body["groups"]] == [
        [2, "204.00", "102.00", "102.50"],
        [2, "210.00", "105.00", "109.00"],
        [1, "120.25", "120.25", "120.25"],
    ]
    assert summary_values(body) == [5, "534.25", "106.85", "120.25"]  # never the mean of group averages (109.08)
    assert body["summary"][1] == {
        "id": "total_m",
        "label": "Total meters",
        "op": "sum",
        "column": "meters",
        "value": "534.25",
    }
    first = body["groups"][0]
    assert first["drill"] is False
    pieces = [{k: v for k, v in p.items() if k != "id"} for p in first["pieces"]]
    assert pieces == [  # each piece keeps its own identity: never separate lists of qualities and colours
        {
            "piece_no": "P001",
            "quality": "Cotton 60",
            "design": "D101",
            "colour": "Red",
            "lot": "007",
            "meters": "101.50",
            "received_on": "2025-06-01",
        },
        {
            "piece_no": "P002",
            "quality": "Rayon 40",
            "design": "D102",
            "colour": "Blue",
            "lot": "007",
            "meters": "102.50",
            "received_on": "2025-06-02",
        },
    ]
    assert {p["id"] for p in first["pieces"]} <= {r["id"] for r in s["rows"]}
    assert (body["total_groups"], body["page"], body["pages"]) == (3, 1, 1)


# ---------------------------------------------------------------- 2: two dimensions
def test_group_by_two_dimensions(grp):
    seven(grp)
    t = grp.ready_groups()
    s = grp.ok(t)
    body = grp.ok_group(t, s["snapshot_id"], ["quality", "design"])
    assert values(body) == [
        {"quality": "Cotton 60", "design": "D101"},
        {"quality": "Cotton 60", "design": "D102"},
        {"quality": "Rayon 40", "design": "D101"},
    ]
    assert [summary_values(g)[:2] for g in body["groups"]] == [[4, "40.00"], [2, "40.00"], [1, "30.00"]]
    assert summary_values(body)[:2] == [7, "110.00"]


# ---------------------------------------------------------------- 3: inline limit
def test_large_groups_use_drill(grp, monkeypatch):
    from core.reports import groups

    seven(grp)
    t = grp.ready_groups()
    s = grp.ok(t)
    monkeypatch.setattr(groups, "INLINE_MAX", 2)
    body = grp.ok_group(t, s["snapshot_id"], ["quality", "design"])
    big, pair, single = body["groups"]
    assert (big["pieces"], big["drill"]) == (None, True)
    assert pair["drill"] is False and [p["piece_no"] for p in pair["pieces"]] == ["P005", "P006"]
    assert single["drill"] is False and len(single["pieces"]) == 1


# ---------------------------------------------------------------- 4: drill
def test_drill_pages_group_pieces(grp):
    seven(grp)
    t = grp.ready_groups()
    s = grp.ok(t)
    sid = s["snapshot_id"]
    body = grp.ok_group(t, sid, ["quality", "design"])
    key = body["groups"][0]["key"]
    assert grp.ok_group(t, sid, ["quality", "design"])["groups"][0]["key"] == key  # stable
    got = grp.ok_drill(t, sid, key)
    assert [r["piece_no"] for r in got["rows"]] == ["P001", "P002", "P003", "P004"]
    assert got["rows"] == body["groups"][0]["pieces"]  # drill and inline pieces are the same objects
    assert got["group"] == {"key": key, "values": {"quality": "Cotton 60", "design": "D101"}, "count": 4}
    assert (got["page"], got["pages"], got["page_size"]) == (1, 1, 10)
    problem(grp.drill(t, sid, key, page=2), 400, "VALIDATION_ERROR")


def test_group_pieces_follow_snapshot_order_not_storage_order(grp):
    for no in ("P004", "P003", "P002", "P001"):  # stored newest-first; the snapshot sorts by piece_no
        grp.piece(no)
    t = grp.ready_groups()
    sid = grp.ok(t)["snapshot_id"]
    body = grp.ok_group(t, sid, ["lot"])
    want = ["P001", "P002", "P003", "P004"]
    assert [p["piece_no"] for p in body["groups"][0]["pieces"]] == want
    assert [r["piece_no"] for r in grp.ok_drill(t, sid, body["groups"][0]["key"])["rows"]] == want


# ---------------------------------------------------------------- 5: live re-check
def test_groups_recheck_rows_live(grp):
    from core.reports.models import Piece

    grp.five()
    t = grp.ready_groups()
    s = grp.ok(t, {"quality": ["Cotton 60", "Rayon 40", "Cotton 80", "Polyester", "Linen"]})
    Piece.objects.using(grp.db).filter(piece_no="P002").delete()
    Piece.objects.using(grp.db).filter(piece_no="P003").update(quality="Silk")  # no longer matches the search
    grp.piece("P999", lot="007", quality="Cotton 60")  # matches, but arrived after the Search: not in the snapshot
    body = grp.ok_group(t, s["snapshot_id"], ["lot"])
    assert [summary_values(g)[:2] for g in body["groups"]] == [[1, "101.50"], [1, "109.00"], [1, "120.25"]]
    assert summary_values(body) == [3, "330.75", "110.25", "120.25"]  # still adds up
    key = body["groups"][2]["key"]
    Piece.objects.using(grp.db).filter(piece_no="P005").delete()
    assert values(grp.ok_group(t, s["snapshot_id"], ["lot"])) == [{"lot": "007"}, {"lot": "010"}]
    gone = grp.ok_drill(t, s["snapshot_id"], key)
    assert (gone["group"]["count"], gone["rows"]) == (0, [])


# ---------------------------------------------------------------- 6: paging groups
def test_groups_are_paged(grp):
    for i in range(1, 13):
        grp.piece(f"P{i:03d}", colour=f"C{i:02d}", meters="1.00")
    t = grp.ready_groups()
    s = grp.ok(t)
    p1 = grp.ok_group(t, s["snapshot_id"], ["colour"])
    assert (len(p1["groups"]), p1["pages"], p1["total_groups"]) == (10, 2, 12)
    p2 = grp.ok_group(t, s["snapshot_id"], ["colour"], page=2)
    assert values(p2) == [{"colour": "C11"}, {"colour": "C12"}]
    assert summary_values(p2)[:2] == [12, "12.00"]  # every group, not just this page


# ---------------------------------------------------------------- 7: invalid requests
BAD_GROUPS: list[tuple[str, dict[str, Any]]] = [
    ("no dimensions", {"dimensions": []}),
    ("dimensions not a list", {"dimensions": "lot"}),
    ("unknown dimension", {"dimensions": ["nope"]}),
    ("not a grouping column", {"dimensions": ["meters"]}),
    ("duplicate dimension", {"dimensions": ["lot", "lot"]}),
    ("four dimensions", {"dimensions": GROUP_BY}),
    ("page past the end", {"page": 2}),
    ("page bool", {"page": True}),
    ("page size not offered", {"page_size": 50}),
    ("unknown key", {"sql": "x"}),
]


@pytest.mark.parametrize("case", BAD_GROUPS, ids=[c[0] for c in BAD_GROUPS])
def test_invalid_group_requests(grp, case):
    grp.five()
    t = grp.ready_groups()
    s = grp.ok(t)
    body = {"dimensions": ["lot"], "page_size": 10, "page": 1}
    body.update(case[1])
    problem(grp.call(t, "post", f"/api/v1/snapshots/{s['snapshot_id']}/group", body), 400, "VALIDATION_ERROR")


BAD_DRILLS: list[tuple[str, dict[str, Any]]] = [
    ("empty key", {"group_key": ""}),
    ("garbage key", {"group_key": "!!!not-a-key"}),
    ("key not text", {"group_key": 5}),
    ("missing page", {"page": None}),
    ("page past the end", {"page": 2}),
    ("unknown key", {"dimensions": ["lot"]}),
    ("forged key, not a grouping column", {"group_key": "FORGE:meters=1"}),
    ("forged key, value not text", {"group_key": "FORGE:lot=5"}),
    ("forged key, repeated dimension", {"group_key": "FORGE:lot=007,lot=010"}),
]


def forge(spec: str) -> str:
    """White-box: build a key in the server's format to prove decoded keys are validated like any input."""
    import base64
    import json

    pairs = [
        [d, int(v) if v.isdigit() and not v.startswith("0") else v] for d, v in (p.split("=") for p in spec.split(","))
    ]
    return base64.urlsafe_b64encode(json.dumps(pairs).encode()).decode().rstrip("=")


@pytest.mark.parametrize("case", BAD_DRILLS, ids=[c[0] for c in BAD_DRILLS])
def test_invalid_drill_requests(grp, case):
    grp.five()
    t = grp.ready_groups()
    s = grp.ok(t)
    key = grp.ok_group(t, s["snapshot_id"], ["lot"])["groups"][0]["key"]
    body = {"group_key": key, "page_size": 10, "page": 1}
    body.update(case[1])
    body = {k: v for k, v in body.items() if v is not None}
    if isinstance(body["group_key"], str) and body["group_key"].startswith("FORGE:"):
        body["group_key"] = forge(body["group_key"][6:])
    problem(grp.call(t, "post", f"/api/v1/snapshots/{s['snapshot_id']}/drill", body), 400, "VALIDATION_ERROR")


# ---------------------------------------------------------------- 8: access
def test_group_and_drill_access(grp):
    from core.identity.models import Grant

    grp.five()
    t = grp.ready_groups()
    s = grp.ok(t)
    sid = s["snapshot_id"]
    key = grp.ok_group(t, sid, ["lot"])["groups"][0]["key"]
    other = grp.ready(grp.clerk)  # same user, another device session
    problem(grp.group(other, sid, ["lot"]), 404, "NOT_FOUND")
    problem(grp.drill(other, sid, key), 404, "NOT_FOUND")
    Grant.objects.filter(user=grp.clerk, permission="report.stock_pieces.view").delete()
    problem(grp.group(t, sid, ["lot"]), 404, "NOT_FOUND")
    problem(grp.drill(t, sid, key), 404, "NOT_FOUND")
    grp.grant(grp.clerk)
    bare = grp.token(grp.clerk)
    problem(grp.group(bare, sid, ["lot"]), 403, "CONTEXT_REQUIRED")
    grp.publish(search_manifest(version=2, group_by=[]))
    problem(grp.group(t, sid, ["lot"]), 409, "STALE_SNAPSHOT")
    problem(grp.drill(t, sid, key), 409, "STALE_SNAPSHOT")
    off = grp.ok(t)
    problem(grp.group(t, off["snapshot_id"], ["lot"]), 400, "VALIDATION_ERROR")  # grouping is off for this report
    grp.ta.routing_state = "suspended"
    grp.ta.save(update_fields=["routing_state"])
    problem(grp.group(t, off["snapshot_id"], ["lot"]), 503, "TENANT_UNAVAILABLE")


# ---------------------------------------------------------------- 9: deadline
def test_group_timeout_is_503(grp, monkeypatch):
    from core.reports import repository, search

    grp.five()
    t = grp.ready_groups()
    s = grp.ok(t)
    original = repository._rows_query
    monkeypatch.setattr(
        repository, "_rows_query", lambda *a, **k: original(*a, **k).extra(where=["(SELECT true FROM pg_sleep(0.5))"])
    )
    monkeypatch.setattr(search, "TIMEOUT_MS", 100)
    r = problem(grp.group(t, s["snapshot_id"], ["lot"]), 503, "SEARCH_TIMEOUT")
    assert r["retryable"] is True
