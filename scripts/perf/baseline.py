"""CX4 local synthetic PostgreSQL baseline; never connects to an existing database."""

import argparse
import hashlib
import json
import math
import os
import re
import secrets
import subprocess
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[2]
IMAGE = "postgres:17.11@sha256:ff87138949ad9a46f32ff23bd6852b52ce024a13dffe9b4087be98292cdd3b4f"
TABLE = "cx4_copy.temp_piece"
SCOPE = "tenant_id = :'tenant'"
QUERIES = {
    "page_keyset": (
        "SELECT piece_id, recorded_at, quantity FROM cx4_copy.temp_piece WHERE tenant_id = "
        ":'tenant' AND (recorded_at,piece_id) > (:'cursor_time'::timestamptz, :'cursor_id') ORDER "
        "BY recorded_at,piece_id LIMIT 50"
    ),
    "page_offset": (
        "SELECT piece_id, recorded_at, quantity FROM cx4_copy.temp_piece WHERE tenant_id = "
        ":'tenant' ORDER BY recorded_at,piece_id OFFSET 50000 LIMIT 50"
    ),
    "group": (
        "SELECT quality, SUM(quantity) FROM cx4_copy.temp_piece WHERE tenant_id = :'tenant' GROUP "
        "BY quality ORDER BY quality"
    ),
    "date_range": (
        "SELECT COUNT(*),SUM(quantity) FROM cx4_copy.temp_piece WHERE tenant_id = :'tenant' AND "
        "recorded_at >= '2026-12-18T00:00:00Z' AND recorded_at < '2026-12-18T06:00:00Z'"
    ),
    "text_search": (
        "SELECT piece_id,quality FROM cx4_copy.temp_piece WHERE tenant_id = :'tenant' AND quality "
        "LIKE 'Cotton%' ORDER BY quality,piece_id LIMIT 50"
    ),
    "nested_json": (
        "SELECT "
        "jsonb_build_object('lot','00534','total',SUM(quantity),'pieces',jsonb_agg(jsonb_build_obje"
        "ct('piece_id',piece_id,'quantity',quantity,'design',design,'colour',colour) ORDER BY "
        "piece_id)) FROM cx4_copy.temp_piece WHERE tenant_id = :'tenant' AND lot_code = '00534'"
    ),
    "top_n": (
        "SELECT piece_id,quantity FROM cx4_copy.temp_piece WHERE tenant_id = :'tenant' ORDER BY "
        "quantity DESC,piece_id LIMIT 20"
    ),
}
INDEXES = (
    (
        "CREATE INDEX cx4_date_page ON cx4_copy.temp_piece (tenant_id,recorded_at,piece_id) "
        "INCLUDE (quantity)"
    ),
    (
        "CREATE INDEX cx4_quality ON cx4_copy.temp_piece (tenant_id,quality "
        "text_pattern_ops,piece_id) INCLUDE (quantity)"
    ),
    (
        "CREATE INDEX cx4_lot ON cx4_copy.temp_piece (tenant_id,lot_code,piece_id) INCLUDE "
        "(quantity,design,colour)"
    ),
    "CREATE INDEX cx4_top ON cx4_copy.temp_piece (tenant_id,quantity DESC,piece_id)",
)


def validate_query(name, query, tenant):
    # Exact allowlist prevents a comment/string/OR from masquerading as a tenant boundary.
    if name not in QUERIES or query != QUERIES[name] or SCOPE not in query:
        raise ValueError("Only the exact tenant-scoped report query is allowed")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{3,63}", tenant):
        raise ValueError("Tenant must be a bounded ASCII opaque identifier")


def validate_runs(runs):
    if not 30 <= runs <= 100:
        raise ValueError("Runs must be between 30 and 100")


def summarize(values):
    if not values or any(not math.isfinite(x) or x < 0 for x in values):
        raise ValueError("Measurements must be nonnegative finite numbers")
    ordered = sorted(values)
    return {
        "n": len(values),
        "p50_ms": median(values),
        "p95_ms": ordered[math.ceil(len(values) * 0.95) - 1],
    }


def scan_rows(plan):
    # Scan-node row visits including rejected rows, multiplied by actual loop count.
    # Heap/index multi-stage scans can visit a row twice; this is work, not unique rows.
    own = 0
    if "Scan" in plan["Node Type"]:
        own = (
            plan.get("Actual Rows", 0)
            + plan.get("Rows Removed by Filter", 0)
            + plan.get("Rows Removed by Index Recheck", 0)
        ) * plan.get("Actual Loops", 1)
    return own + sum(scan_rows(child) for child in plan.get("Plans", []))


