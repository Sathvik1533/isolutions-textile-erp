"""T11 acceptance: favourite reports, last 10 recents, per-context workspaces. Written BEFORE the implementation.

Source of truth: docs/briefs/T11.md (8 rows). Contract defined here:
  PUT / DELETE /api/v1/reports/{id}/favourite   204
  POST /api/v1/reports/{id}/opened              204
  GET /api/v1/reports                           {"groups", "favourites", "recents"}
"""

from __future__ import annotations

from typing import Any

import pytest

from tests.conftest import problem
from tests.test_report_paging import pg  # noqa: F401  (fixture)
from tests.test_report_search import search_manifest, srch  # noqa: F401  (fixture)
from tests.test_reports import manifest, rep  # noqa: F401  (fixture)


@pytest.fixture
def sc(pg: Any) -> Any:  # noqa: F811
    def publish_many(*ids: str, permission: str | None = None) -> None:
        for i, rid in enumerate(ids):
            over: dict[str, Any] = {"id": rid, "name": rid.replace("_", " ").title(), "sort_order": i}
            if permission:
                over["permission"] = permission
            pg.publish(manifest(**over))

    def star(t: str, rid: str, method: str = "put") -> Any:
        return pg.call(t, method, f"/api/v1/reports/{rid}/favourite")

    def opened(t: str, rid: str) -> Any:
        return pg.call(t, "post", f"/api/v1/reports/{rid}/opened")

    def lists(t: str) -> tuple[list[str], list[str]]:
        r = pg.call(t, "get", "/api/v1/reports")
        assert r.status_code == 200, r.content
        body = r.json()
        return [f["id"] for f in body["favourites"]], [x["id"] for x in body["recents"]]

    def in_company(user: Any, company: str) -> str:
        t: str = pg.token(user)
        ctx = pg.full(pg.a1, pg.b1, pg.o1, pg.y1[0]) if company == "a1" else pg.full(pg.a2, pg.b3, pg.o4, pg.y2[0])
        r = pg.call(t, "put", "/api/v1/context", ctx)
        assert r.status_code == 200, r.content
        return t

    def switch(t: str, company: str) -> None:
        ctx = pg.full(pg.a1, pg.b1, pg.o1, pg.y1[0]) if company == "a1" else pg.full(pg.a2, pg.b3, pg.o4, pg.y2[0])
        r = pg.call(t, "put", "/api/v1/context", ctx)
        assert r.status_code == 200, r.content

    pg.publish_many, pg.star, pg.opened, pg.lists, pg.in_company, pg.switch = (
        publish_many,
        star,
        opened,
        lists,
        in_company,
        switch,
    )
    return pg


def ok(r: Any) -> None:
    assert r.status_code == 204, r.content
    assert "X-Permission-Epoch" in r.headers


# ---------------------------------------------------------------- 1: star and unstar
def test_star_and_unstar(sc):
    sc.grant(sc.clerk)
    sc.publish_many("stock_pieces", "party_dispatch", "lot_ageing")
    t = sc.ready(sc.clerk)
    assert sc.lists(t) == ([], [])
    ok(sc.star(t, "lot_ageing"))
    ok(sc.star(t, "stock_pieces"))
    ok(sc.star(t, "lot_ageing"))  # again: no duplicate, keeps its place
    r = sc.call(t, "get", "/api/v1/reports")
    assert r.json()["favourites"] == [
        {"id": "lot_ageing", "name": "Lot Ageing", "version": 1, "group_id": "stock"},
        {"id": "stock_pieces", "name": "Stock Pieces", "version": 1, "group_id": "stock"},
    ]
    assert r.headers["Cache-Control"] == "no-store"
    ok(sc.star(t, "lot_ageing", "delete"))
    ok(sc.star(t, "lot_ageing", "delete"))  # already gone: still 204
    ok(sc.star(t, "party_dispatch", "delete"))  # never starred: 204
    assert sc.lists(t) == (["stock_pieces"], [])
    ok(sc.star(t, "lot_ageing"))
    assert sc.lists(t)[0] == ["stock_pieces", "lot_ageing"]  # starred again: goes to the end


