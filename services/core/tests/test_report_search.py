"""T08 acceptance: manual report Search, filters and stable snapshot. Written BEFORE the implementation.

Source of truth: docs/briefs/T08.md (14 rows). Contract defined here:
  POST /api/v1/reports/{id}/search   {"search_seq": n, "filters": {param_id: value}, "page_size": n}
  POST /api/v1/reports/{id}/options  {"parameter": param_id, "filters": {param_id: value}}
  core.reports.models.Piece          provisional synthetic piece rows (TEMP, #63), read-only for the runtime role
  core.reports.models.Snapshot       one stored ordered result per user, device session, report and context (T11)
"""

from __future__ import annotations

import itertools
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo

import psycopg
import pytest

from tests.conftest import problem
from tests.test_reports import PERM, manifest, rep  # noqa: F401  (rep is a fixture)

FIVE = (  # docs/DOMAIN-REPORTING.md: total 5, 534.25 m, average 106.85 m
    ("P001", "Cotton 60", "D101", "Red", "007", "Ramesh Traders", "101.50", date(2025, 6, 1)),
    ("P002", "Rayon 40", "D102", "Blue", "007", "Kiran Fabrics", "102.50", date(2025, 6, 2)),
    ("P003", "Cotton 80", "D103", "Green", "010", "Ramesh Traders", "101.00", date(2025, 6, 3)),
    ("P004", "Polyester", "D104", "Yellow", "010", "Kiran Fabrics", "109.00", date(2025, 7, 4)),
    ("P005", "Linen", "D105", "Black", "011", "Ramesh Traders", "120.25", date(2025, 7, 5)),
)


def search_manifest(**over: Any) -> dict[str, Any]:
    params = [
        {
            "id": "received",
            "label": "Received",
            "type": "date_range",
            "filter": "received_on",
            "required": True,
            "default": "this_financial_year",
        },
        {"id": "quality", "label": "Quality", "type": "multi_select", "filter": "quality", "default": "all"},
        {"id": "design", "label": "Design", "type": "multi_select", "filter": "design", "depends_on": ["quality"]},
        {"id": "colour", "label": "Colour", "type": "multi_select", "filter": "colour"},
        {"id": "party", "label": "Party", "type": "select", "filter": "party"},
        {"id": "piece", "label": "Piece", "type": "text", "filter": "piece_no"},
    ]
    base = {
        "parameters": params,
        "columns": [
            {"id": "piece_no", "label": "Piece"},
            {"id": "quality", "label": "Quality"},
            {"id": "design", "label": "Design"},
            {"id": "colour", "label": "Colour"},
            {"id": "lot", "label": "Lot"},
            {"id": "meters", "label": "Meters"},
            {"id": "received_on", "label": "Received"},
        ],
        "grid": {"page_size": 25, "page_sizes": [10, 25], "default_sort": [{"column": "piece_no", "direction": "asc"}]},
        "summary": [
            {"id": "pieces", "label": "Pieces", "op": "count"},
            {"id": "total_m", "label": "Total meters", "op": "sum", "column": "meters"},
            {"id": "avg_m", "label": "Average meters", "op": "avg", "column": "meters"},
            {"id": "max_m", "label": "Longest", "op": "max", "column": "meters"},
        ],
    }
    base.update(over)
    return manifest(**base)


