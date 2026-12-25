"""TEMP HTTP behaviour for the synthetic change feed (schema tag TEMP-SYNTHETIC-v1).

Framework-free on purpose: this module does not import FastAPI, so it can be tested
without installing new packages. A thin FastAPI route will call `handle_changes_request`
once the framework wiring is approved. Error bodies use the same problem+json shape as
aisync/problems.py.

SHORTCUT: MESSAGES below copies the wording from aisync/problems.py to avoid importing
FastAPI here. Remove the copy when the FastAPI route is wired in.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

from aisync.sources.base import ChangeSource
from aisync.sources.synthetic import InMemorySource
from aisync.synthetic.feed import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    FeedError,
    SyntheticRecord,
)

ALLOWED_PARAMS: frozenset[str] = frozenset({"tenant_id", "cursor", "page_size"})
MAX_PARAM_VALUE_LENGTH = 128
MAX_REQUEST_ID_LENGTH = 64

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{8,64}$")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")

MESSAGES = {
    "VALIDATION_ERROR": "Some details are missing or invalid.",
}


def _problem(request_id: str, status: int, code: str) -> dict[str, Any]:
    return {
        "type": "https://errors.isolutions.example/" + code.lower().replace("_", "-"),
        "title": code.replace("_", " ").capitalize(),
        "status": status,
        "code": code,
        "detail": MESSAGES[code],
        "request_id": request_id,
        "retryable": status in (429, 503),
    }


def _check_request_id(request_id: object) -> str:
    if not isinstance(request_id, str) or not _REQUEST_ID_RE.fullmatch(request_id):
        raise FeedError("request_id has an invalid format")
    return request_id


def _check_query(query: Mapping[str, Sequence[str]]) -> dict[str, str]:
    """Fail closed: unknown names, repeated names, empty values and control characters are refused."""
    unknown = set(query) - ALLOWED_PARAMS
    if unknown:
        raise FeedError("unknown query parameter")
    flat: dict[str, str] = {}
    for name, values in query.items():
        if len(values) != 1:
            raise FeedError("each query parameter may appear only once")
        value = values[0]
        if not isinstance(value, str) or value == "":
            raise FeedError("query parameter values must be non-empty text")
        if len(value) > MAX_PARAM_VALUE_LENGTH or _CONTROL_CHARS_RE.search(value):
            raise FeedError("query parameter value is not allowed")
        flat[name] = value
    if "tenant_id" not in flat:
        raise FeedError("tenant_id is required")
    return flat


def _parse_page_size(raw: str | None) -> int:
    if raw is None:
        return DEFAULT_PAGE_SIZE
    if not raw.isdigit():
        raise FeedError("page_size must be a whole number")
    value = int(raw)
    if not 1 <= value <= MAX_PAGE_SIZE:
        raise FeedError(f"page_size must be between 1 and {MAX_PAGE_SIZE}")
    return value


def record_to_json(record: SyntheticRecord) -> dict[str, Any]:
    return {
        "record_id": record.record_id,
        "tenant_id": record.tenant_id,
        "entity": record.entity,
        "updated_at": record.updated_at,
        "version": record.version,
        "deleted": record.deleted,
        "fields": record.field_map(),
    }


def handle_changes_with_source(
    source: ChangeSource,
    query: Mapping[str, Sequence[str]],
    request_id: str,
) -> tuple[int, dict[str, Any]]:
    """Return (status, body) for GET /synthetic/v1/changes, reading through any ChangeSource.

    Never raises for bad input. The body shape does not depend on the source, so the
    real ERP source can replace the synthetic one without any change for the client.
    """
    try:
        safe_request_id = _check_request_id(request_id)
    except FeedError:
        # A bad request id is replaced, never echoed back, so a caller cannot inject text here.
        safe_request_id = "req-invalid"
    try:
        flat = _check_query(query)
        page = source.changes_since(
            flat["tenant_id"],
            flat.get("cursor"),
            _parse_page_size(flat.get("page_size")),
        )
    except FeedError:
        return 400, _problem(safe_request_id, 400, "VALIDATION_ERROR")
    body = {
        "schema": source.schema_version,
        "records": [record_to_json(r) for r in page.records],
        "next_cursor": page.next_cursor,
        "has_more": page.has_more,
    }
    return 200, body


def handle_changes_request(
    records: Sequence[SyntheticRecord],
    query: Mapping[str, Sequence[str]],
    request_id: str,
) -> tuple[int, dict[str, Any]]:
    """Compatibility wrapper: serve an in-memory list of records."""
    return handle_changes_with_source(InMemorySource(records), query, request_id)
