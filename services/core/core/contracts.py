"""Pure-Python OpenAPI 3.1 and TEMP DTO fixture validator (ADR-05, T02).

This module accepts explicit paths or in-memory payloads and never reads
``../../packages/contracts`` at import time so Docker builds scoped to
``services/core`` remain self-contained.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

# Real-world input rules (review of T02, 18 Dec 2026).
# ASCII digits only: Python's \d also matches Gujarati, Devanagari and Arabic-Indic digits, and a regional keyboard in
# Surat produces exactly those. Always fullmatch: "$" accepts a trailing newline. Sizes are bounded so one request
# cannot carry a million-digit number or a 100 KB identifier.
DECIMAL_STRING_RE = re.compile(r"-?[0-9]{1,15}\.[0-9]{2,6}")
# Opaque ID: 4 to 64 characters; no spaces, slashes, newlines or control characters.
OPAQUE_ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{3,63}")
UTC_TIMESTAMP_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?Z")
CODE_STRING_RE = re.compile(r"[0-9A-Za-z-]{1,32}")
LEADING_ZERO_CODE_RE = re.compile(r"0[0-9A-Za-z-]+")

PLATFORM_SCHEMAS: frozenset[str] = frozenset({"ProblemDetails", "HealthStatus", "ReadyStatus"})

# The snapshot a Manual Search returns (T08); the permission epoch travels in the X-Permission-Epoch header.
REQUIRED_SNAPSHOT_FIELDS: tuple[str, ...] = (
    "snapshot_id",
    "report_id",
    "manifest_version",
    "context",
    "filters",
    "watermark",
    "expires_at",
    "summary",
    "total_rows",
    "page_size",
    "rows",
)

REQUIRED_PROBLEM_FIELDS: tuple[str, ...] = (
    "type",
    "title",
    "status",
    "code",
    "detail",
    "request_id",
    "retryable",
)

REQUIRED_ERROR_CODES: frozenset[str] = frozenset(
    {
        "INVALID_INPUT",
        "UNAUTHENTICATED",
        "FORBIDDEN",
        "STALE_PERMISSION",
        "STALE_SNAPSHOT",
        "SYNC_PENDING",
        "CONFLICT",
        "LIMIT_REACHED",
        "PROVIDER_UNAVAILABLE",
        "AUTH_INVALID_CREDENTIALS",
        "AUTH_REQUIRED",
        "AUTH_TOKEN_INVALID",
        "AUTH_SESSION_ENDED",
        "AUTH_SESSION_EXPIRED",
        "PERMISSION_DENIED",
        "TENANT_ACCESS_DENIED",
        "AUTH_RATE_LIMITED",
        "AUTH_VERIFIER_UNAVAILABLE",
        "AUTH_UNAVAILABLE",
        "AI_UNAVAILABLE",
        "SERVICE_UNAUTHORIZED",
        "NOT_FOUND",
        "METHOD_NOT_ALLOWED",
        "INTERNAL_ERROR",
    }
)

REQUIRED_OPENAPI_ENDPOINTS: dict[str, tuple[str, ...]] = {
    "/api/v1/auth/login": ("post",),
    "/api/v1/auth/refresh": ("post",),
    "/api/v1/auth/logout": ("post",),
    "/api/v1/contexts": ("get",),
    "/api/v1/contexts/select": ("post",),
    "/api/v1/reports": ("get",),
    "/api/v1/reports/{id}/manifest": ("get",),
    "/api/v1/reports/{id}/search": ("post",),
    "/api/v1/snapshots/{id}/page": ("post",),
    "/api/v1/snapshots/{id}/drill": ("post",),
    "/api/v1/snapshots/{id}/group": ("post",),
    "/api/v1/snapshots/{id}/exports": ("post",),
    "/api/v1/preferences": ("get", "patch"),
    "/api/v1/admin/activity": ("get",),
    "/api/v1/communication/settings": ("get", "patch"),
    "/api/v1/communication/audit": ("get",),
    "/api/v1/ai/tasks": ("post",),
    "/api/v1/ai/tasks/{id}": ("get",),
    "/api/v1/smart-entry/drafts": ("post",),
    "/api/v1/smart-entry/{id}/approve": ("post",),
    "/api/v1/smart-entry/{id}/export": ("post",),
    "/api/v1/billing/wallet": ("get",),
    "/api/v1/billing/webhooks": ("post",),
    "/sync/v1/events": ("post",),
    "/sync/v1/commands": ("get", "post"),
    "/healthz": ("get",),
    "/readyz": ("get",),
}

EXPECTED_FIVE_PIECES: tuple[tuple[str, str, str, str, str], ...] = (
    ("P001", "Cotton 60", "D101", "Red", "101.50"),
    ("P002", "Rayon 40", "D102", "Blue", "102.50"),
    ("P003", "Cotton 80", "D103", "Green", "101.00"),
    ("P004", "Polyester", "D104", "Yellow", "109.00"),
    ("P005", "Linen", "D105", "Black", "120.25"),
)


class ContractValidationError(ValueError):
    """Raised when an OpenAPI contract or TEMP DTO fixture violates canonical rules."""


def validate_opaque_id(value: Any, *, field_name: str = "id") -> str:
    if not isinstance(value, str) or not OPAQUE_ID_RE.fullmatch(value):
        raise ContractValidationError(
            f"{field_name} must be an opaque ID of 4 to 64 letters, digits, dot, dash, colon or underscore"
        )
    return value


def validate_decimal_string(value: Any, *, field_name: str = "amount") -> Decimal:
    if isinstance(value, bool | int | float) or not isinstance(value, str):
        raise ContractValidationError(f"{field_name} must be a decimal string, never a JSON number")
    if not DECIMAL_STRING_RE.fullmatch(value):
        raise ContractValidationError(
            f"{field_name}={value!r} must be ASCII digits with 2 to 6 decimals and at most 15 integer digits"
        )
    try:
        return Decimal(value)
    except InvalidOperation as exc:
        raise ContractValidationError(f"{field_name}={value!r} is not a valid Decimal") from exc


def validate_code_string(value: Any, *, field_name: str = "code", require_leading_zero: bool = False) -> str:
    if isinstance(value, bool | int | float) or not isinstance(value, str):
        raise ContractValidationError(f"{field_name} must be a string preserving leading zeros")
    if not CODE_STRING_RE.fullmatch(value):
        raise ContractValidationError(f"{field_name}={value!r} contains invalid code characters")
    if require_leading_zero and not LEADING_ZERO_CODE_RE.fullmatch(value):
        raise ContractValidationError(f"{field_name}={value!r} must preserve a leading zero")
    return value


def validate_utc_timestamp(value: Any, *, field_name: str = "timestamp") -> str:
    if not isinstance(value, str) or not UTC_TIMESTAMP_RE.fullmatch(value):
        raise ContractValidationError(f"{field_name}={value!r} must be a UTC ISO-8601 timestamp ending in Z")
    try:
        datetime.strptime(value[:19], "%Y-%m-%dT%H:%M:%S")  # the shape is right; is it a real date and time?
    except ValueError:
        raise ContractValidationError(f"{field_name}={value!r} is not a real calendar date and time") from None
    return value


def validate_version_and_epoch(record: dict[str, Any], *, context: str) -> None:
    version = record.get("version")
    source_epoch = record.get("source_epoch")
    if isinstance(version, bool) or not isinstance(version, int) or version < 1:
        raise ContractValidationError(f"{context}.version must be an integer >= 1")
    if isinstance(source_epoch, bool) or not isinstance(source_epoch, int) or source_epoch < 0:
        raise ContractValidationError(f"{context}.source_epoch must be an integer >= 0")


def validate_problem_details(payload: Any) -> None:
    if not isinstance(payload, dict):
        raise ContractValidationError("ProblemDetails payload must be a JSON object")
    missing = [field for field in REQUIRED_PROBLEM_FIELDS if field not in payload]
    if missing:
        raise ContractValidationError(f"ProblemDetails missing required fields: {missing}")
    if not isinstance(payload["type"], str) or not payload["type"].strip():
        raise ContractValidationError("ProblemDetails.type must be a non-empty string")
    if not isinstance(payload["title"], str) or not payload["title"].strip():
        raise ContractValidationError("ProblemDetails.title must be a non-empty string")
    status = payload["status"]
    if isinstance(status, bool) or not isinstance(status, int) or not (400 <= status <= 599):
        raise ContractValidationError("ProblemDetails.status must be an HTTP 4xx/5xx integer")
    code = payload["code"]
    if not isinstance(code, str) or code not in REQUIRED_ERROR_CODES:
        raise ContractValidationError(f"ProblemDetails.code={code!r} is not in canonical error codes")
    if not isinstance(payload["detail"], str) or not payload["detail"].strip():
        raise ContractValidationError("ProblemDetails.detail must be a non-empty string")
    if not isinstance(payload["request_id"], str) or not payload["request_id"].strip():
        raise ContractValidationError("ProblemDetails.request_id must be a non-empty string")
    if not isinstance(payload["retryable"], bool):
        raise ContractValidationError("ProblemDetails.retryable must be a boolean")


def _count(value: Any, field_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ContractValidationError(f"{field_name} must be an integer >= 0")
    return value


def validate_snapshot_response(payload: Any) -> None:
    if not isinstance(payload, dict):
        raise ContractValidationError("SnapshotResponse must be a JSON object")
    missing = [field for field in REQUIRED_SNAPSHOT_FIELDS if field not in payload]
    if missing:
        raise ContractValidationError(f"SnapshotResponse missing required fields: {missing}")

    validate_opaque_id(payload["snapshot_id"], field_name="snapshot_id")
    manifest_version = payload["manifest_version"]
    if isinstance(manifest_version, bool) or not isinstance(manifest_version, int) or manifest_version < 1:
        raise ContractValidationError("SnapshotResponse.manifest_version must be an integer >= 1")

    context = payload["context"]
    if not isinstance(context, dict):
        raise ContractValidationError("SnapshotResponse.context must be an object")
    for key in ("company_id", "branch_id", "financial_year_id"):
        validate_opaque_id(context.get(key), field_name=f"context.{key}")
    if context.get("outlet_id") is not None:
        validate_opaque_id(context["outlet_id"], field_name="context.outlet_id")
    if not isinstance(payload["filters"], dict):
        raise ContractValidationError("SnapshotResponse.filters must be an object")

    validate_utc_timestamp(payload["watermark"], field_name="watermark")
    validate_utc_timestamp(payload["expires_at"], field_name="expires_at")

    summary = payload["summary"]
    if not isinstance(summary, list):
        raise ContractValidationError("SnapshotResponse.summary must be a list of summary lines")
    for i, line in enumerate(summary):
        if not isinstance(line, dict) or not {"id", "label", "op", "value"} <= line.keys():
            raise ContractValidationError(f"summary[{i}] must have id, label, op and value")
        if line["op"] == "count":
            _count(line["value"], f"summary[{i}].value")
        elif line["value"] is not None:
            validate_decimal_string(line["value"], field_name=f"summary[{i}].value")

    total_rows = _count(payload["total_rows"], "SnapshotResponse.total_rows")
    rows = payload["rows"]
    if not isinstance(rows, list) or len(rows) > total_rows:
        raise ContractValidationError("SnapshotResponse.rows must be a list no longer than total_rows")
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ContractValidationError(f"rows[{i}] must be an object")
        validate_opaque_id(row.get("id"), field_name=f"rows[{i}].id")


def validate_piece_record(piece: Any, *, index: int) -> Decimal:
    if not isinstance(piece, dict):
        raise ContractValidationError(f"temp_piece[{index}] must be an object")
    for id_field in ("piece_id", "tenant_id", "company_id", "branch_id", "outlet_id", "fiscal_year_id"):
        validate_opaque_id(piece.get(id_field), field_name=f"temp_piece[{index}].{id_field}")
    validate_code_string(piece.get("piece_code"), field_name=f"temp_piece[{index}].piece_code")
    validate_code_string(piece.get("lot_code"), field_name=f"temp_piece[{index}].lot_code", require_leading_zero=True)
    for text_field in ("quality", "design", "colour"):
        val = piece.get(text_field)
        if not isinstance(val, str) or not val.strip():
            raise ContractValidationError(f"temp_piece[{index}].{text_field} must be a non-empty string")
    qty = validate_decimal_string(piece.get("quantity"), field_name=f"temp_piece[{index}].quantity")
    if not isinstance(piece.get("unit"), str) or not piece["unit"].strip():
        raise ContractValidationError(f"temp_piece[{index}].unit must be a non-empty string")
    validate_decimal_string(piece.get("rate_amount"), field_name=f"temp_piece[{index}].rate_amount")
    if not isinstance(piece.get("currency"), str) or not piece["currency"].strip():
        raise ContractValidationError(f"temp_piece[{index}].currency must be a non-empty string")
    validate_version_and_epoch(piece, context=f"temp_piece[{index}]")
    validate_utc_timestamp(piece.get("recorded_at"), field_name=f"temp_piece[{index}].recorded_at")
    return qty


def validate_openapi_contract(spec: dict[str, Any]) -> None:
    if not isinstance(spec, dict):
        raise ContractValidationError("OpenAPI document must be a JSON object")
    version = spec.get("openapi")
    if not isinstance(version, str) or not version.startswith("3.1."):
        raise ContractValidationError(f"OpenAPI version must be 3.1.x, got {version!r}")

    paths = spec.get("paths")
    if not isinstance(paths, dict):
        raise ContractValidationError("OpenAPI spec missing 'paths'")

    for path, methods in REQUIRED_OPENAPI_ENDPOINTS.items():
        path_item = paths.get(path)
        if not isinstance(path_item, dict):
            raise ContractValidationError(f"OpenAPI spec missing required path {path}")
        for method in methods:
            if method not in path_item or not isinstance(path_item[method], dict):
                raise ContractValidationError(f"OpenAPI spec missing required method {method.upper()} {path}")

    components = spec.get("components")
    if not isinstance(components, dict):
        raise ContractValidationError("OpenAPI spec missing 'components'")
    schemas = components.get("schemas")
    if not isinstance(schemas, dict) or not schemas:
        raise ContractValidationError("OpenAPI spec missing 'components.schemas'")

    problem_schema = schemas.get("ProblemDetails")
    if not isinstance(problem_schema, dict):
        raise ContractValidationError("OpenAPI components.schemas missing ProblemDetails")
    problem_required = set(problem_schema.get("required", []))
    missing_problem = set(REQUIRED_PROBLEM_FIELDS) - problem_required
    if missing_problem:
        raise ContractValidationError(f"ProblemDetails schema missing required fields: {sorted(missing_problem)}")
    code_prop = problem_schema.get("properties", {}).get("code", {})
    code_enum = set(code_prop.get("enum", []))
    missing_codes = REQUIRED_ERROR_CODES - code_enum
    if missing_codes:
        raise ContractValidationError(f"ProblemDetails.code missing canonical error codes: {sorted(missing_codes)}")

    snapshot_schema = schemas.get("SnapshotResponse")
    if not isinstance(snapshot_schema, dict):
        raise ContractValidationError("OpenAPI components.schemas missing SnapshotResponse")
    snapshot_required = set(snapshot_schema.get("required", []))
    missing_snapshot = set(REQUIRED_SNAPSHOT_FIELDS) - snapshot_required
    if missing_snapshot:
        raise ContractValidationError(f"SnapshotResponse schema missing required fields: {sorted(missing_snapshot)}")

    for schema_name, schema_def in schemas.items():
        if not isinstance(schema_def, dict):
            raise ContractValidationError(f"Schema {schema_name} must be an object")
        if schema_name in PLATFORM_SCHEMAS:
            continue
        if schema_def.get("x-temp-schema") is not True:
            raise ContractValidationError(f"Business schema {schema_name} must declare x-temp-schema: true")
        desc = schema_def.get("description", "")
        if not isinstance(desc, str) or "TEMP" not in desc:
            raise ContractValidationError(f"Business schema {schema_name} description must contain 'TEMP'")
        props = schema_def.get("properties", {})
        if isinstance(props, dict):
            for prop_name, prop_def in props.items():
                if not isinstance(prop_def, dict):
                    continue
                if any(tok in prop_name for tok in ("quantity", "amount", "sum", "avg")) and (
                    prop_def.get("type") in ("number", "integer")
                ):
                    bad_type = prop_def["type"]
                    raise ContractValidationError(
                        f"Schema {schema_name}.{prop_name} must use decimal string encoding, not JSON {bad_type}"
                    )


def validate_temp_fixtures(fixtures: dict[str, Any]) -> None:
    if not isinstance(fixtures, dict):
        raise ContractValidationError("Fixtures payload must be a JSON object")

    required_top = (
        "temp_tenant",
        "temp_company",
        "temp_branch",
        "temp_outlet",
        "temp_fiscal_year",
        "temp_user",
        "temp_piece",
        "temp_report_fixture",
        "snapshot_response",
        "problem_details",
    )
    for key in required_top:
        if key not in fixtures:
            raise ContractValidationError(f"Fixtures missing required top-level key {key!r}")

    for list_key in ("temp_tenant", "temp_company", "temp_branch", "temp_outlet", "temp_fiscal_year", "temp_user"):
        if not isinstance(fixtures[list_key], list):
            raise ContractValidationError(f"Fixtures key {list_key!r} must be a list")

    for idx, tenant in enumerate(fixtures["temp_tenant"]):
        validate_opaque_id(tenant.get("tenant_id"), field_name=f"temp_tenant[{idx}].tenant_id")
        validate_code_string(
            tenant.get("tenant_code"), field_name=f"temp_tenant[{idx}].tenant_code", require_leading_zero=True
        )
        validate_version_and_epoch(tenant, context=f"temp_tenant[{idx}]")
        validate_utc_timestamp(tenant.get("created_at"), field_name=f"temp_tenant[{idx}].created_at")

    for idx, company in enumerate(fixtures["temp_company"]):
        validate_opaque_id(company.get("company_id"), field_name=f"temp_company[{idx}].company_id")
        validate_opaque_id(company.get("tenant_id"), field_name=f"temp_company[{idx}].tenant_id")
        validate_code_string(
            company.get("company_code"), field_name=f"temp_company[{idx}].company_code", require_leading_zero=True
        )
        validate_version_and_epoch(company, context=f"temp_company[{idx}]")
        validate_utc_timestamp(company.get("created_at"), field_name=f"temp_company[{idx}].created_at")

    for idx, branch in enumerate(fixtures["temp_branch"]):
        validate_opaque_id(branch.get("branch_id"), field_name=f"temp_branch[{idx}].branch_id")
        validate_opaque_id(branch.get("tenant_id"), field_name=f"temp_branch[{idx}].tenant_id")
        validate_opaque_id(branch.get("company_id"), field_name=f"temp_branch[{idx}].company_id")
        validate_code_string(
            branch.get("branch_code"), field_name=f"temp_branch[{idx}].branch_code", require_leading_zero=True
        )
        validate_version_and_epoch(branch, context=f"temp_branch[{idx}]")
        validate_utc_timestamp(branch.get("created_at"), field_name=f"temp_branch[{idx}].created_at")

    for idx, outlet in enumerate(fixtures["temp_outlet"]):
        validate_opaque_id(outlet.get("outlet_id"), field_name=f"temp_outlet[{idx}].outlet_id")
        validate_opaque_id(outlet.get("tenant_id"), field_name=f"temp_outlet[{idx}].tenant_id")
        validate_opaque_id(outlet.get("branch_id"), field_name=f"temp_outlet[{idx}].branch_id")
        validate_code_string(
            outlet.get("outlet_code"), field_name=f"temp_outlet[{idx}].outlet_code", require_leading_zero=True
        )
        validate_version_and_epoch(outlet, context=f"temp_outlet[{idx}]")
        validate_utc_timestamp(outlet.get("created_at"), field_name=f"temp_outlet[{idx}].created_at")

    for idx, fy in enumerate(fixtures["temp_fiscal_year"]):
        validate_opaque_id(fy.get("fiscal_year_id"), field_name=f"temp_fiscal_year[{idx}].fiscal_year_id")
        validate_opaque_id(fy.get("tenant_id"), field_name=f"temp_fiscal_year[{idx}].tenant_id")
        validate_opaque_id(fy.get("company_id"), field_name=f"temp_fiscal_year[{idx}].company_id")
        validate_code_string(
            fy.get("year_code"), field_name=f"temp_fiscal_year[{idx}].year_code", require_leading_zero=True
        )
        validate_utc_timestamp(fy.get("starts_at"), field_name=f"temp_fiscal_year[{idx}].starts_at")
        validate_utc_timestamp(fy.get("ends_at"), field_name=f"temp_fiscal_year[{idx}].ends_at")
        validate_version_and_epoch(fy, context=f"temp_fiscal_year[{idx}]")

    for idx, user in enumerate(fixtures["temp_user"]):
        validate_opaque_id(user.get("user_id"), field_name=f"temp_user[{idx}].user_id")
        validate_opaque_id(user.get("tenant_id"), field_name=f"temp_user[{idx}].tenant_id")
        if "password" in user or "password_hash" in user or "passwordhash" in user:
            raise ContractValidationError("temp_user fixture must never store passwords or hashes")
        validate_version_and_epoch(user, context=f"temp_user[{idx}]")
        validate_utc_timestamp(user.get("updated_at"), field_name=f"temp_user[{idx}].updated_at")

    pieces = fixtures["temp_piece"]
    if not isinstance(pieces, list) or len(pieces) != 5:
        raise ContractValidationError("temp_piece fixture must contain exactly the 5 canonical fixture pieces")

    total = Decimal("0.00")
    observed: list[tuple[str, str, str, str, str]] = []
    for idx, piece in enumerate(pieces):
        qty = validate_piece_record(piece, index=idx)
        total += qty
        observed.append(
            (
                piece["piece_code"],
                piece["quality"],
                piece["design"],
                piece["colour"],
                piece["quantity"],
            )
        )

    if tuple(observed) != EXPECTED_FIVE_PIECES:
        raise ContractValidationError("temp_piece does not match canonical 5-piece P001-P005 textile fixture")
    avg = (total / Decimal(len(pieces))).quantize(Decimal("0.01"))
    if total != Decimal("534.25") or avg != Decimal("106.85"):
        raise ContractValidationError(f"5-piece fixture parity mismatch: sum={total}, avg={avg}")

    report_fixture = fixtures["temp_report_fixture"]
    if not isinstance(report_fixture, dict):
        raise ContractValidationError("temp_report_fixture must be an object")
    validate_opaque_id(report_fixture.get("fixture_id"), field_name="temp_report_fixture.fixture_id")
    validate_opaque_id(report_fixture.get("tenant_id"), field_name="temp_report_fixture.tenant_id")
    validate_code_string(
        report_fixture.get("report_code"),
        field_name="temp_report_fixture.report_code",
        require_leading_zero=True,
    )
    if report_fixture.get("expected_count") != 5:
        raise ContractValidationError("temp_report_fixture.expected_count must equal 5")
    if validate_decimal_string(report_fixture.get("expected_sum"), field_name="expected_sum") != Decimal("534.25"):
        raise ContractValidationError("temp_report_fixture.expected_sum must equal '534.25'")
    if validate_decimal_string(report_fixture.get("expected_avg"), field_name="expected_avg") != Decimal("106.85"):
        raise ContractValidationError("temp_report_fixture.expected_avg must equal '106.85'")
    validate_version_and_epoch(report_fixture, context="temp_report_fixture")
    validate_utc_timestamp(report_fixture.get("created_at"), field_name="temp_report_fixture.created_at")

    snapshot = fixtures["snapshot_response"]
    validate_snapshot_response(snapshot)
    by_op = {line["op"]: line["value"] for line in snapshot["summary"]}
    if (by_op.get("count"), by_op.get("sum"), by_op.get("avg")) != (5, "534.25", "106.85"):
        raise ContractValidationError("snapshot_response summary must be the 5-piece fixture: 5, '534.25', '106.85'")

    problems = fixtures["problem_details"]
    if not isinstance(problems, list) or not problems:
        raise ContractValidationError("problem_details fixture must be a non-empty list")
    for problem in problems:
        validate_problem_details(problem)


def validate_contract_files(openapi_path: Path, fixtures_path: Path) -> None:
    spec = json.loads(openapi_path.read_text(encoding="utf-8"))
    fixtures = json.loads(fixtures_path.read_text(encoding="utf-8"))
    validate_openapi_contract(spec)
    validate_temp_fixtures(fixtures)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate canonical OpenAPI v1 contract and TEMP DTO fixtures.")
    parser.add_argument("--openapi", type=Path, required=True, help="Path to packages/contracts/openapi/v1.json")
    parser.add_argument(
        "--fixtures",
        type=Path,
        required=True,
        help="Path to packages/contracts/fixtures/temp_dtos.json",
    )
    args = parser.parse_args(argv)
    validate_contract_files(args.openapi, args.fixtures)
    print(f"OK: validated {args.openapi} and {args.fixtures}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