@pytest.fixture
def srch(rep: Any) -> Any:  # noqa: F811
    from core.reports.models import Piece

    seqs = itertools.count(1)

    def piece(
        piece_no: str,
        quality: str = "Cotton 60",
        design: str = "D101",
        colour: str = "Red",
        lot: str = "001",
        party: str = "Ramesh Traders",
        meters: str = "100.00",
        received_on: date = date(2025, 6, 1),
        *,
        company: Any = None,
        branch: Any = None,
        outlet: Any = "o1",
        tenant: Any = None,
        db: str | None = None,
    ) -> Any:
        return Piece.objects.using(db or rep.db).create(
            tenant=tenant or rep.ta,
            company=company or rep.a1,
            branch=branch or rep.b1,
            outlet=rep.o1 if outlet == "o1" else outlet,
            piece_no=piece_no,
            quality=quality,
            design=design,
            colour=colour,
            lot=lot,
            shade="S1",
            party=party,
            meters=Decimal(meters),
            received_on=received_on,
        )

    def five() -> None:
        for no, q, d, c, lot, party, m, day in FIVE:
            piece(no, q, d, c, lot, party, m, day)

    def search(
        t: str, filters: Any = None, *, seq: int | None = None, report: str = "stock_pieces", **body: Any
    ) -> Any:
        payload = {"search_seq": next(seqs) if seq is None else seq, "filters": {} if filters is None else filters}
        payload.update(body)
        return rep.call(t, "post", f"/api/v1/reports/{report}/search", payload)

    def ok(t: str, filters: Any = None, **kw: Any) -> dict[str, Any]:
        r = search(t, filters, **kw)
        assert r.status_code == 200, r.content
        assert r.headers["Cache-Control"] == "no-store"
        assert "X-Permission-Epoch" in r.headers
        body: dict[str, Any] = r.json()
        return body

    def pieces(body: dict[str, Any]) -> list[str]:
        return [row["piece_no"] for row in body["rows"]]

    def snapshots() -> list[Any]:
        from core.reports.models import Snapshot

        return list(Snapshot.objects.using(rep.db).order_by("created_at"))

    def clerk() -> str:
        rep.grant(rep.clerk)
        rep.publish(search_manifest())
        return str(rep.ready(rep.clerk))

    rep.piece, rep.five, rep.search, rep.ok, rep.pieces, rep.snapshots, rep.clerk_ready = (
        piece,
        five,
        search,
        ok,
        pieces,
        snapshots,
        clerk,
    )
    return rep


# ---------------------------------------------------------------- 1: summary first, first page
def test_search_summary_and_first_page(srch):
    srch.five()
    t = srch.clerk_ready()
    body = srch.ok(t)
    assert list(body)[:2] == ["snapshot_id", "summary"]  # summary before rows in the payload
    assert body["summary"] == [
        {"id": "pieces", "label": "Pieces", "op": "count", "value": 5},
        {"id": "total_m", "label": "Total meters", "op": "sum", "column": "meters", "value": "534.25"},
        {"id": "avg_m", "label": "Average meters", "op": "avg", "column": "meters", "value": "106.85"},
        {"id": "max_m", "label": "Longest", "op": "max", "column": "meters", "value": "120.25"},
    ]
    assert body["total_rows"] == 5
    assert body["page_size"] == 25
    assert srch.pieces(body) == ["P001", "P002", "P003", "P004", "P005"]
    first = dict(body["rows"][0])
    uuid.UUID(first.pop("id"))
    assert first == {
        "piece_no": "P001",
        "quality": "Cotton 60",
        "design": "D101",
        "colour": "Red",
        "lot": "007",  # leading zeros kept
        "meters": "101.50",  # exact decimal string, scale kept
        "received_on": "2025-06-01",
    }
    assert body["report_id"] == "stock_pieces"
    assert body["manifest_version"] == 1
    assert body["context"] == {
        "company_id": str(srch.a1.pk),
        "branch_id": str(srch.b1.pk),
        "outlet_id": str(srch.o1.pk),
        "financial_year_id": str(srch.y1[0].pk),
    }
    assert body["filters"]["received"] == {"from": "2025-04-01", "to": "2026-03-31"}  # default: selected year
    assert body["filters"]["quality"] == "all"
    assert body["filters"]["design"] is None
    watermark = datetime.fromisoformat(body["watermark"])
    expires = datetime.fromisoformat(body["expires_at"])
    assert timedelta(minutes=59) < expires - watermark <= timedelta(hours=1)

    # A first page is only a page: the summary still covers every matching row.
    for i in range(7):
        srch.piece(f"P1{i:02d}", meters="10.00")
    body = srch.ok(t, page_size=10)
    assert body["total_rows"] == 12
    assert len(body["rows"]) == 10
    assert body["summary"][0]["value"] == 12
    assert body["summary"][1]["value"] == "604.25"
    snap = srch.snapshots()[-1]
    assert len(snap.row_ids) == 12
    assert [str(i) for i in snap.row_ids[:10]] == [row["id"] for row in body["rows"]]