# ---------------------------------------------------------------- 2: per user and company, every device
def test_favourites_per_user_and_company(sc):
    sc.grant(sc.multi)
    sc.grant(sc.clerk)
    sc.publish_many("stock_pieces", "party_dispatch")
    alpha = sc.in_company(sc.multi, "a1")
    ok(sc.star(alpha, "stock_pieces"))
    phone = sc.in_company(sc.multi, "a1")  # another device session of the same user
    assert sc.lists(phone)[0] == ["stock_pieces"]
    ok(sc.star(phone, "party_dispatch"))
    assert sc.lists(alpha)[0] == ["stock_pieces", "party_dispatch"]
    sc.switch(alpha, "a2")
    assert sc.lists(alpha)[0] == []  # another company: its own list
    ok(sc.star(alpha, "party_dispatch"))
    assert sc.lists(alpha)[0] == ["party_dispatch"]
    assert sc.lists(phone)[0] == ["stock_pieces", "party_dispatch"]  # company A1 unchanged
    ok(sc.star(alpha, "stock_pieces", "delete"))  # removing in A2 does not touch A1
    assert sc.lists(phone)[0] == ["stock_pieces", "party_dispatch"]
    clerk = sc.ready(sc.clerk)  # another user in the same company
    assert sc.lists(clerk) == ([], [])


# ---------------------------------------------------------------- 3: permissions
def test_favourites_follow_permissions(sc):
    from core.identity.models import Grant

    sc.grant(sc.clerk)
    sc.publish_many("stock_pieces")
    sc.publish_many("secret_margins", permission="report.secret_margins.view")
    t = sc.ready(sc.clerk)
    problem(sc.star(t, "secret_margins"), 404, "NOT_FOUND")  # not granted
    problem(sc.star(t, "no_such_report"), 404, "NOT_FOUND")
    problem(sc.star(t, "Bad Id!"), 404, "NOT_FOUND")
    problem(sc.star(t, "x" * 65), 404, "NOT_FOUND")
    problem(sc.star(t, "Bad Id!", "delete"), 404, "NOT_FOUND")
    sc.grant(sc.clerk, "report.secret_margins.view")
    ok(sc.star(t, "secret_margins"))
    ok(sc.star(t, "stock_pieces"))
    assert sc.lists(t)[0] == ["secret_margins", "stock_pieces"]
    Grant.objects.filter(user=sc.clerk, permission="report.secret_margins.view").delete()
    assert sc.lists(t)[0] == ["stock_pieces"]  # hidden at once
    sc.grant(sc.clerk, "report.secret_margins.view")
    assert sc.lists(t)[0] == ["secret_margins", "stock_pieces"]  # kept, back in its place


# ---------------------------------------------------------------- 4: last ten recents
def test_last_ten_recents(sc):
    from core.reports.models import Recent

    sc.grant(sc.clerk)
    ids = [f"report_{n:02}" for n in range(12)]
    sc.publish_many(*ids)
    t = sc.ready(sc.clerk)
    for rid in ids[:3]:
        ok(sc.opened(t, rid))
    assert sc.lists(t)[1] == ["report_02", "report_01", "report_00"]
    ok(sc.opened(t, "report_00"))  # reopened: moves to the top, no duplicate
    assert sc.lists(t)[1] == ["report_00", "report_02", "report_01"]
    for rid in ids[3:11]:
        ok(sc.opened(t, rid))
    recents = sc.lists(t)[1]
    assert len(recents) == 10
    assert recents[0] == "report_10"
    assert "report_01" not in recents  # the oldest left when the eleventh arrived
    assert recents[-1] == "report_02"
    ok(sc.opened(t, "report_11"))
    assert "report_02" not in sc.lists(t)[1]
    assert Recent.objects.using(sc.db).count() == 10  # bounded storage, not just a bounded answer
    assert sc.lists(t)[0] == []  # opening never stars


