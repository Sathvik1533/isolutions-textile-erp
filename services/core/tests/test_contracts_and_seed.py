import copy
import json
import os
import subprocess
import sys
from decimal import Decimal
from pathlib import Path
from typing import Any

import psycopg
import pytest

from core.contracts import (
    REQUIRED_SNAPSHOT_FIELDS,
    ContractValidationError,
    validate_contract_files,
    validate_openapi_contract,
    validate_problem_details,
    validate_snapshot_response,
    validate_temp_fixtures,
)
from core.contracts import main as contracts_main
from core.synthetic_seed import (
    FIXTURE_TENANT_ID,
    query_fixture_parity,
    query_tenant_pieces,
    query_tenant_summary,
    require_tenant_id,
    seed_synthetic_dataset,
)

CORE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = CORE_DIR.parent.parent
CONTRACTS_DIR = REPO_ROOT / "packages" / "contracts"
OPENAPI_PATH = CONTRACTS_DIR / "openapi" / "v1.json"
FIXTURES_PATH = CONTRACTS_DIR / "fixtures" / "temp_dtos.json"


def _load_repo_contracts() -> tuple[dict[str, Any], dict[str, Any]]:
    if not CONTRACTS_DIR.is_dir():
        pytest.skip("packages/contracts absent in isolated build context")
    spec = json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
    fixtures = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))
    return spec, fixtures


@pytest.fixture
def synthetic_db():
    dsn = os.environ["DATABASE_URL"]
    with psycopg.connect(dsn) as conn:
        try:
            yield conn
        finally:
            conn.rollback()
            with conn.cursor() as cur:
                cur.execute("DROP SCHEMA IF EXISTS temp_synthetic CASCADE")
            conn.commit()


def test_contracts_module_has_no_import_time_repo_dependency(tmp_path: Path):
    env = os.environ.copy()
    env["PYTHONPATH"] = str(CORE_DIR)
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "from core.contracts import validate_decimal_string; "
                "assert str(validate_decimal_string('534.25')) == '534.25'"
            ),
        ],
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr


def test_repo_openapi_and_temp_fixtures_are_valid():
    if not CONTRACTS_DIR.is_dir():
        pytest.skip("packages/contracts absent in isolated build context")
    validate_contract_files(OPENAPI_PATH, FIXTURES_PATH)
    assert contracts_main(["--openapi", str(OPENAPI_PATH), "--fixtures", str(FIXTURES_PATH)]) == 0


def test_negative_rejects_float_quantity_and_money():
    spec, fixtures = _load_repo_contracts()

    bad_qty = copy.deepcopy(fixtures)
    bad_qty["temp_piece"][0]["quantity"] = 101.5
    with pytest.raises(ContractValidationError, match="decimal string"):
        validate_temp_fixtures(bad_qty)

    bad_rate = copy.deepcopy(fixtures)
    bad_rate["temp_piece"][0]["rate_amount"] = 240
    with pytest.raises(ContractValidationError, match="decimal string"):
        validate_temp_fixtures(bad_rate)

    bad_spec = copy.deepcopy(spec)
    bad_spec["components"]["schemas"]["TempPiece"]["properties"]["quantity"] = {"type": "number"}
    with pytest.raises(ContractValidationError, match="decimal string encoding"):
        validate_openapi_contract(bad_spec)


def test_negative_rejects_stripped_leading_zero_code():
    _, fixtures = _load_repo_contracts()

    stripped_company = copy.deepcopy(fixtures)
    stripped_company["temp_company"][0]["company_code"] = "101"
    with pytest.raises(ContractValidationError, match="leading zero"):
        validate_temp_fixtures(stripped_company)

    int_lot = copy.deepcopy(fixtures)
    int_lot["temp_piece"][0]["lot_code"] = 534
    with pytest.raises(ContractValidationError, match="preserving leading zeros"):
        validate_temp_fixtures(int_lot)


