"""Deterministic 1M-row synthetic textile seed and tenant-isolated query helpers (T02).

Uses ``psycopg`` bulk ``COPY`` into schema ``temp_synthetic`` (TEMP tables per ADR-05)
with zero Django ORM models so ``manage.py makemigrations --check --dry-run`` stays clean.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
import time
from dataclasses import dataclass
from decimal import Decimal
from typing import Any
from urllib.parse import urlsplit

import psycopg

from core.contracts import EXPECTED_FIVE_PIECES, validate_opaque_id

SCHEMA_NAME = "temp_synthetic"
# The seed DROPs and recreates SCHEMA_NAME. Only a developer machine or CI may run it (TECH-DEBT D08).
SEED_ALLOWED_ENVS = frozenset({"local", "ci"})


class SeedRefusedError(RuntimeError):
    """The seed was asked to run where it must never run."""


def require_seed_environment(environ: dict[str, str] | os._Environ[str] | None = None) -> None:
    """Refuse outside local and ci, BEFORE any database connection is opened. An unset APP_ENV is refused too."""
    app_env = (environ if environ is not None else os.environ).get("APP_ENV", "").strip()
    if app_env not in SEED_ALLOWED_ENVS:
        raise SeedRefusedError(
            f"synthetic seed refused: APP_ENV must be one of {sorted(SEED_ALLOWED_ENVS)} (got {app_env or 'unset'!r}); "
            f"it drops and recreates the {SCHEMA_NAME} schema"
        )


TENANT_WEIGHTS: tuple[float, ...] = (
    0.45,
    0.35,
    0.04,
    0.035,
    0.03,
    0.025,
    0.02,
    0.02,
    0.015,
    0.015,
)

QUALITIES: tuple[str, ...] = (
    "Cotton 60",
    "Rayon 40",
    "Cotton 80",
    "Polyester",
    "Linen",
    "Modal 50",
    "Silk Blend",
    "Viscose 30",
)
DESIGNS: tuple[str, ...] = ("D101", "D102", "D103", "D104", "D105", "D201", "D202", "D309")
COLOURS: tuple[str, ...] = ("Red", "Blue", "Green", "Yellow", "Black", "Ivory", "Maroon", "Indigo")
BULK_LOT_CODES: tuple[str, ...] = ("00101", "00102", "00142", "00208", "00315")
FIXTURE_TENANT_ID = "ten_syn_0001"
FIXTURE_LOT_CODE = "00534"

DDL_STATEMENTS: tuple[str, ...] = (
    "DROP SCHEMA IF EXISTS temp_synthetic CASCADE",
    "CREATE SCHEMA temp_synthetic",
    """
    CREATE TABLE temp_synthetic.temp_tenant (
        tenant_id TEXT PRIMARY KEY,
        tenant_code TEXT NOT NULL,
        name TEXT NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_company (
        tenant_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        company_code TEXT NOT NULL,
        name TEXT NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (tenant_id, company_id),
        FOREIGN KEY (tenant_id) REFERENCES temp_synthetic.temp_tenant (tenant_id)
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_branch (
        tenant_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        branch_code TEXT NOT NULL,
        name TEXT NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (tenant_id, branch_id),
        FOREIGN KEY (tenant_id, company_id) REFERENCES temp_synthetic.temp_company (tenant_id, company_id)
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_outlet (
        tenant_id TEXT NOT NULL,
        outlet_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        outlet_code TEXT NOT NULL,
        name TEXT NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (tenant_id, outlet_id),
        FOREIGN KEY (tenant_id, branch_id) REFERENCES temp_synthetic.temp_branch (tenant_id, branch_id)
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_fiscal_year (
        tenant_id TEXT NOT NULL,
        fiscal_year_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        year_code TEXT NOT NULL,
        starts_at TIMESTAMPTZ NOT NULL,
        ends_at TIMESTAMPTZ NOT NULL,
        is_active BOOLEAN NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        PRIMARY KEY (tenant_id, fiscal_year_id),
        FOREIGN KEY (tenant_id, company_id) REFERENCES temp_synthetic.temp_company (tenant_id, company_id)
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_user (
        tenant_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role_hint TEXT NOT NULL,
        is_active BOOLEAN NOT NULL,
        credential_epoch INTEGER NOT NULL,
        permission_epoch INTEGER NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (tenant_id, user_id),
        FOREIGN KEY (tenant_id) REFERENCES temp_synthetic.temp_tenant (tenant_id)
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_piece (
        tenant_id TEXT NOT NULL,
        piece_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        outlet_id TEXT NOT NULL,
        fiscal_year_id TEXT NOT NULL,
        piece_code TEXT NOT NULL,
        lot_code TEXT NOT NULL,
        quality TEXT NOT NULL,
        design TEXT NOT NULL,
        colour TEXT NOT NULL,
        quantity NUMERIC(14, 2) NOT NULL,
        unit TEXT NOT NULL,
        rate_amount NUMERIC(14, 2) NOT NULL,
        currency TEXT NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        recorded_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (tenant_id, piece_id),
        FOREIGN KEY (tenant_id, company_id) REFERENCES temp_synthetic.temp_company (tenant_id, company_id),
        FOREIGN KEY (tenant_id, branch_id) REFERENCES temp_synthetic.temp_branch (tenant_id, branch_id),
        FOREIGN KEY (tenant_id, outlet_id) REFERENCES temp_synthetic.temp_outlet (tenant_id, outlet_id),
        FOREIGN KEY (tenant_id, fiscal_year_id) REFERENCES temp_synthetic.temp_fiscal_year (tenant_id, fiscal_year_id)
    )
    """,
    """
    CREATE TABLE temp_synthetic.temp_report_fixture (
        tenant_id TEXT NOT NULL,
        fixture_id TEXT NOT NULL,
        report_code TEXT NOT NULL,
        name TEXT NOT NULL,
        expected_count INTEGER NOT NULL,
        expected_sum NUMERIC(14, 2) NOT NULL,
        expected_avg NUMERIC(14, 2) NOT NULL,
        unit TEXT NOT NULL,
        version INTEGER NOT NULL,
        source_epoch INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (tenant_id, fixture_id),
        FOREIGN KEY (tenant_id) REFERENCES temp_synthetic.temp_tenant (tenant_id)
    )
    """,
)


@dataclass(frozen=True)
class TenantSummary:
    tenant_id: str
    piece_count: int
    total_meters: Decimal
    avg_meters: Decimal


@dataclass(frozen=True)
class FixtureParity:
    tenant_id: str
    lot_code: str
    piece_count: int
    total_meters: Decimal
    avg_meters: Decimal


@dataclass(frozen=True)
class SeedReport:
    seed: int
    row_count: int
    elapsed_seconds: float
    table_counts: dict[str, int]
    tenant_distribution: list[TenantSummary]
    top_two_share: float
    generation_checksum: str
    db_summary_checksum: str
    fixture_parity: FixtureParity


def require_tenant_id(tenant_id: str | None) -> str:
    # The contract's own ID rule, so a hostile or malformed tenant id is refused at the boundary and never reaches SQL.
    return validate_opaque_id(tenant_id, field_name="tenant_id")


def allocate_tenant_counts(row_count: int) -> list[int]:
    if row_count < 10:
        raise ValueError("row_count must be >= 10 so all 10 synthetic tenants receive rows")
    counts = [int(row_count * w) for w in TENANT_WEIGHTS]
    remainder = row_count - sum(counts)
    idx = 0
    while remainder > 0:
        counts[idx % len(counts)] += 1
        remainder -= 1
        idx += 1
    if counts[0] < 5:
        raise ValueError("ten_syn_0001 must receive at least 5 rows for the canonical 534.25 m fixture")
    return counts


def _next_u64(state: int) -> int:
    return (state * 6364136223846793005 + 1442695040888963407) & 0xFFFFFFFFFFFFFFFF


def _seed_reference_tables(cur: psycopg.Cursor[Any], counts_by_tenant: list[int]) -> dict[str, int]:
    created_at = "2026-12-18T00:00:00Z"
    tenants: list[tuple[Any, ...]] = []
    companies: list[tuple[Any, ...]] = []
    branches: list[tuple[Any, ...]] = []
    outlets: list[tuple[Any, ...]] = []
    fiscal_years: list[tuple[Any, ...]] = []
    users: list[tuple[Any, ...]] = []

    for idx in range(1, len(counts_by_tenant) + 1):
        tid = f"ten_syn_{idx:04d}"
        tcode = f"{idx:04d}"
        tenants.append((tid, tcode, f"Synthetic Tenant {idx:02d}", 1, 1, created_at))

        for comp_idx in (1, 2):
            cid = f"cmp_syn_{idx:04d}_{comp_idx:02d}"
            ccode = f"00{idx}{comp_idx:02d}"
            # Deliberate duplicate human-readable name across distinct opaque IDs and tenants
            cname = "Synthetic Shree Ganesh Textiles" if comp_idx == 1 else f"Synthetic Looms Unit {idx:02d}"
            companies.append((tid, cid, ccode, cname, 1, 1, created_at))

            bid = f"brn_syn_{idx:04d}_{comp_idx:02d}"
            bcode = f"000{comp_idx + 6}"
            bname = "Synthetic Surat Mill Branch" if comp_idx == 1 else f"Synthetic Processing Branch {comp_idx:02d}"
            branches.append((tid, bid, cid, bcode, bname, 1, 1, created_at))

            oid = f"out_syn_{idx:04d}_{comp_idx:02d}"
            ocode = f"0000{comp_idx + 2}"
            oname = "Synthetic Ring Road Godown" if comp_idx == 1 else f"Synthetic Dispatch Godown {comp_idx:02d}"
            outlets.append((tid, oid, bid, ocode, oname, 1, 1, created_at))

            fyid = f"fyr_syn_{idx:04d}_{comp_idx:02d}"
            fiscal_years.append((tid, fyid, cid, "0026", "2026-04-01T00:00:00Z", "2027-03-31T23:59:59Z", True, 1, 1))

        for u_idx in (1, 2):
            uid = f"usr_syn_{idx:04d}_{u_idx:02d}"
            role = "admin" if u_idx == 1 else "operator"
            # Duplicate display_name across tenants; distinct opaque user_id and tenant_id
            display_name = "Synthetic Inventory Clerk" if u_idx == 2 else "Synthetic Branch Manager"
            users.append(
                (tid, uid, f"synthetic.t{idx:02d}.u{u_idx:02d}", display_name, role, True, 1, 1, 1, 1, created_at)
            )

    with cur.copy(
        "COPY temp_synthetic.temp_tenant (tenant_id, tenant_code, name, version, source_epoch, created_at) FROM STDIN"
    ) as copy:
        for row in tenants:
            copy.write_row(row)

    with cur.copy(
        "COPY temp_synthetic.temp_company "
        "(tenant_id, company_id, company_code, name, version, source_epoch, created_at) FROM STDIN"
    ) as copy:
        for row in companies:
            copy.write_row(row)

    with cur.copy(
        "COPY temp_synthetic.temp_branch "
        "(tenant_id, branch_id, company_id, branch_code, name, version, source_epoch, created_at) FROM STDIN"
    ) as copy:
        for row in branches:
            copy.write_row(row)

    with cur.copy(
        "COPY temp_synthetic.temp_outlet "
        "(tenant_id, outlet_id, branch_id, outlet_code, name, version, source_epoch, created_at) FROM STDIN"
    ) as copy:
        for row in outlets:
            copy.write_row(row)

    with cur.copy(
        "COPY temp_synthetic.temp_fiscal_year "
        "(tenant_id, fiscal_year_id, company_id, year_code, starts_at, ends_at, is_active, version, source_epoch) "
        "FROM STDIN"
    ) as copy:
        for row in fiscal_years:
            copy.write_row(row)

    with cur.copy(
        "COPY temp_synthetic.temp_user "
        "(tenant_id, user_id, username, display_name, role_hint, is_active, "
        "credential_epoch, permission_epoch, version, source_epoch, updated_at) FROM STDIN"
    ) as copy:
        for row in users:
            copy.write_row(row)

    with cur.copy(
        "COPY temp_synthetic.temp_report_fixture "
        "(tenant_id, fixture_id, report_code, name, expected_count, expected_sum, expected_avg, "
        "unit, version, source_epoch, created_at) FROM STDIN"
    ) as copy:
        copy.write_row(
            (
                FIXTURE_TENANT_ID,
                "fix_syn_0001_53425",
                "00534",
                "Synthetic 5-Piece Textile Aggregation Fixture",
                5,
                "534.25",
                "106.85",
                "m",
                1,
                1,
                created_at,
            )
        )

    return {
        "temp_tenant": len(tenants),
        "temp_company": len(companies),
        "temp_branch": len(branches),
        "temp_outlet": len(outlets),
        "temp_fiscal_year": len(fiscal_years),
        "temp_user": len(users),
        "temp_report_fixture": 1,
    }


def seed_synthetic_dataset(
    conn: psycopg.Connection[Any],
    *,
    seed: int = 42,
    row_count: int = 1_000_000,
    reset_schema: bool = True,
) -> SeedReport:
    if reset_schema:
        require_seed_environment()  # the destructive path: refuse before touching the database
    if seed < 0:
        raise ValueError("seed must be non-negative")
    counts_by_tenant = allocate_tenant_counts(row_count)
    started = time.perf_counter()
    hasher = hashlib.sha256()

    with conn.cursor() as cur:
        if reset_schema:
            for ddl in DDL_STATEMENTS:
                cur.execute(ddl)
        table_counts = _seed_reference_tables(cur, counts_by_tenant)

        state = (seed + 0x9E3779B97F4A7C15) & 0xFFFFFFFFFFFFFFFF
        global_seq = 0
        batch_lines: list[str] = []
        batch_limit = 20_000

        with cur.copy(
            "COPY temp_synthetic.temp_piece "
            "(tenant_id, piece_id, company_id, branch_id, outlet_id, fiscal_year_id, "
            "piece_code, lot_code, quality, design, colour, quantity, unit, "
            "rate_amount, currency, version, source_epoch, recorded_at) FROM STDIN"
        ) as copy:
            for t_idx, t_rows in enumerate(counts_by_tenant, start=1):
                tid = f"ten_syn_{t_idx:04d}"
                comp_ids = (f"cmp_syn_{t_idx:04d}_01", f"cmp_syn_{t_idx:04d}_02")
                brn_ids = (f"brn_syn_{t_idx:04d}_01", f"brn_syn_{t_idx:04d}_02")
                out_ids = (f"out_syn_{t_idx:04d}_01", f"out_syn_{t_idx:04d}_02")
                fy_ids = (f"fyr_syn_{t_idx:04d}_01", f"fyr_syn_{t_idx:04d}_02")

                for local_idx in range(t_rows):
                    global_seq += 1
                    if t_idx == 1 and local_idx < 5:
                        piece_code, quality, design, colour, qty_str = EXPECTED_FIVE_PIECES[local_idx]
                        piece_id = f"pce_syn_0001_{piece_code}"
                        lot_code = FIXTURE_LOT_CODE
                        ctx_slot = 0
                        rate_str = "240.00"
                        ts_str = f"2026-12-18T01:{local_idx:02d}:00Z"
                    else:
                        state = _next_u64(state)
                        ctx_slot = (state >> 1) & 1
                        piece_id = f"pce_syn_{t_idx:04d}_{global_seq:07d}"
                        piece_code = f"00{global_seq:07d}"
                        lot_code = BULK_LOT_CODES[(state >> 4) % 5]
                        quality = QUALITIES[(state >> 8) & 7]
                        design = DESIGNS[(state >> 12) & 7]
                        colour = COLOURS[(state >> 16) & 7]
                        centi_meters = 5000 + ((state >> 20) % 15000)
                        qty_str = f"{centi_meters // 100}.{centi_meters % 100:02d}"
                        centi_rate = 12000 + ((state >> 36) % 38000)
                        rate_str = f"{centi_rate // 100}.{centi_rate % 100:02d}"
                        minute_offset = (state >> 48) % 60
                        hour_offset = (state >> 56) % 24
                        ts_str = f"2026-12-18T{hour_offset:02d}:{minute_offset:02d}:00Z"

                    line = (
                        f"{tid}\t{piece_id}\t{comp_ids[ctx_slot]}\t{brn_ids[ctx_slot]}\t"
                        f"{out_ids[ctx_slot]}\t{fy_ids[ctx_slot]}\t{piece_code}\t{lot_code}\t"
                        f"{quality}\t{design}\t{colour}\t{qty_str}\tm\t{rate_str}\tINR\t1\t1\t{ts_str}"
                    )
                    batch_lines.append(line)
                    if len(batch_lines) >= batch_limit:
                        chunk = "\n".join(batch_lines) + "\n"
                        hasher.update(chunk.encode("ascii"))
                        copy.write(chunk)
                        batch_lines.clear()

            if batch_lines:
                chunk = "\n".join(batch_lines) + "\n"
                hasher.update(chunk.encode("ascii"))
                copy.write(chunk)
                batch_lines.clear()

    conn.commit()
    elapsed = time.perf_counter() - started

    table_counts["temp_piece"] = global_seq
    distribution = query_tenant_skew(conn)
    parity = query_fixture_parity(conn, tenant_id=FIXTURE_TENANT_ID, lot_code=FIXTURE_LOT_CODE)
    top_two_count = sum(item.piece_count for item in distribution[:2])
    top_two_share = top_two_count / global_seq if global_seq else 0.0

    summary_hasher = hashlib.sha256()
    for item in distribution:
        summary_hasher.update(f"{item.tenant_id}:{item.piece_count}:{item.total_meters}\n".encode("ascii"))

    return SeedReport(
        seed=seed,
        row_count=global_seq,
        elapsed_seconds=elapsed,
        table_counts=table_counts,
        tenant_distribution=distribution,
        top_two_share=top_two_share,
        generation_checksum=hasher.hexdigest(),
        db_summary_checksum=summary_hasher.hexdigest(),
        fixture_parity=parity,
    )


def query_tenant_summary(conn: psycopg.Connection[Any], tenant_id: str) -> TenantSummary:
    tid = require_tenant_id(tenant_id)
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                COUNT(*)::bigint,
                COALESCE(SUM(quantity), 0.00)::numeric(14, 2),
                COALESCE(ROUND(AVG(quantity), 2), 0.00)::numeric(14, 2)
            FROM temp_synthetic.temp_piece
            WHERE tenant_id = %s
            """,
            (tid,),
        )
        row = cur.fetchone()
    if row is None:
        raise RuntimeError("tenant summary aggregate query returned no row")
    return TenantSummary(
        tenant_id=tid,
        piece_count=int(row[0]),
        total_meters=Decimal(str(row[1])).quantize(Decimal("0.01")),
        avg_meters=Decimal(str(row[2])).quantize(Decimal("0.01")),
    )


def query_tenant_skew(conn: psycopg.Connection[Any]) -> list[TenantSummary]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                tenant_id,
                COUNT(*)::bigint AS piece_count,
                COALESCE(SUM(quantity), 0.00)::numeric(14, 2) AS total_meters,
                COALESCE(ROUND(AVG(quantity), 2), 0.00)::numeric(14, 2) AS avg_meters
            FROM temp_synthetic.temp_piece
            GROUP BY tenant_id
            ORDER BY piece_count DESC, tenant_id ASC
            """
        )
        rows = cur.fetchall()
    return [
        TenantSummary(
            tenant_id=str(row[0]),
            piece_count=int(row[1]),
            total_meters=Decimal(str(row[2])).quantize(Decimal("0.01")),
            avg_meters=Decimal(str(row[3])).quantize(Decimal("0.01")),
        )
        for row in rows
    ]


def query_fixture_parity(
    conn: psycopg.Connection[Any],
    *,
    tenant_id: str = FIXTURE_TENANT_ID,
    lot_code: str = FIXTURE_LOT_CODE,
) -> FixtureParity:
    tid = require_tenant_id(tenant_id)
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                COUNT(*)::bigint,
                COALESCE(SUM(quantity), 0.00)::numeric(14, 2),
                COALESCE(ROUND(AVG(quantity), 2), 0.00)::numeric(14, 2)
            FROM temp_synthetic.temp_piece
            WHERE tenant_id = %s AND lot_code = %s
            """,
            (tid, lot_code),
        )
        row = cur.fetchone()
    if row is None:
        raise RuntimeError("fixture parity aggregate query returned no row")
    return FixtureParity(
        tenant_id=tid,
        lot_code=lot_code,
        piece_count=int(row[0]),
        total_meters=Decimal(str(row[1])).quantize(Decimal("0.01")),
        avg_meters=Decimal(str(row[2])).quantize(Decimal("0.01")),
    )


def query_tenant_pieces(
    conn: psycopg.Connection[Any],
    tenant_id: str,
    *,
    limit: int = 20,
) -> list[dict[str, Any]]:
    tid = require_tenant_id(tenant_id)
    if limit < 1 or limit > 500:
        raise ValueError("limit must be between 1 and 500")
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                piece_id, tenant_id, company_id, branch_id, outlet_id, fiscal_year_id,
                piece_code, lot_code, quality, design, colour, quantity, unit, rate_amount, currency
            FROM temp_synthetic.temp_piece
            WHERE tenant_id = %s
            ORDER BY piece_id ASC
            LIMIT %s
            """,
            (tid, limit),
        )
        rows = cur.fetchall()
    return [
        {
            "piece_id": row[0],
            "tenant_id": row[1],
            "company_id": row[2],
            "branch_id": row[3],
            "outlet_id": row[4],
            "fiscal_year_id": row[5],
            "piece_code": row[6],
            "lot_code": row[7],
            "quality": row[8],
            "design": row[9],
            "colour": row[10],
            "quantity": f"{Decimal(str(row[11])):.2f}",
            "unit": row[12],
            "rate_amount": f"{Decimal(str(row[13])):.2f}",
            "currency": row[14],
        }
        for row in rows
    ]


def _redact_dsn(dsn: str) -> str:
    parsed = urlsplit(dsn)
    host = parsed.hostname or "localhost"
    port = f":{parsed.port}" if parsed.port else ""
    db = parsed.path or ""
    return f"{parsed.scheme}://{host}{port}{db}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed deterministic 1M-row TEMP synthetic dataset in PostgreSQL.")
    parser.add_argument("--rows", type=int, default=1_000_000, help="Number of temp_piece rows to generate.")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic seed integer.")
    parser.add_argument("--dsn", type=str, default=None, help="PostgreSQL DSN (defaults to DATABASE_URL env).")
    args = parser.parse_args(argv)

    try:
        require_seed_environment()
    except SeedRefusedError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 3

    dsn = args.dsn or os.environ.get("DATABASE_URL", "")
    if not dsn:
        print("error: pass --dsn or set DATABASE_URL", file=sys.stderr)
        return 2

    with psycopg.connect(dsn) as conn:
        report = seed_synthetic_dataset(conn, seed=args.seed, row_count=args.rows)

    print(f"dsn={_redact_dsn(dsn)} seed={report.seed} rows={report.row_count} elapsed={report.elapsed_seconds:.3f}s")
    print(f"table_counts={report.table_counts}")
    print(f"top_two_share={report.top_two_share:.4%}")
    for entry in report.tenant_distribution:
        print(f"  tenant={entry.tenant_id} count={entry.piece_count} sum={entry.total_meters} avg={entry.avg_meters}")
    print(
        f"fixture_534_25: tenant={report.fixture_parity.tenant_id} lot={report.fixture_parity.lot_code} "
        f"count={report.fixture_parity.piece_count} sum={report.fixture_parity.total_meters} "
        f"avg={report.fixture_parity.avg_meters}"
    )
    print(f"generation_checksum={report.generation_checksum}")
    print(f"db_summary_checksum={report.db_summary_checksum}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
