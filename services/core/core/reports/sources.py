"""Approved data sources (DECISIONS #63): the ONLY things a report manifest may read. Added by reviewed code only.

A source describes typed columns and typed filters. T08 attaches each source's vetted, parameterised query; nothing
here or in a manifest is ever SQL. PROVISIONAL: these are synthetic textile structures, not the Desktop ERP schema.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

ColumnType = Literal["text", "decimal", "integer", "date"]
FilterType = Literal["date_range", "text", "select", "multi_select"]


@dataclass(frozen=True)
class Column:
    type: ColumnType
    unit: str | None = None
    groupable: bool = False


@dataclass(frozen=True)
class DataSource:
    name: str
    columns: Mapping[str, Column]
    filters: Mapping[str, FilterType]


_T, _G = Column("text"), Column("text", groupable=True)

REGISTRY: Mapping[str, DataSource] = {
    "piece_stock": DataSource(
        name="piece_stock",
        columns={
            "piece_no": _T,
            "quality": _G,
            "design": _G,
            "colour": _G,
            "lot": _G,
            "shade": _G,
            "party": _G,
            "meters": Column("decimal", unit="m"),
            "received_on": Column("date"),
        },
        filters={
            "received_on": "date_range",
            "quality": "multi_select",
            "design": "multi_select",
            "colour": "multi_select",
            "party": "select",
            "piece_no": "text",
        },
    ),
}