# ---------------------------------------------------------------- 2: filters
def test_filters_narrow_results(srch):
    srch.five()
    india_today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    srch.piece("P900", received_on=india_today, quality="Silk")
    t = srch.clerk_ready()
    assert srch.pieces(srch.ok(t, {"quality": ["Cotton 60", "Cotton 80"]})) == ["P001", "P003"]
    assert srch.pieces(srch.ok(t, {"quality": "all"})) == ["P001", "P002", "P003", "P004", "P005"]
    assert srch.pieces(srch.ok(t, {"party": "Kiran Fabrics"})) == ["P002", "P004"]
    assert srch.pieces(srch.ok(t, {"piece": "p00"})) == ["P001", "P002", "P003", "P004", "P005"]  # anywhere, any case
    assert srch.pieces(srch.ok(t, {"piece": "05"})) == ["P005"]
    assert srch.pieces(srch.ok(t, {"received": {"from": "2025-07-01", "to": "2025-07-31"}})) == ["P004", "P005"]
    assert srch.pieces(srch.ok(t, {"received": {"from": "2025-06-02", "to": "2025-06-02"}})) == ["P002"]  # inclusive
    body = srch.ok(t, {"received": "today"})
    assert srch.pieces(body) == ["P900"]
    assert body["filters"]["received"] == {"from": india_today.isoformat(), "to": india_today.isoformat()}
    both = srch.ok(t, {"quality": ["Cotton 60", "Rayon 40", "Linen"], "colour": ["Blue", "Black"]})
    assert srch.pieces(both) == ["P002", "P005"]  # filters combine with AND


# ---------------------------------------------------------------- 3: context and tenant scope
def test_search_is_scoped_to_context_and_tenant(srch):
    srch.five()
    srch.piece("X-OTHER-OUTLET", outlet=srch.o2)
    srch.piece("X-OTHER-BRANCH", branch=srch.b2, outlet=srch.o3)
    srch.piece("X-OTHER-COMPANY", company=srch.a2, branch=srch.b3, outlet=srch.o4)
    srch.piece(
        "B-ONLY",
        tenant=srch.tb,
        company=srch.tb_company,
        branch=srch.tb_branch,
        outlet=srch.tb_outlet,
        db=srch.db_b,
    )
    t = srch.clerk_ready()
    assert srch.pieces(srch.ok(t)) == ["P001", "P002", "P003", "P004", "P005"]
    srch.publish(search_manifest(), site="site-b")
    srch.grant(srch.other, tenant=srch.tb)
    tb = srch.ready_other()
    assert srch.pieces(srch.ok(tb, {"received": {"from": "2025-01-01", "to": "2026-12-31"}})) == ["B-ONLY"]


def test_search_without_outlets_is_scoped_to_company_and_branch(srch):
    """Organizations that do not use outlets select company and branch only: those alone must scope the rows."""
    from core.identity.models import Tenant

    Tenant.objects.filter(pk=srch.ta.pk).update(outlets_enabled=False)
    srch.piece("MINE", outlet=None)
    srch.piece("SAME-BRANCH-OTHER-OUTLET", outlet=srch.o2)
    srch.piece("X-OTHER-BRANCH", branch=srch.b2, outlet=None)
    srch.piece("X-OTHER-COMPANY", company=srch.a2, branch=srch.b3, outlet=None)
    srch.grant(srch.clerk)
    srch.publish(search_manifest())
    t = srch.token(srch.clerk)
    r = srch.call(t, "put", "/api/v1/context", srch.full(srch.a1, srch.b1, None, srch.y1[0]))
    assert r.status_code == 200, r.content
    body = srch.ok(t)
    assert srch.pieces(body) == ["MINE", "SAME-BRANCH-OTHER-OUTLET"]
    assert body["context"]["outlet_id"] is None


