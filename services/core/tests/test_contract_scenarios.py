"""Real-world scenarios for the T02 contract rules and the synthetic seed (review of T02, 18 Dec 2026).

Each case is a situation that happens in a textile business or on the internet, not a contrived edge:
a clerk typing on a Gujarati keyboard, a pasted value with a trailing newline, a forged log line, a leap day.
"""

import os
from decimal import Decimal

import psycopg
import pytest

from core.contracts import (
    ContractValidationError,
    validate_code_string,
    validate_decimal_string,
    validate_opaque_id,
    validate_utc_timestamp,
)

GUJARATI_101_50 = "\u0ae7\u0ae6\u0ae7.\u0aeb\u0ae6"  # 101.50 written with Gujarati digits (Surat)
DEVANAGARI_101_50 = "\u0967\u0966\u0967.\u096b\u0966"
ARABIC_INDIC_101_50 = "\u0661\u0660\u0661.\u0665\u0660"
FULLWIDTH_101_50 = "\uff11\uff10\uff11.\uff15\uff10"


@pytest.mark.parametrize(
    "value", ["101.50", "0.00", "-12.50", "534.25", "99999999.99", "1.123456", "999999999999999.99"]
)
def test_real_quantities_and_amounts_are_accepted(value):
    assert validate_decimal_string(value) == Decimal(value)


@pytest.mark.parametrize(
    ("label", "value"),
    [
        ("Gujarati digits from a regional keyboard", GUJARATI_101_50),
        ("Devanagari digits", DEVANAGARI_101_50),
        ("Arabic-Indic digits", ARABIC_INDIC_101_50),
        ("full-width digits pasted from a Japanese system", FULLWIDTH_101_50),
        ("trailing newline from a pasted cell", "101.50\n"),
        ("leading space", " 101.50"),
        ("Indian-style comma decimal", "101,50"),
        ("single decimal place", "101.5"),
        ("more decimals than the contract allows", "1.1234567"),
        ("a sixteen-digit integer part", "1" * 16 + ".00"),
        ("a sixty-digit number meant to exhaust memory", "9" * 60 + ".00"),
        ("scientific notation", "1e3"),
        ("NaN", "NaN"),
        ("Infinity", "Infinity"),
        ("explicit plus sign", "+5.00"),
        ("empty", ""),
        ("a JSON number instead of a string", 101.5),
        ("an integer", 101),
        ("None", None),
        ("a bool", True),
    ],
)
def test_malformed_decimals_are_refused(label, value):
    with pytest.raises(ContractValidationError):
        validate_decimal_string(value)


@pytest.mark.parametrize(
    "value", ["ten_syn_0001", "pce_syn_0001_P001", "cmp_syn_0001_01", "abcd", "A1b2:c3.d4-e5", "x" * 64]
)
def test_real_ids_are_accepted(value):
    assert validate_opaque_id(value) == value


@pytest.mark.parametrize(
    ("label", "value"),
    [
        ("forged second log line", "abcd\nERROR forged entry"),
        ("trailing newline", "abcd\n"),
        ("path traversal", "../../etc/passwd"),
        ("null byte", "ab\x00cd"),
        ("zero-width space that looks like a normal id", "ab\u200bcd"),
        ("markup", "<script>alert(1)</script>"),
        ("leading and trailing spaces", "  abcd  "),
        ("a hundred-kilobyte id", "x" * 100_000),
        ("sixty-five characters", "x" * 65),
        ("three characters", "abc"),
        ("empty", ""),
        ("starts with a dot", ".abcd"),
        ("None", None),
        ("an integer", 12345),
    ],
)
def test_hostile_or_malformed_ids_are_refused(label, value):
    with pytest.raises(ContractValidationError):
        validate_opaque_id(value)


@pytest.mark.parametrize(
    ("label", "value"),
    [
        ("trailing newline", "00534\n"),
        ("full-width zeros", "\uff10\uff10\uff15\uff13\uff14"),
        ("Gujarati zeros", "\u0ae6\u0ae6\u0aeb\u0ae9\u0aea"),
        ("embedded space", "0053 4"),
        ("thirty-three characters", "0" * 33),
        ("an integer that lost its zeros", 534),
        ("stripped leading zero", "534"),
    ],
)
def test_lot_codes_keep_their_leading_zero_and_nothing_else(label, value):
    with pytest.raises(ContractValidationError):
        validate_code_string(value, require_leading_zero=True)


def test_a_real_lot_code_is_accepted_exactly_as_written():
    assert validate_code_string("00534", require_leading_zero=True) == "00534"


@pytest.mark.parametrize(
    "value", ["2026-12-18T01:00:00Z", "2026-12-18T23:59:59.123456Z", "2028-02-29T10:00:00Z", "2026-01-01T00:00:00Z"]
)
def test_real_timestamps_are_accepted_including_a_leap_day(value):
    assert validate_utc_timestamp(value) == value


