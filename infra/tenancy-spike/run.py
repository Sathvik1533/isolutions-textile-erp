"""Launch a capped disposable PostgreSQL and a one-shot private probe."""

import argparse
import fcntl
import json
import os
import re
import secrets
import subprocess
import tempfile
import time
from pathlib import Path

IMAGE = "postgres:17.11@sha256:ff87138949ad9a46f32ff23bd6852b52ce024a13dffe9b4087be98292cdd3b4f"


def docker(*args, timeout=25, required=True):
    result = subprocess.run(  # noqa: S603  Fixed Docker argv, no shell or credential arguments.
        ["docker", *args],  # noqa: S607  Operator Docker CLI.
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if required and result.returncode:
        raise RuntimeError(f"CX5 Docker {args[0]} failed with exit {result.returncode}")
    return result


def run(image, tenants, max_connections, pooler_image=None, inject_loss=False):
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise ValueError("Set APP_ENV=local or ci for the synthetic tenancy fixture")
    endpoint = docker(
        "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"
    ).stdout.strip()
    if not endpoint.startswith(b"unix://") or not os.environ.get(
        "DOCKER_HOST", "unix://"
    ).startswith("unix://"):
        raise ValueError("CX5 requires a local Docker socket")
    with Path(__file__).open("rb") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError(
                "CX5 fixture already running from this checkout"
            ) from None
        run_locked(image, tenants, max_connections, pooler_image, inject_loss)


def run_locked(image, tenants, max_connections, pooler_image, inject_loss):
    tool_image = (
        docker("image", "inspect", "--format", "{{.Id}}", "--", image)
        .stdout.decode()
        .strip()
    )
    fixture = "cx5-" + secrets.token_hex(8)
    probe = fixture + "-probe"
    pooler = fixture + "-pooler"
    resources = (
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--cpus=1",
        "--pids-limit=128",
        "--label=isolutions.cx5.fixture=true",
    )
    with tempfile.TemporaryDirectory(prefix="isolutions-cx5-") as directory:
        root = Path(directory)
        for name in [
            "postgres",
            "observer_control",
            "fleet_migrator",
            *(f"r_{i:032x}" for i in range(1, tenants + 1)),
        ]:
            path = root / name
            path.write_text(secrets.token_hex(24))
            path.chmod(0o444)
        volumes = []
        try:
            docker(
                "run",
                "-d",
                "--name",
                fixture,
                *resources,
                "--network=none",
                "--memory=384m",
                "--read-only",
                "--user=postgres",
                "--tmpfs=/var/run/postgresql:uid=999,gid=999,size=1m,mode=0700",
                "--tmpfs=/tmp:size=16m,mode=1777",
                "-v",
                f"{root / 'postgres'}:/run/admin:ro",
                "-e",
                "POSTGRES_PASSWORD_FILE=/run/admin",
                IMAGE,
                "postgres",
                "-c",
                f"max_connections={max_connections}",
                "-c",
                "reserved_connections=12",
                "-c",
                "superuser_reserved_connections=3",
                "-c",
                "shared_buffers=32MB",
                "-c",
                "log_min_messages=panic",
                "-c",
                "log_min_error_statement=panic",
            )
            inspect = json.loads(docker("inspect", fixture).stdout)[0]
            volumes = [
                mount["Name"]
                for mount in inspect["Mounts"]
                if mount["Type"] == "volume"
            ]
            deadline = time.monotonic() + 40
            while docker(
                "exec", fixture, "pg_isready", "-h", "127.0.0.1", required=False
            ).returncode:
                if time.monotonic() >= deadline:
                    raise RuntimeError("CX5 PostgreSQL readiness deadline exceeded")
                time.sleep(0.2)
            if pooler_image:
                auth_file = root / "pooler-users"
                auth_file.write_text(
                    "".join(
                        f'"{path.name}" "{path.read_text()}"\n'
                        for path in root.iterdir()
                    )
                )
                auth_file.chmod(0o444)
                config = root / "pgbouncer.ini"
                config.write_text(
                    "[databases]\n* = host=127.0.0.1 port=5432\n[pgbouncer]\n"
                    "listen_addr=127.0.0.1\nlisten_port=6432\nunix_socket_dir=\n"
                    "auth_type=scram-sha-256\nauth_file=/run/users\n"
                    "pool_mode=transaction\ndefault_pool_size=1\nmax_db_connections=1\n"
                    "max_client_conn=100\nmax_prepared_statements=32\nquery_wait_timeout=2\n"
                    "log_connections=0\nlog_disconnections=0\n"
                )
                config.chmod(0o444)
                docker(
                    "run",
                    "-d",
                    "--name",
                    pooler,
                    *resources,
                    "--memory=64m",
                    "--read-only",
                    "--network",
                    "container:" + fixture,
                    "-v",
                    f"{auth_file}:/run/users:ro",
                    "-v",
                    f"{config}:/run/pgbouncer.ini:ro",
                    pooler_image,
                    "/run/pgbouncer.ini",
                )
                deadline = time.monotonic() + 10
                while docker(
                    "exec",
                    fixture,
                    "pg_isready",
                    "-h",
                    "127.0.0.1",
                    "-p",
                    "6432",
                    required=False,
                ).returncode:
                    if time.monotonic() >= deadline:
                        raise RuntimeError("CX5 PgBouncer readiness deadline exceeded")
                    time.sleep(0.2)
            mounts = [
                arg
                for path in root.iterdir()
                if path.name not in {"pooler-users", "pgbouncer.ini"}
                for arg in ("-v", f"{path}:/run/cx5/{path.name}:ro")
            ]
            if inject_loss:
                docker("kill", "--signal", "KILL", fixture)
            result = docker(
                "run",
                "--rm",
                "--name",
                probe,
                *resources,
                "--memory=192m",
                "--read-only",
                "--network",
                "container:" + fixture,
                "-e",
                "APP_ENV=ci",
                "-e",
                "PYTHONDONTWRITEBYTECODE=1",
                *mounts,
                "-v",
                f"{Path(__file__).resolve().parent}:/fixture:ro",
                "--entrypoint=python",
                tool_image,
                "/fixture/probe.py",
                "--tenants",
                str(tenants),
                *(("--pooler",) if pooler_image else ()),
                timeout=90,
                required=False,
            )
            if result.returncode:
                match = re.fullmatch(
                    rb"Fixture SQL failed \(([0-9A-Z]{5}|connection error)\)\s*",
                    result.stderr,
                )
                detail = match.group(1).decode() if match else "fixture check failed"
                raise RuntimeError(f"CX5 probe exited {result.returncode}: {detail}")
            evidence = json.loads(result.stdout)
            if pooler_image:
                memory = docker(
                    "exec", pooler, "cat", "/sys/fs/cgroup/memory.stat", required=False
                )
                if memory.returncode == 0:
                    fields = dict(
                        line.split() for line in memory.stdout.decode().splitlines()
                    )
                    evidence["pooler_post_workload_anon_bytes"] = int(fields["anon"])
        finally:
            docker("rm", "-f", probe, required=False)
            if pooler_image:
                docker("rm", "-f", "-v", pooler, required=False)
            docker("rm", "-f", "-v", fixture, required=False)
            for volume in volumes:
                check = docker("volume", "inspect", volume, required=False)
                if (
                    check.returncode == 0
                    or b"no such volume" not in check.stderr.lower()
                ):
                    raise RuntimeError("Could not verify removal of fixture volume")
        evidence["owned_volumes_removed"] = len(volumes)
        print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", required=True)
    parser.add_argument("--tenants", type=int, choices=(15, 30), default=15)
    parser.add_argument("--max-connections", type=int, choices=(50, 429), default=50)
    parser.add_argument("--pooler-image", default=None)
    parser.add_argument("--inject-loss", action="store_true")
    args = parser.parse_args()
    run(
        args.image,
        args.tenants,
        args.max_connections,
        args.pooler_image,
        args.inject_loss,
    )
