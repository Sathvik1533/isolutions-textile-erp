"""T07 acceptance: report catalogue and manifest. Written BEFORE the implementation.

Source of truth: docs/briefs/T07.md (12 rows), DECISIONS #63 (a report is a manifest over an approved registered data
source; no new screen or release; never arbitrary SQL).
Contract defined here:
  GET /api/v1/reports                      catalogue: current version of each active report the user is granted
  GET /api/v1/reports/{id}/manifest        client view of one manifest (404 for anything not visible)
  manage.py publish_report SITE FILE       validate and store a manifest version (versions only go up)
  manage.py retire_report SITE REPORT_ID   hide a report until a higher version is published
  core.reports.manifest.validate(raw)      strict validation shared by publish and read; raises ManifestError
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import psycopg
import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from tests.conftest import problem

PERM = "report.stock_pieces.view"


def manifest(**over: Any) -> dict[str, Any]:
    m: dict[str, Any] = {
        "schema_version": 1,
        "id": "stock_pieces",
        "version": 1,
        "name": "Stock pieces",
        "group": {"id": "stock", "name": "Stock"},
        "sort_order": 10,
        "permission": PERM,
        "data_source": "piece_stock",
        "parameters": [
            {
                "id": "received",
                "label": "Received date",
                "type": "date_range",
                "filter": "received_on",
                "required": True,
                "default": "this_month",
            },
            {"id": "quality", "label": "Quality", "type": "multi_select", "filter": "quality", "default": "all"},
            {"id": "design", "label": "Design", "type": "multi_select", "filter": "design", "depends_on": ["quality"]},
        ],
        "columns": [
            {"id": "piece_no", "label": "Piece"},
            {"id": "quality", "label": "Quality"},
            {"id": "design", "label": "Design"},
            {"id": "colour", "label": "Colour", "visible": False},
            {"id": "meters", "label": "Meters", "width": 120},
        ],
        "grid": {"page_size": 25, "page_sizes": [25, 50], "default_sort": [{"column": "piece_no", "direction": "asc"}]},
        "group_by": ["quality", "design", "colour"],
        "summary": [
            {"id": "pieces", "label": "Pieces", "op": "count"},
            {"id": "total_m", "label": "Total meters", "op": "sum", "column": "meters"},
        ],
        "outputs": ["excel", "pdf", "print"],
    }
    m.update(over)
    return m


@pytest.fixture
def rep(org: Any, tmp_path: Path) -> Any:
    from core.identity.models import Grant
    from core.orgctx.models import ContextGrant

    def publish(m: dict[str, Any], site: str = "site-a") -> None:
        path = tmp_path / f"{m.get('id', 'x')}-{m.get('version', 0)}.json"
        path.write_text(json.dumps(m), encoding="utf-8")
        call_command("publish_report", site, str(path))

    def grant(user: Any, permission: str = PERM, tenant: Any = None) -> None:
        Grant.objects.create(user=user, tenant=tenant or org.ta, permission=permission)

    def ready(user: Any) -> str:
        """Token for a user with a selected context (every business endpoint requires one)."""
        t: str = org.token(user)
        r = org.call(t, "put", "/api/v1/context", org.full(org.a1, org.b1, org.o1, org.y1[0]))
        assert r.status_code == 200, r.content
        return t

    def ready_other() -> str:
        ContextGrant.objects.using(org.db_b).create(tenant=org.tb, user=org.other, company=org.tb_company)
        t: str = org.token(org.other, org.tb)
        r = org.call(
            t, "put", "/api/v1/context", org.full(org.tb_company, org.tb_branch, org.tb_outlet, org.tb_year[0])
        )
        assert r.status_code == 200, r.content
        return t

    def catalogue(t: str) -> list[dict[str, Any]]:
        r = org.call(t, "get", "/api/v1/reports")
        assert r.status_code == 200, r.content
        assert r.headers["Cache-Control"] == "no-store"
        groups: list[dict[str, Any]] = r.json()["groups"]
        return groups

    def report_ids(t: str) -> list[str]:
        return [r["id"] for g in catalogue(t) for r in g["reports"]]

    org.publish, org.grant, org.ready, org.ready_other = publish, grant, ready, ready_other
    org.catalogue, org.report_ids = catalogue, report_ids
    return org


# ---------------------------------------------------------------- 1: new report by manifest only
def test_new_report_appears_by_manifest_only(rep):
    rep.grant(rep.clerk)
    t = rep.ready(rep.clerk)
    assert rep.catalogue(t) == []
    rep.publish(manifest())
    rep.publish(
        manifest(
            id="dyed_pieces",
            name="Dyed pieces",
            sort_order=5,
            group={"id": "stock", "name": "Stock"},
            columns=[{"id": "piece_no", "label": "Piece"}, {"id": "meters", "label": "Meters"}],
            group_by=[],
            parameters=[],
            grid={"page_size": 50, "page_sizes": [50], "default_sort": []},
            summary=[{"id": "n", "label": "Pieces", "op": "count"}],
        )
    )
    rep.publish(manifest(id="party_dispatch", name="Party dispatch", group={"id": "sales", "name": "Sales"}))
    groups = rep.catalogue(t)
    assert [g["id"] for g in groups] == ["sales", "stock"]  # group name order
    assert [r["id"] for r in groups[1]["reports"]] == ["dyed_pieces", "stock_pieces"]  # sort_order, then name
    assert groups[1]["reports"][1] == {"id": "stock_pieces", "name": "Stock pieces", "version": 1}


# ---------------------------------------------------------------- 2: live grants
def test_catalogue_follows_live_grants(rep):
    from core.identity.models import Grant

    rep.publish(manifest())
    t = rep.ready(rep.clerk)
    assert rep.report_ids(t) == []  # clerk has reports.view, not this report's permission
    rep.grant(rep.clerk)
    assert rep.report_ids(t) == ["stock_pieces"]  # next request, no new token
    Grant.objects.filter(user=rep.clerk, permission=PERM).delete()
    assert rep.report_ids(t) == []
    problem(rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest"), 404, "NOT_FOUND")


# ---------------------------------------------------------------- 3: tenant isolation
def test_catalogue_is_tenant_isolated(rep):
    rep.publish(manifest())
    rep.grant(rep.other, tenant=rep.tb)
    t = rep.ready_other()
    assert rep.report_ids(t) == []
    problem(rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest"), 404, "NOT_FOUND")
    rep.publish(manifest(name="Other org stock"), site="site-b")
    assert rep.catalogue(t)[0]["reports"][0]["name"] == "Other org stock"  # control: B's own report is visible
    rep.grant(rep.clerk)
    assert rep.catalogue(rep.ready(rep.clerk))[0]["reports"][0]["name"] == "Stock pieces"


# ---------------------------------------------------------------- 4: versions
def test_versions_only_go_up(rep):
    rep.grant(rep.clerk)
    t = rep.ready(rep.clerk)
    rep.publish(manifest())
    rep.publish(manifest(version=3, name="Stock pieces v3"))
    for stale in (3, 2):
        with pytest.raises(CommandError):
            rep.publish(manifest(version=stale, name="should not win"))
    assert rep.catalogue(t)[0]["reports"] == [{"id": "stock_pieces", "name": "Stock pieces v3", "version": 3}]
    assert rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest").json()["version"] == 3


# ---------------------------------------------------------------- 5: retire
def test_retire_hides_until_republished(rep):
    rep.grant(rep.clerk)
    t = rep.ready(rep.clerk)
    rep.publish(manifest(version=2))
    call_command("retire_report", "site-a", "stock_pieces")
    assert rep.report_ids(t) == []
    problem(rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest"), 404, "NOT_FOUND")
    with pytest.raises(CommandError):
        rep.publish(manifest(version=2))  # retiring does not free the version number
    rep.publish(manifest(version=3))
    assert rep.report_ids(t) == ["stock_pieces"]
    with pytest.raises(CommandError):
        call_command("retire_report", "site-a", "no_such_report")


# ---------------------------------------------------------------- 6: client view
def test_manifest_client_view(rep):
    rep.grant(rep.clerk)
    rep.publish(manifest())
    r = rep.call(rep.ready(rep.clerk), "get", "/api/v1/reports/stock_pieces/manifest")
    assert r.status_code == 200 and r.headers["Cache-Control"] == "no-store"
    assert r.headers.get("X-Permission-Epoch")
    body = r.json()
    assert "data_source" not in body and "permission" not in body and "piece_stock" not in json.dumps(body)
    assert body["id"] == "stock_pieces" and body["version"] == 1 and body["group"] == {"id": "stock", "name": "Stock"}
    cols = {c["id"]: c for c in body["columns"]}
    assert [c["id"] for c in body["columns"]] == ["piece_no", "quality", "design", "colour", "meters"]
    assert cols["meters"] == {
        "id": "meters",
        "label": "Meters",
        "type": "decimal",
        "unit": "m",
        "visible": True,
        "width": 120,
    }
    assert cols["piece_no"]["type"] == "text" and cols["piece_no"]["unit"] is None
    assert cols["colour"]["visible"] is False
    params = {p["id"]: p for p in body["parameters"]}
    assert params["design"] == {
        "id": "design",
        "label": "Design",
        "type": "multi_select",
        "required": False,
        "default": None,
        "depends_on": ["quality"],
    }
    assert "filter" not in json.dumps(body["parameters"])
    assert body["grid"]["page_size"] == 25 and body["group_by"] == ["quality", "design", "colour"]
    assert body["summary"][1] == {"id": "total_m", "label": "Total meters", "op": "sum", "column": "meters"}
    assert body["outputs"] == ["excel", "pdf", "print"]


# ---------------------------------------------------------------- 7: 404 never leaks
@pytest.mark.parametrize("bad", ["no_such_report", "Stock_Pieces", "stock%20pieces", "..%2Fetc", "a" * 65, "x"])
def test_manifest_not_found_never_leaks(rep, bad):
    rep.grant(rep.clerk)
    rep.publish(manifest())
    t = rep.ready(rep.clerk)
    assert rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest").status_code == 200  # control
    problem(rep.call(t, "get", f"/api/v1/reports/{bad}/manifest"), 404, "NOT_FOUND")
    ungranted = rep.ready(rep.multi)  # same organization and context, no grant for this report
    problem(rep.call(ungranted, "get", "/api/v1/reports/stock_pieces/manifest"), 404, "NOT_FOUND")


# ---------------------------------------------------------------- 8: strict validation
def _set(path: str, value: Any) -> Any:
    def apply(m: dict[str, Any]) -> None:
        *parents, last = path.split(".")
        node: Any = m
        for p in parents:
            node = node[int(p)] if p.isdigit() else node[p]
        node[int(last) if last.isdigit() else last] = value

    return apply


INVALID = {
    "smuggled sql key": _set("sql", "SELECT * FROM identity_user"),
    "smuggled column expression": _set("columns.0.expr", "password_hash"),
    "smuggled parameter where": _set("parameters.0.where", "1=1"),
    "unregistered source": _set("data_source", "raw_table"),
    "unknown column": _set("columns.0.id", "password_hash"),
    "duplicate column": _set("columns.1.id", "piece_no"),
    "filter type mismatch": _set("parameters.0.type", "text"),
    "unknown filter": _set("parameters.0.filter", "cost_price"),
    "depends on a later parameter": _set("parameters.1.depends_on", ["design"]),
    "depends on itself": _set("parameters.1.depends_on", ["quality"]),
    "bad date default": _set("parameters.0.default", "1=1; drop"),
    "sum over text": _set("summary.1.column", "quality"),
    "count with a column": _set("summary.0.column", "meters"),
    "unknown op": _set("summary.0.op", "median"),
    "group by non groupable": _set("group_by", ["meters"]),
    "sort by hidden source column": _set("grid.default_sort", [{"column": "lot", "direction": "asc"}]),
    "bad sort direction": _set("grid.default_sort", [{"column": "piece_no", "direction": "sideways"}]),
    "page size not offered": _set("grid.page_size", 100),
    "unsupported page size": _set("grid.page_sizes", [25, 5000]),
    "unknown output": _set("outputs", ["excel", "csv"]),
    "bad id": _set("id", "Stock Pieces"),
    "version zero": _set("version", 0),
    "version as text": _set("version", "1"),
    "version as bool": _set("version", True),
    "future schema": _set("schema_version", 2),
    "long name": _set("name", "n" * 121),
    "control character": _set("name", "Stock\x00pieces"),
    "bad permission": _set("permission", "Report View"),
    "missing columns": _set("columns", []),
    "too many columns": _set("columns", [{"id": "piece_no", "label": "P"}] * 61),
    "bad width": _set("columns.4.width", 10_000),
}


@pytest.mark.parametrize("case", list(INVALID))
def test_invalid_manifests_are_refused(case):
    from core.reports.manifest import ManifestError, validate

    validate(manifest())  # control: the base manifest is valid
    bad = copy.deepcopy(manifest())
    INVALID[case](bad)
    with pytest.raises(ManifestError):
        validate(bad)


@pytest.mark.parametrize("raw", [None, [], "manifest", 7, {"schema_version": 1}])
def test_non_manifests_are_refused(raw):
    from core.reports.manifest import ManifestError, validate

    with pytest.raises(ManifestError):
        validate(raw)


def test_publish_refuses_invalid_and_stores_nothing(rep, tmp_path):
    rep.grant(rep.clerk)
    with pytest.raises(CommandError):
        rep.publish(manifest(sql="SELECT 1"))
    huge = tmp_path / "huge.json"
    huge.write_text(json.dumps(manifest(name="x", pad="y" * 70_000)), encoding="utf-8")
    with pytest.raises(CommandError):
        call_command("publish_report", "site-a", str(huge))
    with pytest.raises(CommandError):
        rep.publish(manifest(), site="no-such-site")
    assert rep.report_ids(rep.ready(rep.clerk)) == []


# ---------------------------------------------------------------- 9: stale stored manifest
def test_stale_stored_manifest_is_hidden(rep):
    from core.reports.models import ReportDefinition

    rep.grant(rep.clerk)
    rep.grant(rep.clerk, "report.old.view")
    rep.publish(manifest())
    stale = manifest(id="old_report", permission="report.old.view", columns=[{"id": "gsm", "label": "GSM"}])
    ReportDefinition.objects.using(rep.db).create(
        tenant=rep.ta, report_id="old_report", version=1, permission="report.old.view", manifest=stale
    )  # written behind validation's back, as if the registry had since dropped the column
    t = rep.ready(rep.clerk)
    assert rep.report_ids(t) == ["stock_pieces"]
    problem(rep.call(t, "get", "/api/v1/reports/old_report/manifest"), 404, "NOT_FOUND")


# ---------------------------------------------------------------- 10: context
def test_reports_require_context(rep):
    rep.grant(rep.clerk)
    rep.publish(manifest())
    t = rep.token(rep.clerk)
    problem(rep.call(t, "get", "/api/v1/reports"), 403, "CONTEXT_REQUIRED")
    problem(rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest"), 403, "CONTEXT_REQUIRED")
    problem(rep.env.api("not-a-token", "/api/v1/reports"), 401, "AUTH_TOKEN_INVALID")


# ---------------------------------------------------------------- 11: runtime role is read-only on definitions
def test_runtime_role_cannot_write_definitions(rep):
    from django.conf import settings

    rep.publish(manifest())
    info = rep.env.tenant_dbs["site-a"]
    d = settings.DATABASES["default"]
    with psycopg.connect(
        dbname=info["db"], user=info["role"], password=info["password"], host=d["HOST"], port=d["PORT"]
    ) as conn:
        conn.execute("SELECT set_config('app.tenant_id', %s, false)", [str(rep.ta.pk)])
        assert conn.execute("SELECT count(*) FROM reports_reportdefinition").fetchone() == (1,)  # control: reads
        for statement in (
            "UPDATE reports_reportdefinition SET permission = 'x'",
            "DELETE FROM reports_reportdefinition",
            "TRUNCATE reports_reportdefinition",
        ):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                conn.execute(statement)
            conn.rollback()
            conn.execute("SELECT set_config('app.tenant_id', %s, false)", [str(rep.ta.pk)])


# ---------------------------------------------------------------- 12: tenant down
def test_tenant_down_is_503(rep):
    rep.grant(rep.clerk)
    rep.publish(manifest())
    t = rep.ready(rep.clerk)
    rep.ta.routing_state = "suspended"
    rep.ta.save(update_fields=["routing_state"])
    problem(rep.call(t, "get", "/api/v1/reports"), 503, "TENANT_UNAVAILABLE")
    problem(rep.call(t, "get", "/api/v1/reports/stock_pieces/manifest"), 503, "TENANT_UNAVAILABLE")