# ---------------------------------------------------------------- 4: permission and context
def test_search_requires_live_permission_and_context(srch):
    from django.core.management import call_command

    from core.identity.models import Grant

    srch.five()
    srch.publish(search_manifest())
    t = srch.ready(srch.clerk)
    problem(srch.search(t), 404, "NOT_FOUND")  # not granted
    srch.grant(srch.clerk)
    srch.ok(t)
    Grant.objects.filter(user=srch.clerk, permission=PERM).delete()
    problem(srch.search(t), 404, "NOT_FOUND")  # revoked: next request, same token
    srch.grant(srch.clerk)
    for bad in ("no_such_report", "BAD!", "x" * 80):
        problem(srch.search(t, report=bad), 404, "NOT_FOUND")
    call_command("retire_report", "site-a", "stock_pieces")
    problem(srch.search(t), 404, "NOT_FOUND")
    problem(srch.search(srch.token(srch.clerk)), 403, "CONTEXT_REQUIRED")


# ---------------------------------------------------------------- 5: invalid input keeps the old snapshot
INVALID: list[tuple[str, dict[str, Any]]] = [
    ("unknown top-level key", {"filters": {}, "sql": "select 1"}),
    ("missing search_seq", {"search_seq": None}),
    ("search_seq bool", {"search_seq": True}),
    ("search_seq zero", {"search_seq": 0}),
    ("search_seq text", {"search_seq": "2"}),
    ("filters not object", {"filters": ["quality"]}),
    ("unknown parameter", {"filters": {"nope": "x"}}),
    ("multi as string", {"filters": {"quality": "Cotton 60"}}),
    ("multi empty", {"filters": {"quality": []}}),
    ("multi non-string", {"filters": {"quality": [1]}}),
    ("multi too many", {"filters": {"quality": [f"q{i}" for i in range(101)]}}),
    ("multi value too long", {"filters": {"quality": ["q" * 101]}}),
    ("multi control char", {"filters": {"quality": ["Cotton\x00"]}}),
    ("bad date", {"filters": {"received": {"from": "2025-13-01", "to": "2025-12-31"}}}),
    ("reversed range", {"filters": {"received": {"from": "2026-01-02", "to": "2026-01-01"}}}),
    ("half range", {"filters": {"received": {"from": "2025-01-01"}}}),
    ("range extra key", {"filters": {"received": {"from": "2025-01-01", "to": "2025-01-02", "x": 1}}}),
    ("unknown quick range", {"filters": {"received": "next_year"}}),
    ("required set to all", {"filters": {"received": "all"}}),
    ("select as list", {"filters": {"party": ["Kiran Fabrics"]}}),
    ("text too long", {"filters": {"piece": "p" * 101}}),
    ("text non-string", {"filters": {"piece": 5}}),
    ("page size not offered", {"page_size": 50}),
    ("page size bool", {"page_size": True}),
]


@pytest.mark.parametrize("case", INVALID, ids=[c[0] for c in INVALID])
def test_invalid_search_keeps_previous_snapshot(srch, case):
    srch.five()
    t = srch.clerk_ready()
    good = srch.ok(t, seq=1)
    body = {"search_seq": 2, "filters": {}}
    body.update(case[1])
    if body["search_seq"] is None:
        del body["search_seq"]
    problem(srch.call(t, "post", "/api/v1/reports/stock_pieces/search", body), 400, "VALIDATION_ERROR")
    assert [str(s.pk) for s in srch.snapshots()] == [good["snapshot_id"]]
    srch.ok(t, seq=2)  # a refused search does not use up its sequence number


def test_required_parameter_without_default_is_refused(srch):
    srch.grant(srch.clerk)
    m = search_manifest()
    del m["parameters"][0]["default"]
    srch.publish(m)
    t = srch.ready(srch.clerk)
    problem(srch.search(t), 400, "VALIDATION_ERROR")
    srch.ok(t, {"received": "this_month"})