def docker(*args, input_data=None, timeout=120):
    result = subprocess.run(  # noqa: S603  Fixed Docker commands; names are generated locally, SQL fixed/allowlisted.
        ["docker", *args],  # noqa: S607  Local operator Docker CLI.
        input=input_data,
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if result.returncode:
        detail = " (SQLSTATE 42501)" if b"42501" in result.stderr else ""
        raise RuntimeError("Owned CX4 Docker operation failed: " + args[0] + detail)
    return result.stdout


def local_only():
    if os.environ.get("APP_ENV") not in {"ci", "local"}:
        raise ValueError("Requires explicit APP_ENV=local or ci")
    if os.environ.get("DOCKER_HOST", "unix://").startswith("unix://") is False:
        raise ValueError("Remote Docker host refused")
    endpoint = (
        docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
        .decode()
        .strip()
    )
    if not endpoint.startswith("unix://"):
        raise ValueError("Remote Docker context refused")


def sql(
    container,
    statement,
    tenant="ten_syn_0001",
    cursor_time="2026-12-18T00:00:00Z",
    cursor_id="initial",
):
    return docker(
        "exec",
        "-i",
        container,
        "psql",
        "-X",
        "-qAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        "tenant=" + tenant,
        "-v",
        "cursor_time=" + cursor_time,
        "-v",
        "cursor_id=" + cursor_id,
        "-U",
        "postgres",
        "-d",
        "cx4_fixture",
        input_data=statement.encode(),
    )


def ready(container):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        result = subprocess.run(  # noqa: S603  Generated owned container name and fixed command.
            [  # noqa: S607  Local operator Docker CLI.
                "docker",
                "exec",
                container,
                "pg_isready",
                "-h",
                "127.0.0.1",
                "-U",
                "postgres",
                "-d",
                "cx4_fixture",
            ],
            capture_output=True,
            timeout=5,
            check=False,
        )
        if result.returncode == 0:
            return
        time.sleep(0.2)
    raise RuntimeError("Owned CX4 database readiness timed out")


@contextmanager
def fixture(image, directory):
    local_only()
    name = "cx4-" + secrets.token_hex(8)
    secret = directory / "admin"
    secret.write_text(secrets.token_hex(32))
    secret.chmod(0o444)  # Private enclosing directory; postgres container UID differs.
    try:
        docker(
            "run",
            "-d",
            "--name",
            name,
            "--label",
            "isolutions.cx4.fixture=true",
            "--network",
            "none",
            "--user",
            "postgres",
            "--read-only",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
            "--memory",
            "384m",
            "--cpus",
            "1",
            "--pids-limit",
            "128",
            "--tmpfs",
            "/var/run/postgresql:uid=999,gid=999,size=1m,mode=0700",
            "--tmpfs",
            "/tmp:size=16m,mode=1777",  # noqa: S108  Private container tmpfs.
            "-v",
            str(secret) + ":/run/secrets/admin:ro",
            "-e",
            "POSTGRES_PASSWORD_FILE=/run/secrets/admin",
            "-e",
            "POSTGRES_DB=cx4_fixture",
            IMAGE,
        )
        ready(name)
        if sql(name, "SHOW server_version_num;").strip() != b"170011":
            raise RuntimeError("Fixture requires PostgreSQL 17.11")
        # Current canonical synthetic generator, not a copied/reimplemented fixture.
        seed = """
import os
from pathlib import Path
from urllib.parse import quote
import psycopg
from core.synthetic_seed import seed_synthetic_dataset
url = 'postgresql://postgres:' + quote(Path('/run/secrets/admin').read_text(),safe='') + '@127.0.0.1:5432/cx4_fixture'
with psycopg.connect(url) as conn:
 report=seed_synthetic_dataset(conn,seed=42,row_count=1000000)
 if report.row_count != 1000000 or str(report.fixture_parity.total_meters) != '534.25':
  raise RuntimeError('Canonical seed parity failed')
print('seed verified: 1000000 rows, 534.25 fixture')
"""
        tool = name + "-seed"
        try:
            docker(
                "run",
                "--rm",
                "--name",
                tool,
                "--label",
                "isolutions.cx4.fixture=true",
                "--network",
                "container:" + name,
                "--read-only",
                "--cap-drop",
                "ALL",
                "--security-opt",
                "no-new-privileges",
                "--memory",
                "256m",
                "--cpus",
                "1",
                "--pids-limit",
                "64",
                "--tmpfs",
                "/tmp:size=16m,mode=1777",  # noqa: S108  Private container tmpfs.
                "-v",
                str(secret) + ":/run/secrets/admin:ro",
                "-v",
                str(ROOT / "services/core") + ":/fixture:ro",
                "-e",
                "APP_ENV=ci",
                "-e",
                "PYTHONPATH=/fixture",
                "--entrypoint",
                "python",
                image,
                "-c",
                seed,
                timeout=180,
            )
        finally:
            subprocess.run(  # noqa: S603  Only this generated owned seed tool.
                ["docker", "rm", "-f", tool],  # noqa: S607  Local operator Docker CLI.
                capture_output=True,
                timeout=30,
                check=False,
            )
        sql(
            name,
            (
                "CREATE SCHEMA cx4_copy; CREATE TABLE cx4_copy.temp_piece (LIKE temp_synthetic.temp_piece "
                "INCLUDING ALL); INSERT INTO cx4_copy.temp_piece SELECT * FROM temp_synthetic.temp_piece; "
                "VACUUM ANALYZE cx4_copy.temp_piece;"
            ),
        )
        sql(
            name,
            (
                "CREATE ROLE cx4_reader; GRANT CONNECT ON DATABASE cx4_fixture TO cx4_reader; GRANT USAGE "
                "ON SCHEMA cx4_copy TO cx4_reader; GRANT SELECT ON cx4_copy.temp_piece TO cx4_reader;"
            ),
        )
        yield name
    finally:
        subprocess.run(  # noqa: S603  Only generated owned containers; no global prune.
            ["docker", "rm", "-f", "-v", name],  # noqa: S607  Local operator Docker CLI.
            capture_output=True,
            timeout=30,
            check=False,
        )


def explain(container, name, tenant, cursor):
    query = QUERIES[name]
    validate_query(name, query, tenant)
    prefix = (
        "SET ROLE cx4_reader; SET statement_timeout='30s'; SET timezone='UTC'; SET "
        "max_parallel_workers_per_gather=0; "
    )
    statement = prefix + "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + query + ";"
    return json.loads(sql(container, statement, tenant, *cursor))[0]


def result_digest(container, name, tenant, cursor):
    validate_query(name, QUERIES[name], tenant)
    data = sql(
        container,
        "SET ROLE cx4_reader; SET statement_timeout='30s'; SET timezone='UTC'; "
        + QUERIES[name]
        + ";",
        tenant,
        *cursor,
    )
    return hashlib.sha256(data).hexdigest()


def verify_runtime_controls(container):
    denied = "SET ROLE cx4_reader; UPDATE cx4_copy.temp_piece SET quantity=quantity WHERE false;"
    try:
        sql(container, "\\set VERBOSITY verbose\n" + denied)
    except RuntimeError as exc:
        if "42501" not in str(exc):
            raise RuntimeError("Write refusal was not a permission denial") from exc
    else:
        raise RuntimeError("Read-only report role unexpectedly wrote")
    sql(
        container,
        "BEGIN; GRANT UPDATE ON cx4_copy.temp_piece TO cx4_reader; "
        "SET LOCAL ROLE cx4_reader; UPDATE cx4_copy.temp_piece SET quantity=quantity WHERE false; ROLLBACK;",
    )
    cursor = ("2026-12-18T00:00:00Z", "initial")
    before = result_digest(container, "nested_json", "ten_syn_0001", cursor)
    volumes = [
        m["Name"]
        for m in json.loads(docker("inspect", container))[0]["Mounts"]
        if m["Type"] == "volume"
    ]
    docker("kill", "--signal", "KILL", container)
    try:
        explain(container, "nested_json", "ten_syn_0001", cursor)
    except RuntimeError:
        pass
    else:
        raise RuntimeError("Killed database unexpectedly answered")
    docker("start", container)
    ready(container)
    after = result_digest(container, "nested_json", "ten_syn_0001", cursor)
    if before != after:
        raise RuntimeError("Crash recovery changed fixture result")
    print(
        "PASS runtime controls: reader write denied42501, rollback grant allows control, "
        "killed DB fails, restart result identical",
        flush=True,
    )
    return volumes


def measure(container, runs, tenant):
    cursor = tuple(
        sql(
            container,
            (
                "SELECT to_char(recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),piece_id FROM "
                "cx4_copy.temp_piece WHERE tenant_id = :'tenant' ORDER BY recorded_at,piece_id OFFSET "
                "49999 LIMIT 1;"
            ),
            tenant,
        )
        .decode()
        .strip()
        .split("|")
    )
    if len(cursor) != 2:
        raise ValueError(
            "Selected tenant must have at least 50050 rows for the paging comparison"
        )
    rows = []
    before = {name: result_digest(container, name, tenant, cursor) for name in QUERIES}
    if before["page_keyset"] != before["page_offset"]:
        raise RuntimeError("Paging variants did not return identical rows")
    for indexed in (False, True):
        if indexed:
            for index in INDEXES:
                sql(container, index + ";")
            sql(container, "VACUUM ANALYZE cx4_copy.temp_piece;")
        for name in QUERIES:
            for cache in ("postgres-shared-buffers-cold-os-cache-uncontrolled", "warm"):
                plans = []
                if cache == "warm":
                    explain(
                        container, name, tenant, cursor
                    )  # explicit unmeasured warm-up
                for _ in range(runs):
                    if cache != "warm":
                        docker("restart", "--time", "10", container, timeout=30)
                        ready(container)
                    plans.append(explain(container, name, tenant, cursor))
                typical = sorted(plans, key=lambda p: p["Execution Time"])[
                    len(plans) // 2
                ]
                plan = typical["Plan"]
                rows.append(
                    {
                        "query": name,
                        "indexed": indexed,
                        "cache": cache,
                        **summarize([p["Execution Time"] for p in plans]),
                        "scan_row_visits": scan_rows(plan),
                        "shared_hit_blocks": plan.get("Shared Hit Blocks", 0),
                        "shared_read_blocks": plan.get("Shared Read Blocks", 0),
                        "temp_written_blocks": plan.get("Temp Written Blocks", 0),
                        "plan": typical,
                    }
                )
                print(
                    json.dumps({k: v for k, v in rows[-1].items() if k != "plan"}),
                    flush=True,
                )
        after = {
            name: result_digest(container, name, tenant, cursor) for name in QUERIES
        }
        if before != after:
            raise RuntimeError(
                "Indexing or repeated measurement changed report results"
            )
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--image", required=True, help="Locally built ai-sync image containing psycopg"
    )
    parser.add_argument("--runs", type=int, default=30)
    parser.add_argument("--controls-only", action="store_true")
    parser.add_argument("--tenant", default="ten_syn_0001")
    parser.add_argument("--output", type=Path, required=True)
    run(parser.parse_args())


