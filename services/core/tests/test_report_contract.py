"""M3 close-out: the report API (T07 to T11) matches packages/contracts/openapi/v1.json. Written BEFORE the fix.

A real report flow (catalogue, manifest, options, search, page, group, drill, preferences, favourite, opened, problems)
is checked against the schema the contract names for that path, method and status, requests as well as responses.
The contract uses a small JSON Schema subset, so a small checker is enough; an unknown keyword fails instead of being
silently skipped.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from core.problems import MESSAGES
from tests.test_contracts_and_seed import OPENAPI_PATH
from tests.test_report_groups import grp  # noqa: F401  (fixture)
from tests.test_report_paging import pg  # noqa: F401  (fixture)
from tests.test_report_search import srch  # noqa: F401  (fixture)
from tests.test_reports import rep  # noqa: F401  (fixture)

SPEC: dict[str, Any] = json.loads(OPENAPI_PATH.read_text())
KNOWN = {
    "$ref", "type", "required", "properties", "additionalProperties", "items", "enum", "minimum", "maximum",
    "minLength", "maxLength", "minItems", "maxItems", "pattern", "format", "description", "x-temp-schema",
}  # fmt: skip
PY_TYPES: dict[str, type | tuple[type, ...]] = {"object": dict, "array": list, "string": str, "boolean": bool}


def _ref(ref: str) -> Any:
    node: Any = SPEC
    for part in ref.removeprefix("#/").split("/"):
        node = node[part]
    return node


def _is(value: Any, name: str) -> bool:
    if name == "null":
        return value is None
    if name in ("integer", "number"):
        return type(value) is int or (name == "number" and type(value) is float)
    return isinstance(value, PY_TYPES[name])


def check(value: Any, schema: dict[str, Any], where: str = "$") -> None:
    assert set(schema) <= KNOWN, f"{where}: the checker does not understand {sorted(set(schema) - KNOWN)}"
    if "$ref" in schema:
        check(value, _ref(schema["$ref"]), where)
        return
    if "type" in schema:
        names = [schema["type"]] if isinstance(schema["type"], str) else schema["type"]
        assert any(_is(value, n) for n in names), f"{where}: {value!r} is not {names}"
    if "enum" in schema:
        assert value in schema["enum"], f"{where}: {value!r} is not one of {schema['enum']}"
    if isinstance(value, str):
        assert len(value) >= schema.get("minLength", 0), f"{where}: too short"
        assert len(value) <= schema.get("maxLength", len(value)), f"{where}: too long"
        assert "pattern" not in schema or re.search(schema["pattern"], value), f"{where}: {value!r} !~ pattern"
    if type(value) is int:
        assert schema.get("minimum", value) <= value <= schema.get("maximum", value), f"{where}: {value} out of range"
    if isinstance(value, dict):
        for key in schema.get("required", []):
            assert key in value, f"{where}: missing {key}"
        props, extra = schema.get("properties", {}), schema.get("additionalProperties", True)
        for key, item in value.items():
            if key in props:
                check(item, props[key], f"{where}.{key}")
            else:
                assert extra is not False, f"{where}: {key} is not in the contract"
                if isinstance(extra, dict):
                    check(item, extra, f"{where}.{key}")
    if isinstance(value, list):
        assert schema.get("minItems", 0) <= len(value) <= schema.get("maxItems", len(value)), f"{where}: length"
        for i, item in enumerate(value):
            check(item, schema.get("items", {}), f"{where}[{i}]")


def _operation(template: str, method: str) -> dict[str, Any]:
    assert template in SPEC["paths"], f"{template} is not in the contract"
    assert method in SPEC["paths"][template], f"{method.upper()} {template} is not in the contract"
    operation: dict[str, Any] = SPEC["paths"][template][method]
    return operation


def call(grp: Any, t: str, method: str, path: str, template: str, body: Any = None, status: int = 200) -> Any:  # noqa: F811
    operation = _operation(template, method)
    if body is not None:
        request = operation["requestBody"]["content"]["application/json"]["schema"]
        check(body, request, f"request {method.upper()} {template}")
    r = grp.call(t, method, path, body) if body is not None else grp.call(t, method, path)
    assert r.status_code == status, r.content
    response = operation["responses"].get(str(status))
    assert response is not None, f"{method.upper()} {template} lists no {status} response"
    response = _ref(response["$ref"]) if "$ref" in response else response
    if status == 204:
        assert not r.content and "content" not in response
        return None
    media = "application/problem+json" if status >= 400 else "application/json"
    check(r.json(), response["content"][media]["schema"], f"{status} {method.upper()} {template}")
    return r.json()


def test_report_flow_matches_the_contract(grp):  # noqa: F811
    grp.five()
    t = grp.ready_groups()
    reports, snapshots = "/api/v1/reports/{id}", "/api/v1/snapshots/{id}"
    stock = "/api/v1/reports/stock_pieces"

    call(grp, t, "put", f"{stock}/favourite", f"{reports}/favourite", status=204)
    call(grp, t, "post", f"{stock}/opened", f"{reports}/opened", status=204)
    catalogue = call(grp, t, "get", "/api/v1/reports", "/api/v1/reports")
    assert catalogue["favourites"] and catalogue["recents"]
    call(grp, t, "get", f"{stock}/manifest", f"{reports}/manifest")
    call(grp, t, "post", f"{stock}/options", f"{reports}/options", {"parameter": "design", "filters": {}})

    found = call(grp, t, "post", f"{stock}/search", f"{reports}/search", {"search_seq": 1, "filters": {}})
    sid = found["snapshot_id"]
    snapshot = f"/api/v1/snapshots/{sid}"
    call(grp, t, "post", f"{snapshot}/page", f"{snapshots}/page", {"page_size": 10, "page": 1})
    call(grp, t, "post", f"{snapshot}/page", f"{snapshots}/page", {"page_size": 10, "around": found["rows"][0]["id"]})
    grouped = call(
        grp, t, "post", f"{snapshot}/group", f"{snapshots}/group", {"dimensions": ["lot"], "page_size": 10, "page": 1}
    )
    key = grouped["groups"][0]["key"]
    call(grp, t, "post", f"{snapshot}/drill", f"{snapshots}/drill", {"group_key": key, "page_size": 10, "page": 1})

    call(grp, t, "get", f"{stock}/preferences", f"{reports}/preferences")
    call(grp, t, "patch", f"{stock}/preferences", f"{reports}/preferences", {"frozen": 1, "widths": {"piece_no": 150}})
    call(grp, t, "delete", f"{stock}/favourite", f"{reports}/favourite", status=204)

    call(grp, t, "get", "/api/v1/reports/no_such_report/manifest", f"{reports}/manifest", status=404)
    call(
        grp, t, "post", f"{stock}/search", f"{reports}/search", {"search_seq": 1, "filters": {"quality": 7}}, status=400
    )
    call(grp, t, "post", f"{stock}/search", f"{reports}/search", {"search_seq": 1, "filters": {}}, status=409)


def test_every_problem_code_core_returns_is_in_the_contract():
    listed = set(SPEC["components"]["schemas"]["ProblemDetails"]["properties"]["code"]["enum"])
    assert set(MESSAGES) - listed == set()


@pytest.mark.parametrize(
    ("value", "schema", "message"),
    [
        ("7", {"type": "integer"}, "is not"),
        ({}, {"type": "object", "required": ["id"]}, "missing id"),
        ({"x": 1}, {"type": "object", "additionalProperties": False}, "not in the contract"),
        ("1.5", {"type": "string", "pattern": "^-?[0-9]+\\.[0-9]{2}$"}, "pattern"),
        ([1], {"type": "array", "items": {"type": "string"}}, "is not"),
        (1, {"oneOf": []}, "does not understand"),
    ],
)
def test_checker_rejects(value, schema, message):
    with pytest.raises(AssertionError, match=message):
        check(value, schema)