# ---------------------------------------------------------------- 6: empty
def test_empty_result(srch):
    srch.five()
    t = srch.clerk_ready()
    body = srch.ok(t, {"quality": ["Velvet"]})
    assert body["total_rows"] == 0
    assert body["rows"] == []
    assert [s["value"] for s in body["summary"]] == [0, "0.00", None, None]
    assert srch.snapshots()[-1].row_ids == []


# ---------------------------------------------------------------- 7: late responses
def test_late_search_never_replaces_newer(srch):
    srch.five()
    t = srch.clerk_ready()
    newer = srch.ok(t, {"quality": ["Linen"]}, seq=5)
    problem(srch.search(t, {"quality": ["Rayon 40"]}, seq=3), 409, "SEARCH_SUPERSEDED")  # older, arrives late
    problem(srch.search(t, {"quality": ["Rayon 40"]}, seq=5), 409, "SEARCH_SUPERSEDED")  # replay
    snaps = srch.snapshots()
    assert [str(s.pk) for s in snaps] == [newer["snapshot_id"]]
    assert snaps[0].search_seq == 5
    latest = srch.ok(t, {"quality": ["Rayon 40"]}, seq=6)
    snaps = srch.snapshots()
    assert [str(s.pk) for s in snaps] == [latest["snapshot_id"]]  # replaced, not added
    assert srch.pieces(latest) == ["P002"]


# ---------------------------------------------------------------- 8: stable snapshot
def test_snapshot_is_stable(srch):
    from core.reports.models import Piece

    srch.five()
    t = srch.clerk_ready()
    first = srch.ok(t)
    before = list(srch.snapshots()[-1].row_ids)
    srch.piece("P000")
    Piece.objects.using(srch.db).filter(piece_no="P003").delete()
    assert list(srch.snapshots()[-1].row_ids) == before  # stored ids do not move with the data
    second = srch.ok(t)
    assert srch.pieces(second) == ["P000", "P001", "P002", "P004", "P005"]
    assert second["snapshot_id"] != first["snapshot_id"]


# ---------------------------------------------------------------- 9: row cap
def test_result_limit_refuses_and_keeps_previous(srch, monkeypatch):
    from core.reports import search

    srch.five()
    t = srch.clerk_ready()
    good = srch.ok(t, {"quality": ["Linen"]})
    monkeypatch.setattr(search, "MAX_ROWS", 3)
    r = problem(srch.search(t), 422, "RESULT_LIMIT")
    assert r["retryable"] is False
    assert [str(s.pk) for s in srch.snapshots()] == [good["snapshot_id"]]
    srch.ok(t, {"quality": ["Linen", "Polyester", "Cotton 60"]})  # exactly at the cap is allowed


# ---------------------------------------------------------------- 10: statement deadline
def test_timeout_is_503_and_keeps_previous(srch, monkeypatch):
    from core.reports import repository, search

    srch.five()
    t = srch.clerk_ready()
    good = srch.ok(t)
    original = repository._rows_query
    monkeypatch.setattr(
        repository, "_rows_query", lambda *a, **k: original(*a, **k).extra(where=["(SELECT true FROM pg_sleep(0.5))"])
    )
    monkeypatch.setattr(search, "TIMEOUT_MS", 100)
    r = problem(srch.search(t), 503, "SEARCH_TIMEOUT")
    assert r["retryable"] is True
    assert [str(s.pk) for s in srch.snapshots()] == [good["snapshot_id"]]


# ---------------------------------------------------------------- 11: database privileges
def test_runtime_role_privileges(srch):
    from django.conf import settings

    srch.five()
    srch.ok(srch.clerk_ready())
    info = srch.env.tenant_dbs["site-a"]
    d = settings.DATABASES["default"]
    with psycopg.connect(
        dbname=info["db"], user=info["role"], password=info["password"], host=d["HOST"], port=d["PORT"]
    ) as conn:

        def scoped() -> None:
            conn.execute("SELECT set_config('app.tenant_id', %s, false)", [str(srch.ta.pk)])

        scoped()
        assert conn.execute("SELECT count(*) FROM reports_piece").fetchone() == (5,)  # control: reads
        assert conn.execute("SELECT count(*) FROM reports_snapshot").fetchone() == (1,)
        for statement in (
            "UPDATE reports_piece SET meters = 1",
            "DELETE FROM reports_piece",
            "INSERT INTO reports_piece (id) VALUES (gen_random_uuid())",
            "UPDATE reports_snapshot SET row_ids = '{}'",
        ):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                conn.execute(statement)
            conn.rollback()
            scoped()