def run(args):
    validate_runs(args.runs)
    validate_query("group", QUERIES["group"], args.tenant)
    local_only()
    image = json.loads(docker("image", "inspect", "--", args.image))[0]["Id"]
    # Exclusive creation prevents another run from overwriting accepted evidence.
    with (
        args.output.open("x") as output,
        tempfile.TemporaryDirectory(prefix="isolutions-cx4-") as directory,
    ):
        completed = False
        try:
            with fixture(image, Path(directory)) as container:
                rows = (
                    []
                    if getattr(args, "controls_only", False)
                    else measure(container, args.runs, args.tenant)
                )
                volumes = verify_runtime_controls(container)
                document = {
                    "evidence": "development evidence only",
                    "postgres": "17.11",
                    "seed": 42,
                    "tenant": args.tenant,
                    "rows": 1000000,
                    "runs": args.runs,
                    "tool_image": image,
                    "os_cache": "uncontrolled; cold means PostgreSQL shared buffers after restart",
                    "cpu_limit": 1,
                    "memory_mib": 384,
                    "results": rows,
                }
            for volume in volumes:
                inspected = subprocess.run(  # noqa: S603  Only volume IDs inspected from the owned container.
                    ["docker", "volume", "inspect", volume],  # noqa: S607  Local operator Docker CLI.
                    capture_output=True,
                    timeout=10,
                    check=False,
                )
                if inspected.returncode == 0:
                    raise RuntimeError("Owned fixture volume was not removed")
                if b"no such volume" not in inspected.stderr.lower():
                    raise RuntimeError("Could not verify owned volume removal")
            json.dump(document, output, indent=2)
            completed = True
        finally:
            if not completed:
                args.output.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
