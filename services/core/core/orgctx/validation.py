"""Strict identifier and body validation for the context API (API validation schemas, separate from models)."""

from __future__ import annotations

import re
import uuid
from typing import Any

# Canonical lowercase UUID only: no uppercase, no whitespace or newline, no regional digits, nothing normalized.
_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
LEVELS = ("company", "branch", "outlet", "financial_year")


class InvalidInput(ValueError):
    """The request shape or an identifier is malformed (maps to 400 VALIDATION_ERROR)."""


def parse_id(value: Any) -> uuid.UUID:
    if not isinstance(value, str) or len(value) != 36 or not _UUID.fullmatch(value):
        raise InvalidInput("malformed identifier")
    return uuid.UUID(value)


def parse_query(params: Any) -> dict[str, uuid.UUID | None]:
    """Optional identifiers from the query string. Present but empty or malformed is invalid, absent is None."""
    out: dict[str, uuid.UUID | None] = {}
    for level in LEVELS:
        values = params.getlist(level) if hasattr(params, "getlist") else ([params[level]] if level in params else [])
        if len(values) > 1:
            raise InvalidInput("repeated parameter")
        out[level] = parse_id(values[0]) if values else None
    if out["branch"] and not out["company"]:
        raise InvalidInput("branch needs company")
    if out["outlet"] and not out["branch"]:
        raise InvalidInput("outlet needs branch")
    return out


def parse_selection(body: Any, *, outlets_enabled: bool) -> dict[str, uuid.UUID | None]:
    """Exactly company, branch, outlet (null only when the organization disabled outlets) and financial_year."""
    if not isinstance(body, dict) or set(body) != set(LEVELS):
        raise InvalidInput("unexpected body")
    parsed: dict[str, uuid.UUID | None] = {}
    for level in ("company", "branch", "financial_year"):
        parsed[level] = parse_id(body[level])
    if outlets_enabled:
        parsed["outlet"] = parse_id(body["outlet"])
    else:
        if body["outlet"] is not None:
            raise InvalidInput("outlets are disabled for this organization")
        parsed["outlet"] = None
    return parsed
