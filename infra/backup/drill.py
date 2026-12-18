"""Run CX3 on the existing synthetic seed contract, within private Docker containers."""

import argparse
import errno
import json
import os
import secrets
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from backup import (
    Refused,
    backup,
    docker,
    exec_sql,
    isolated_postgres,
    require_local_docker,
    restore,
)

ROOT = Path(__file__).resolve().parents[2]


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def run(image):
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise Refused("Drill requires APP_ENV=local or ci")
    require_local_docker()
    image = json.loads(docker("image", "inspect", "--", image))[0]["Id"]
    with tempfile.TemporaryDirectory(prefix="isolutions-cx3-") as directory:
        root = Path(directory)
        secret_dir = root / "secrets"
        secret_dir.mkdir()
        for role in (
            "core_app",
            "core_migrator",
            "auth_app",
            "auth_migrator",
            "aisync_app",
            "aisync_migrator",
        ):
            file = secret_dir / role
            file.write_text(secrets.token_hex(32))
            file.chmod(0o444)
        with isolated_postgres("erp_local", secret_dir) as source:
            docker("exec", source, "mkdir", "-p", "/tmp/cx3")  # noqa: S108  Path is inside the private container tmpfs.
            docker(
                "exec",
                "-i",
                source,
                "sh",
                "-c",
                "cat > /tmp/cx3/bootstrap.sh",
                input_data=(ROOT / "infra/compose/bootstrap.sh").read_bytes(),
            )
            docker(
                "exec",
                "-e",
                "PGHOST=127.0.0.1",
                "-e",
                "PGUSER=postgres",
                "-e",
                "PGDATABASE=erp_local",
                source,
                "sh",
                "/tmp/cx3/bootstrap.sh",  # noqa: S108  Path is inside the private container tmpfs.
            )

            def python_role(role, code):
                args = [
                    "run",
                    "--rm",
                    "--network",
                    "container:" + source,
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
                    "/tmp:size=16m,mode=1777",  # noqa: S108  Path is inside the private container tmpfs.
                    "-e",
                    "APP_ENV=ci",
                    "-e",
                    "PYTHONPATH=/fixture",
                    "-v",
                    str(ROOT / "services/core") + ":/fixture:ro",
                ]
                # Files bind-mounted separately so the private host directory stays 0700.
                args.extend(
                    [
                        "-v",
                        str(
                            secret_dir
                            / ("postgres_admin" if role == "postgres" else role)
                        )
                        + ":/run/secrets/db_password:ro",
                    ]
                )
                launcher = """
import os
from pathlib import Path
from urllib.parse import quote
os.environ["DATABASE_URL"] = "postgresql://" + ROLE + ":" + quote(
    Path("/run/secrets/db_password").read_text(), safe="") + "@127.0.0.1:5432/erp_local"
"""
                name = source + "-tool-" + role
                try:
                    result = docker(
                        *args,
                        "--name",
                        name,
                        "--label",
                        "isolutions.cx3.tool=true",
                        image,
                        "python",
                        "-c",
                        "ROLE=" + repr(role) + "\n" + launcher + "\n" + code,
                        timeout=180,
                    )
                    print(result.decode().strip(), flush=True)
                finally:
                    subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
                        ["docker", "rm", "-f", name],  # noqa: S607  Operator's local Docker CLI.
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=15,
                        check=False,
                    )

            python_role(
                "aisync_migrator",
                "from aisync.db import ensure_schema; ensure_schema(os.environ['DATABASE_URL'])",
            )
            python_role(
                "postgres",
                """
import psycopg
from core.synthetic_seed import seed_synthetic_dataset
with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
    report = seed_synthetic_dataset(conn, seed=42, row_count=1000000)
print("Seeded rows:", report.row_count, "fixture total:", report.fixture_parity.total_meters)
""",
            )
            python_role(
                "aisync_app",
                """
from aisync.idempotency import claim_and_record_effect,payload_hash
assert claim_and_record_effect(
 os.environ["DATABASE_URL"],tenant_id="ten_syn_0001",task_name="aisync.mock_ai",
 idempotency_key="cx3-fixture",payload_hash=payload_hash("synthetic fixture"))
""",
            )
            archive = root / "archive"
            backup(source, archive)
            with patch("backup.restore_metadata", return_value=None):
                try:
                    restore(archive)
                except Refused:
                    print(
                        "Missing database ACL/search-path restoration detected",
                        flush=True,
                    )
                else:
                    raise AssertionError("Missing database metadata was not detected")
            restore(archive)
            # Corruption must fail before creating any restore container.
            original = (archive / "database.dump").read_bytes()
            for corrupt in (original[:64], original[:-1] + bytes([original[-1] ^ 1])):
                (archive / "database.dump").write_bytes(corrupt)
                try:
                    restore(archive)
                except Refused:
                    print("Corrupt/truncated archive refused")
                else:
                    raise AssertionError("Corruption was accepted")
            (archive / "database.dump").write_bytes(original)
            # Positive control after the exact original bytes are restored.
            restore(archive)
            original_postgres = isolated_postgres

            @contextmanager
            def nonempty_database(database, secrets_path):
                with original_postgres(database, secrets_path) as target:
                    exec_sql(
                        target,
                        "CREATE TABLE public.cx3_nonempty (id integer); SELECT to_json(1)",
                    )
                    yield target

            with patch("backup.isolated_postgres", nonempty_database):
                try:
                    restore(archive)
                except Refused as exc:
                    check(
                        "non-empty" in str(exc), "Unexpected non-empty refusal reason"
                    )
                    print("Non-empty database refused", flush=True)
                else:
                    raise AssertionError("Non-empty destination was accepted")
                restore(archive, allow_nonempty=True)

            original_open = Path.open
            rejected = root / "disk-full"

            def disk_full(path, *args, **kwargs):
                if path.name == "database.dump" and args and args[0] == "xb":
                    raise OSError(errno.ENOSPC, "injected disk full")
                return original_open(path, *args, **kwargs)

            with patch.object(Path, "open", disk_full):
                try:
                    backup(source, rejected)
                except OSError as exc:
                    check(
                        exc.errno == errno.ENOSPC,
                        "Expected the injected disk-full error",
                    )
                else:
                    raise AssertionError("Disk failure was not reported")
            check(
                not rejected.exists() and not (root / "disk-full.lock").exists(),
                "Disk failure left published output or lock",
            )
            check(
                not list(root.glob(".cx3-partial-*")),
                "Partial archive remained after failure",
            )
            backup(source, rejected)
            print("Disk-write failure cleaned up; retry succeeded", flush=True)

            # A concurrent/second output cannot overwrite the committed archive.
            try:
                backup(source, archive)
            except Refused:
                print("Existing archive preserved")
            else:
                raise AssertionError("Existing archive overwritten")
            original_run = subprocess.run
            failed = root / "dependency-down"

            def database_down(command, *args, **kwargs):
                if "pg_dump" in command:
                    original_run(
                        ["docker", "kill", source],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        check=True,
                        timeout=15,
                    )
                return original_run(command, *args, **kwargs)

            with patch("backup.subprocess.run", database_down):
                try:
                    backup(source, failed)
                except Refused:
                    pass
                else:
                    raise AssertionError(
                        "A dead source database produced an accepted archive"
                    )
            check(
                not failed.exists() and not list(root.glob(".cx3-partial-*")),
                "Database loss left an accepted or partial archive",
            )
            print(
                "Database loss during dump refused; partial output removed", flush=True
            )
            print(json.dumps({"result": "PASS", "evidence": "development only"}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--image",
        required=True,
        help="Locally built ai-sync image containing approved migrations",
    )
    arguments = parser.parse_args()
    run(arguments.image)