@pytest.mark.parametrize(
    ("label", "value"),
    [
        ("month 13", "2026-13-01T10:00:00Z"),
        ("30 February", "2026-02-30T10:00:00Z"),
        ("29 February in a year that is not a leap year", "2026-02-29T10:00:00Z"),
        ("hour 25", "2026-12-18T25:00:00Z"),
        ("minute 99", "2026-12-18T10:99:00Z"),
        ("a local offset instead of UTC", "2026-12-18T01:00:00+05:30"),
        ("seven fractional digits", "2026-12-18T01:00:00.1234567Z"),
        ("date only", "2026-12-18"),
        ("trailing newline", "2026-12-18T01:00:00Z\n"),
        ("not a string", 20261218),
    ],
)
def test_impossible_or_non_utc_timestamps_are_refused(label, value):
    with pytest.raises(ContractValidationError):
        validate_utc_timestamp(value)


# ---------------------------------------------------------------- seed scenarios on a real PostgreSQL
@pytest.fixture
def seeded():
    from core.synthetic_seed import seed_synthetic_dataset

    dsn = os.environ["DATABASE_URL"]
    with psycopg.connect(dsn) as conn:
        try:
            report = seed_synthetic_dataset(conn, seed=7, row_count=20_000)
            yield conn, report
        finally:
            conn.rollback()
            conn.execute("DROP SCHEMA IF EXISTS temp_synthetic CASCADE")
            conn.commit()


def test_a_tenant_can_only_ever_see_its_own_pieces(seeded):
    from core.synthetic_seed import query_tenant_pieces

    conn, _ = seeded
    for tenant in ("ten_syn_0001", "ten_syn_0002", "ten_syn_0007"):
        rows = query_tenant_pieces(conn, tenant, limit=500)
        assert rows and {r["tenant_id"] for r in rows} == {tenant}
        assert {r["piece_id"].split("_")[2] for r in rows} == {tenant.split("_")[2]}  # ids carry the tenant too


@pytest.mark.parametrize(
    "hostile",
    [
        "ten_syn_0001' OR '1'='1",
        "ten_syn_0001; DROP SCHEMA temp_synthetic CASCADE; --",
        "' UNION SELECT * FROM temp_synthetic.temp_user --",
        "%",
        "",
    ],
)
def test_hostile_tenant_ids_are_refused_and_nothing_is_damaged(seeded, hostile):
    from core.synthetic_seed import query_tenant_pieces

    conn, report = seeded
    before = conn.execute("SELECT count(*) FROM temp_synthetic.temp_piece").fetchone()[0]
    with pytest.raises(ValueError):
        query_tenant_pieces(conn, hostile)
    after = conn.execute("SELECT count(*) FROM temp_synthetic.temp_piece").fetchone()[0]
    assert before == after == report.row_count  # the table is intact


def test_an_unknown_tenant_gets_nothing_not_someone_elses_data(seeded):
    from core.synthetic_seed import query_tenant_pieces, query_tenant_summary

    conn, _ = seeded
    assert query_tenant_pieces(conn, "ten_syn_9999") == []
    summary = query_tenant_summary(conn, "ten_syn_9999")
    assert summary.piece_count == 0 and summary.total_meters == Decimal("0.00")


@pytest.mark.parametrize("limit", [0, -1, 501, 10**9])
def test_page_size_is_bounded_so_one_request_cannot_pull_a_million_rows(seeded, limit):
    from core.synthetic_seed import query_tenant_pieces

    conn, _ = seeded
    with pytest.raises(ValueError, match="limit"):
        query_tenant_pieces(conn, "ten_syn_0001", limit=limit)


def test_the_database_total_equals_an_independent_exact_sum_of_the_rows(seeded):
    """Report totals must come from the actual records with exact decimals, never from floats."""
    from core.synthetic_seed import query_tenant_summary

    conn, _ = seeded
    tenant = "ten_syn_0003"
    quantities = [
        Decimal(str(r[0]))
        for r in conn.execute(
            "SELECT quantity FROM temp_synthetic.temp_piece WHERE tenant_id = %s", (tenant,)
        ).fetchall()
    ]
    summary = query_tenant_summary(conn, tenant)
    assert summary.piece_count == len(quantities) > 0
    assert summary.total_meters == sum(quantities, Decimal("0")).quantize(Decimal("0.01"))


def test_the_same_seed_gives_the_same_data_and_a_different_seed_does_not():
    from core.synthetic_seed import seed_synthetic_dataset

    dsn = os.environ["DATABASE_URL"]
    sums = []
    with psycopg.connect(dsn) as conn:
        try:
            for seed in (11, 11, 12):
                sums.append(seed_synthetic_dataset(conn, seed=seed, row_count=5_000).generation_checksum)
        finally:
            conn.rollback()
            conn.execute("DROP SCHEMA IF EXISTS temp_synthetic CASCADE")
            conn.commit()
    assert sums[0] == sums[1] and sums[0] != sums[2]
    assert all(len(h) == 64 for h in sums)  # sha256 hex digests