def test_negative_rejects_missing_request_id_and_malformed_problem_details():
    spec, fixtures = _load_repo_contracts()

    missing_rid = copy.deepcopy(fixtures["problem_details"][0])
    del missing_rid["request_id"]
    with pytest.raises(ContractValidationError, match="request_id"):
        validate_problem_details(missing_rid)

    bad_code = copy.deepcopy(fixtures["problem_details"][0])
    bad_code["code"] = "UNKNOWN_NON_CANONICAL"
    with pytest.raises(ContractValidationError, match="canonical error codes"):
        validate_problem_details(bad_code)

    bad_spec = copy.deepcopy(spec)
    bad_spec["components"]["schemas"]["ProblemDetails"]["required"].remove("request_id")
    with pytest.raises(ContractValidationError, match="request_id"):
        validate_openapi_contract(bad_spec)


def test_negative_rejects_non_temp_markers_and_missing_snapshot_fields():
    spec, fixtures = _load_repo_contracts()

    no_temp_flag = copy.deepcopy(spec)
    del no_temp_flag["components"]["schemas"]["TempPiece"]["x-temp-schema"]
    with pytest.raises(ContractValidationError, match="x-temp-schema"):
        validate_openapi_contract(no_temp_flag)

    no_temp_desc = copy.deepcopy(spec)
    no_temp_desc["components"]["schemas"]["TempPiece"]["description"] = "Production piece schema"
    with pytest.raises(ContractValidationError, match="TEMP"):
        validate_openapi_contract(no_temp_desc)

    for field in REQUIRED_SNAPSHOT_FIELDS:
        bad_snapshot = copy.deepcopy(fixtures["snapshot_response"])
        del bad_snapshot[field]
        with pytest.raises(ContractValidationError, match=field):
            validate_snapshot_response(bad_snapshot)

        bad_spec = copy.deepcopy(spec)
        bad_spec["components"]["schemas"]["SnapshotResponse"]["required"].remove(field)
        with pytest.raises(ContractValidationError, match=field):
            validate_openapi_contract(bad_spec)

    none_rows_fixture = copy.deepcopy(fixtures)
    none_rows_fixture["snapshot_response"]["rows"] = None
    with pytest.raises(ContractValidationError, match="rows"):
        validate_temp_fixtures(none_rows_fixture)

    missing_rows_fixture = copy.deepcopy(fixtures)
    del missing_rows_fixture["snapshot_response"]["rows"]
    with pytest.raises(ContractValidationError, match="rows"):
        validate_temp_fixtures(missing_rows_fixture)

    wrong_total = copy.deepcopy(fixtures)
    wrong_total["snapshot_response"]["summary"][1]["value"] = "534.24"
    with pytest.raises(ContractValidationError, match=r"534\.25"):
        validate_temp_fixtures(wrong_total)


def test_negative_rejects_534_25_fixture_parity_mismatch():
    _, fixtures = _load_repo_contracts()
    bad_piece = copy.deepcopy(fixtures)
    bad_piece["temp_piece"][0]["quantity"] = "101.51"
    with pytest.raises(ContractValidationError, match="canonical 5-piece"):
        validate_temp_fixtures(bad_piece)

    bad_report_sum = copy.deepcopy(fixtures)
    bad_report_sum["temp_report_fixture"]["expected_sum"] = "534.26"
    with pytest.raises(ContractValidationError, match="expected_sum"):
        validate_temp_fixtures(bad_report_sum)