# ---------------------------------------------------------------- 5: recents scope and permission
def test_recents_per_company_and_permission(sc):
    from core.identity.models import Grant

    sc.grant(sc.multi)
    sc.publish_many("stock_pieces", "party_dispatch")
    sc.publish_many("secret_margins", permission="report.secret_margins.view")
    t = sc.in_company(sc.multi, "a1")
    problem(sc.opened(t, "secret_margins"), 404, "NOT_FOUND")
    problem(sc.opened(t, "no_such_report"), 404, "NOT_FOUND")
    sc.grant(sc.multi, "report.secret_margins.view")
    ok(sc.opened(t, "secret_margins"))
    ok(sc.opened(t, "stock_pieces"))
    sc.switch(t, "a2")
    assert sc.lists(t)[1] == []
    ok(sc.opened(t, "party_dispatch"))
    assert sc.lists(t)[1] == ["party_dispatch"]
    sc.switch(t, "a1")
    assert sc.lists(t)[1] == ["stock_pieces", "secret_margins"]
    Grant.objects.filter(user=sc.multi, permission="report.secret_margins.view").delete()
    assert sc.lists(t)[1] == ["stock_pieces"]


# ---------------------------------------------------------------- 6: access
def test_shortcut_access(sc):
    from core.reports.models import Favourite, Recent

    sc.grant(sc.clerk)
    sc.publish_many("stock_pieces")
    bare = sc.token(sc.clerk)
    problem(sc.star(bare, "stock_pieces"), 403, "CONTEXT_REQUIRED")
    problem(sc.star(bare, "stock_pieces", "delete"), 403, "CONTEXT_REQUIRED")
    problem(sc.opened(bare, "stock_pieces"), 403, "CONTEXT_REQUIRED")
    t = sc.ready(sc.clerk)
    ok(sc.star(t, "stock_pieces"))
    ok(sc.opened(t, "stock_pieces"))
    other = sc.ready_other()  # another organisation: separate database, nothing shared
    r = sc.call(other, "get", "/api/v1/reports")
    assert r.status_code == 200, r.content
    assert (r.json()["favourites"], r.json()["recents"]) == ([], [])
    assert Favourite.objects.using(sc.db_b).count() == 0
    assert Recent.objects.using(sc.db_b).count() == 0
    row = Favourite.objects.using(sc.db).get()
    assert (row.tenant_id, row.user_id, row.company_id, row.report_id) == (
        sc.ta.pk,
        sc.clerk.pk,
        sc.a1.pk,
        "stock_pieces",
    )
    sc.ta.routing_state = "suspended"
    sc.ta.save(update_fields=["routing_state"])
    problem(sc.star(t, "stock_pieces"), 503, "TENANT_UNAVAILABLE")
    problem(sc.opened(t, "stock_pieces"), 503, "TENANT_UNAVAILABLE")


# ---------------------------------------------------------------- 7: workspaces keep a result per context
def test_snapshot_kept_per_context(sc):
    sc.twelve()
    t = sc.clerk_ready()
    first = sc.ok(t, page_size=10)
    moved = sc.call(t, "put", "/api/v1/context", sc.full(sc.a1, sc.b1, sc.o2, sc.y1[0]))
    assert moved.status_code == 200, moved.content
    second = sc.ok(t, page_size=10)  # same report, another outlet
    problem(sc.page(t, first["snapshot_id"], page_size=10, page=1), 409, "STALE_SNAPSHOT")  # not this context
    back = sc.call(t, "put", "/api/v1/context", sc.full(sc.a1, sc.b1, sc.o1, sc.y1[0]))
    assert back.status_code == 200, back.content
    page = sc.ok_page(t, first["snapshot_id"], page_size=10, page=1)  # the first context's result survived
    assert [r["piece_no"] for r in page["rows"]] == [r["piece_no"] for r in first["rows"]]
    problem(sc.page(t, second["snapshot_id"], page_size=10, page=1), 409, "STALE_SNAPSHOT")
    again = sc.ok(t, page_size=10)  # searching again in the same context replaces only that context's result
    problem(sc.page(t, first["snapshot_id"], page_size=10, page=1), 404, "NOT_FOUND")
    assert again["snapshot_id"] != first["snapshot_id"]
    assert len(sc.snapshots()) == 2
