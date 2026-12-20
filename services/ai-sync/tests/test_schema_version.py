"""Startup must refuse schema drift before starting either service role."""

from unittest.mock import patch

import pytest

from aisync import db


def test_unmigrated_schema_is_refused():
    with (
        patch.object(db, "schema_revision", return_value=None),
        pytest.raises(db.SchemaVersionError, match="migration"),
    ):
        db.require_schema_head("unused")


def test_current_schema_is_accepted():
    with patch.object(db, "schema_revision", return_value="0007"):
        db.require_schema_head("unused")


@pytest.mark.parametrize(
    "revision", ["old", "unknown", "0001", "0002", "0003", "0004", "0005", "0006", "0007\n", "", "\u0661"]
)
def test_any_unexpected_revision_is_refused(revision):
    with patch.object(db, "schema_revision", return_value=revision), pytest.raises(db.SchemaVersionError):
        db.require_schema_head("unused")