def test_small_seed_determinism_skew_leading_zeros_and_534_25_parity(synthetic_db):
    first = seed_synthetic_dataset(synthetic_db, seed=42, row_count=1_000)
    second = seed_synthetic_dataset(synthetic_db, seed=42, row_count=1_000)

    assert first.row_count == 1_000
    assert first.generation_checksum == second.generation_checksum
    assert first.db_summary_checksum == second.db_summary_checksum
    assert len(first.tenant_distribution) == 10
    assert first.top_two_share == pytest.approx(0.80)
    assert first.fixture_parity.piece_count == 5
    assert first.fixture_parity.total_meters == Decimal("534.25")
    assert first.fixture_parity.avg_meters == Decimal("106.85")

    with synthetic_db.cursor() as cur:
        cur.execute(
            "SELECT COUNT(*), COUNT(DISTINCT company_id) "
            "FROM temp_synthetic.temp_company WHERE name = 'Synthetic Shree Ganesh Textiles'"
        )
        dup_row = cur.fetchone()
    assert dup_row == (10, 10)

    t2_pieces = query_tenant_pieces(synthetic_db, "ten_syn_0002", limit=10)
    assert len(t2_pieces) == 10
    assert all(p["piece_code"].startswith("00") and p["lot_code"].startswith("0") for p in t2_pieces)


def test_negative_empty_or_missing_tenant_id_rejected(synthetic_db):
    for bad in (None, "", "   "):
        with pytest.raises(ValueError, match="tenant_id"):
            require_tenant_id(bad)
        with pytest.raises(ValueError, match="tenant_id"):
            query_tenant_summary(synthetic_db, bad)  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="tenant_id"):
            query_tenant_pieces(synthetic_db, bad)  # type: ignore[arg-type]