# ---------------------------------------------------------------- 12: tenant down
def test_search_tenant_down_is_503(srch):
    t = srch.clerk_ready()
    srch.ta.routing_state = "suspended"
    srch.ta.save(update_fields=["routing_state"])
    problem(srch.search(t), 503, "TENANT_UNAVAILABLE")
    problem(
        srch.call(t, "post", "/api/v1/reports/stock_pieces/options", {"parameter": "design", "filters": {}}),
        503,
        "TENANT_UNAVAILABLE",
    )


# ---------------------------------------------------------------- 13: filter options
def test_filter_options(srch, monkeypatch):
    from core.reports import search

    srch.five()
    srch.piece("X-OTHER-OUTLET", design="D999", outlet=srch.o2)
    t = srch.clerk_ready()

    def options(parameter: str, filters: Any = None, report: str = "stock_pieces") -> Any:
        body = {"parameter": parameter, "filters": filters or {}}
        return srch.call(t, "post", f"/api/v1/reports/{report}/options", body)

    r = options("design")
    assert r.status_code == 200, r.content
    assert r.headers["Cache-Control"] == "no-store"
    assert r.json() == {"values": ["D101", "D102", "D103", "D104", "D105"], "truncated": False}  # in context only
    narrowed = options("design", {"quality": ["Cotton 60", "Rayon 40"], "colour": ["Black"]})
    assert narrowed.json()["values"] == ["D101", "D102"]  # only its parent (quality) narrows it
    assert options("party").json()["values"] == ["Kiran Fabrics", "Ramesh Traders"]
    for bad in ("piece", "received", "nope"):
        problem(options(bad), 400, "VALIDATION_ERROR")
    problem(options("design", {"quality": "Cotton 60"}), 400, "VALIDATION_ERROR")
    problem(
        srch.call(t, "post", "/api/v1/reports/stock_pieces/options", {"parameter": "design"}), 400, "VALIDATION_ERROR"
    )
    problem(options("design", report="no_such_report"), 404, "NOT_FOUND")
    monkeypatch.setattr(search, "MAX_OPTIONS", 2)
    assert options("design").json() == {"values": ["D101", "D102"], "truncated": True}


# ---------------------------------------------------------------- 14: bounded storage
def test_expired_snapshots_are_purged(srch):
    from django.utils import timezone

    from core.reports.models import Snapshot

    srch.five()
    t = srch.clerk_ready()
    old = timezone.now() - timedelta(hours=2)
    for _ in range(3):
        Snapshot.objects.using(srch.db).create(
            tenant=srch.ta,
            user_id=uuid.uuid4(),
            session_id=uuid.uuid4(),
            report_id="stock_pieces",
            manifest_version=1,
            search_seq=1,
            company_id=srch.a1.pk,
            branch_id=srch.b1.pk,
            outlet_id=None,
            financial_year_id=srch.y1[0].pk,
            filters={},
            row_ids=[],
            summary=[],
            watermark=old,
            expires_at=old + timedelta(hours=1),
        )
    body = srch.ok(t)
    assert [str(s.pk) for s in srch.snapshots()] == [body["snapshot_id"]]


def test_average_rounds_half_up_to_column_scale(srch):
    srch.piece("R1", meters="10.00")
    srch.piece("R2", meters="10.01")  # average 10.005: half-up gives 10.01 (half-even or truncation would give 10.00)
    body = srch.ok(srch.clerk_ready())
    assert [s["value"] for s in body["summary"]] == [2, "20.01", "10.01", "10.01"]