def test_negative_cross_tenant_isolation_and_duplicate_piece_rejection(synthetic_db):
    seed_synthetic_dataset(synthetic_db, seed=42, row_count=1_000)

    summary_a = query_tenant_summary(synthetic_db, "ten_syn_0001")
    summary_b = query_tenant_summary(synthetic_db, "ten_syn_0002")
    summary_empty = query_tenant_summary(synthetic_db, "ten_syn_0099")

    assert summary_a.piece_count == 450
    assert summary_b.piece_count == 350
    assert summary_empty.piece_count == 0
    assert summary_empty.total_meters == Decimal("0.00")

    b_rows = query_tenant_pieces(synthetic_db, "ten_syn_0002", limit=400)
    assert len(b_rows) == 350
    assert all(row["tenant_id"] == "ten_syn_0002" for row in b_rows)

    parity = query_fixture_parity(synthetic_db, tenant_id=FIXTURE_TENANT_ID)
    assert parity.total_meters == Decimal("534.25")

    with pytest.raises(psycopg.errors.UniqueViolation), synthetic_db.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_synthetic.temp_piece (
                tenant_id, piece_id, company_id, branch_id, outlet_id, fiscal_year_id,
                piece_code, lot_code, quality, design, colour, quantity, unit,
                rate_amount, currency, version, source_epoch, recorded_at
            ) VALUES (
                'ten_syn_0001', 'pce_syn_0001_P001', 'cmp_syn_0001_01', 'brn_syn_0001_01',
                'out_syn_0001_01', 'fyr_syn_0001_01', 'P001', '00534', 'Cotton 60',
                'D101', 'Red', 101.50, 'm', 240.00, 'INR', 1, 1, '2026-12-18T01:00:00Z'
            )
            """
        )
    synthetic_db.rollback()

    with pytest.raises(psycopg.errors.ForeignKeyViolation), synthetic_db.cursor() as cur:
        cur.execute(
            """
            INSERT INTO temp_synthetic.temp_piece (
                tenant_id, piece_id, company_id, branch_id, outlet_id, fiscal_year_id,
                piece_code, lot_code, quality, design, colour, quantity, unit,
                rate_amount, currency, version, source_epoch, recorded_at
            ) VALUES (
                'ten_syn_0002', 'pce_syn_0002_CROSS', 'cmp_syn_0001_01', 'brn_syn_0001_01',
                'out_syn_0001_01', 'fyr_syn_0001_01', '0099999', '00101', 'Cotton 60',
                'D101', 'Red', 50.00, 'm', 200.00, 'INR', 1, 1, '2026-12-18T01:00:00Z'
            )
            """
        )
    synthetic_db.rollback()


@pytest.mark.skipif(
    os.environ.get("RUN_1M_SEED") != "1",
    reason="Set RUN_1M_SEED=1 to execute the full 1,000,000-row PostgreSQL 17 seed test",
)
def test_full_1m_row_synthetic_seed_on_pg17(synthetic_db):
    report = seed_synthetic_dataset(synthetic_db, seed=42, row_count=1_000_000)

    assert report.row_count == 1_000_000
    assert report.table_counts["temp_piece"] == 1_000_000
    assert report.table_counts["temp_tenant"] == 10
    assert report.top_two_share == pytest.approx(0.80)
    assert report.fixture_parity.piece_count == 5
    assert report.fixture_parity.total_meters == Decimal("534.25")
    assert report.fixture_parity.avg_meters == Decimal("106.85")

    tenant_b = query_tenant_summary(synthetic_db, "ten_syn_0002")
    tenant_other = query_tenant_summary(synthetic_db, "ten_syn_0099")
    assert tenant_b.piece_count == 350_000
    assert tenant_other.piece_count == 0
    assert tenant_other.total_meters == Decimal("0.00")


# ---- review findings 9 and 10 (TECH-DEBT D08) ----
@pytest.mark.parametrize("app_env", ["production", "staging", "", "prod", "development"])
def test_seed_refuses_everywhere_except_local_and_ci_before_touching_the_database(app_env, monkeypatch):
    from unittest import mock

    from core.synthetic_seed import SeedRefusedError, seed_synthetic_dataset

    monkeypatch.setenv("APP_ENV", app_env)
    conn = mock.MagicMock()
    with pytest.raises(SeedRefusedError, match="APP_ENV"):
        seed_synthetic_dataset(conn, row_count=10)
    conn.cursor.assert_not_called()  # nothing was dropped, created or even opened
    assert "DROP SCHEMA" not in str(conn.mock_calls)


def test_seed_command_line_refuses_in_production_with_exit_code_3_and_never_connects(monkeypatch, capsys):
    from unittest import mock

    from core import synthetic_seed

    monkeypatch.setenv("APP_ENV", "production")
    with mock.patch("core.synthetic_seed.psycopg.connect") as connect:
        code = synthetic_seed.main(["--rows", "10", "--dsn", "postgresql://u:p@127.0.0.1:1/db"])
    assert code == 3 and connect.call_count == 0
    assert "refused" in capsys.readouterr().err


@pytest.mark.parametrize("app_env", ["local", "ci"])
def test_seed_guard_allows_local_and_ci(app_env):
    from core.synthetic_seed import require_seed_environment

    require_seed_environment({"APP_ENV": app_env})  # control: the guard does not block the allowed environments


def test_seed_generator_is_kept_out_of_the_production_image():
    from pathlib import Path

    ignore = (Path(__file__).resolve().parent.parent / ".dockerignore").read_text().splitlines()
    assert "core/synthetic_seed.py" in [line.strip() for line in ignore]


def _broken_snapshot(path: tuple[Any, ...], value: Any) -> dict[str, Any]:
    _, fixtures = _load_repo_contracts()
    snapshot: dict[str, Any] = copy.deepcopy(fixtures["snapshot_response"])
    node = snapshot
    for key in path[:-1]:
        node = node[key]
    node[path[-1]] = value
    return snapshot


@pytest.mark.parametrize(
    ("path", "value", "message"),
    [
        (("expires_at",), "2026-12-18T02:05:00+00:00", "expires_at"),
        (("watermark",), "2026-12-18 01:05:00Z", "watermark"),
        (("total_rows",), 4, "no longer than total_rows"),
        (("summary", 0, "value"), "5", r"summary\[0\]"),
        (("summary", 1, "value"), 534.25, "decimal string"),
        (("context", "outlet_id"), "", "outlet_id"),
        (("context", "company_id"), None, "company_id"),
        (("rows", 0, "id"), "a b", r"rows\[0\]"),
        (("filters",), [], "filters"),
    ],
)
def test_negative_snapshot_checker_rejects_broken_snapshots(path, value, message):
    with pytest.raises(ContractValidationError, match=message):
        validate_snapshot_response(_broken_snapshot(path, value))
