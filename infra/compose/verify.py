"""CI acceptance checks for the live local-foundation stack. Never print inspect payloads."""

import json
import math
import os
import platform
import re
import selectors
import statistics
import subprocess
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = [
    "docker",
    "compose",
    "-p",
    "isolutions",
    "-f",
    str(ROOT / "compose.yaml"),
    "--profile",
    "full",
]
MEMORY_BUDGET_MIB = 4096.0
_MEM_RE = re.compile(r"^\s*([0-9]+(?:\.[0-9]+)?)\s*(KiB|MiB|GiB|kB|MB|GB|B)\s*$")
_MEM_FACTORS_MIB = {
    "B": 1.0 / (1024.0 * 1024.0),
    "KiB": 1.0 / 1024.0,
    "MiB": 1.0,
    "GiB": 1024.0,
    "kB": 1000.0 / (1024.0 * 1024.0),
    "MB": (1000.0 * 1000.0) / (1024.0 * 1024.0),
    "GB": (1000.0 * 1000.0 * 1000.0) / (1024.0 * 1024.0),
}


def parse_mem_mib(usage: str) -> float:
    if not isinstance(usage, str) or not usage.strip():
        raise ValueError(f"Malformed MemUsage string: {usage!r}")
    parts = usage.split("/")
    if len(parts) > 2:
        raise ValueError(f"Malformed MemUsage string: {usage!r}")
    if len(parts) == 2 and not parts[1].strip():
        raise ValueError(f"Malformed MemUsage string: {usage!r}")
    match = _MEM_RE.match(parts[0].strip())
    if not match:
        raise ValueError(f"Malformed MemUsage string: {usage!r}")
    value = float(match.group(1))
    unit = match.group(2)
    return value * _MEM_FACTORS_MIB[unit]


def evaluate_memory_budget(
    rows: list[tuple[str, str]],
    states: dict[str, dict[str, Any]],
    budget_mib: float = MEMORY_BUDGET_MIB,
) -> dict[str, float]:
    assert rows, "No container memory rows reported"
    for name, state in states.items():
        restart_count = state["RestartCount"]
        oom_killed = (
            state["OOMKilled"] if "OOMKilled" in state else state["State"]["OOMKilled"]
        )
        assert not isinstance(restart_count, bool) and restart_count == 0, (
            f"{name} RestartCount={restart_count}"
        )
        assert oom_killed is False, f"{name} OOMKilled={oom_killed}"

    usage_mib = {name: parse_mem_mib(mem_usage) for name, mem_usage in rows}
    total_mib = sum(usage_mib.values())
    assert total_mib <= budget_mib, (
        f"Total memory {total_mib:.2f} MiB exceeds budget {budget_mib:.2f} MiB"
    )
    return usage_mib


def output(*args: str) -> str:
    return subprocess.check_output(args, text=True).strip()


def execute(service: str, *args: str) -> str:
    return output(*COMPOSE, "exec", "-T", service, *args)


def check_stack() -> None:
    credentials = [f.read_text().strip() for f in (ROOT / "secrets").iterdir()]
    secret_mounts = {
        "postgres": {"postgres_admin"},
        "bootstrap": {
            "postgres_admin",
            "core_app",
            "core_migrator",
            "auth_app",
            "auth_migrator",
            "aisync_app",
            "aisync_migrator",
        },
        "core": {"db_password", "django_key", "service_token_from_auth"},
        "migrate": {"db_password", "django_key", "service_token_from_auth"},
        "auth": {"db_password", "auth_signing_key.pem", "service_token_from_auth"},
        "ai-sync": {"db_password", "broker_password"},
        "worker": {"db_password", "broker_password"},
        "aisync-migrate": {"db_password"},
        "cache": {"valkey_password"},
        "broker": {"valkey_password"},
        "session": {"valkey_password"},
        "proxy": set(),
    }
    for service in output(*COMPOSE, "config", "--services").splitlines():
        cid = output(*COMPOSE, "ps", "-aq", service)
        raw = output("docker", "inspect", cid)
        info = json.loads(raw)[0]
        # Check JSON-decoded strings too (multiline private keys are escaped in JSON).
        metadata = str(info["Config"])
        assert all(
            value not in raw and repr(value)[1:-1] not in metadata
            for value in credentials
        ), service
        mounted = [
            m for m in info["Mounts"] if m["Destination"].startswith("/run/secrets/")
        ]
        assert {Path(m["Destination"]).name for m in mounted} == secret_mounts[
            service
        ], service
        assert all(not m["RW"] for m in mounted), service
        host = info["HostConfig"]
        assert host["Memory"] > 0 and host["NanoCpus"] > 0 and host["PidsLimit"] > 0, (
            service
        )
        assert host["ReadonlyRootfs"] and "ALL" in host["CapDrop"], service
        assert any("no-new-privileges" in option for option in host["SecurityOpt"]), (
            service
        )
        assert info["Config"]["StopTimeout"] == 40, service
        assert info["RestartCount"] == 0 and not info["State"]["OOMKilled"], service
        networks = {"isolutions_default"}
        bindings = host["PortBindings"] or {}
        if service == "proxy":
            networks.add("isolutions_ingress")
            expected = {
                f"{port}/tcp": [{"HostIp": "127.0.0.1", "HostPort": str(port)}]
                for port in range(18000, 18003)
            }
            assert bindings == expected, service
            assert execute("proxy", "id", "-u") == "101"
            execute("proxy", "nginx", "-t")
            health_log = info["State"]["Health"]["Log"]
            healthy = next(
                sample["End"] for sample in health_log if sample["ExitCode"] == 0
            )
            elapsed = datetime.fromisoformat(healthy) - datetime.fromisoformat(
                info["State"]["StartedAt"]
            )
            print(
                f"Proxy start to observed healthy probe: {elapsed.total_seconds():.2f} seconds"
            )
        else:
            assert not bindings, service
        assert set(info["NetworkSettings"]["Networks"]) == networks, service
        if service in {"bootstrap", "migrate", "aisync-migrate"}:
            assert (
                info["State"]["Status"] == "exited" and info["State"]["ExitCode"] == 0
            ), service
        else:
            assert info["State"]["Health"]["Status"] == "healthy", service
    assert (
        output(
            "docker", "network", "inspect", "-f", "{{.Internal}}", "isolutions_default"
        )
        == "true"
    )


def probe(
    port: int, path: str, status: int, *, method: str = "GET", code: str = ""
) -> None:
    rid = uuid4().hex
    request = Request(
        f"http://127.0.0.1:{port}{path}", method=method, headers={"X-Request-ID": rid}
    )
    try:
        response = urlopen(request, timeout=8)
    except HTTPError as error:
        response = error
    with response:
        assert response.status == status, (port, path, response.status)
        assert response.headers["X-Request-ID"] == rid
        if method == "HEAD":
            assert response.read() == b""
            return
        body = json.load(response)
        if code:
            assert response.headers.get_content_type() == "application/problem+json"
            assert (
                body["status"] == status
                and body["code"] == code
                and body["request_id"] == rid
            )
        else:
            assert body == {"status": "ready" if path == "/readyz" else "ok"}


def check_routes() -> None:
    for port in range(18000, 18003):
        probe(port, "/healthz", 200)
        probe(port, "/readyz", 200)
        probe(port, "/readyz", 200, method="HEAD")
        for path in (
            "/internal/v1/sessions/introspect",
            "/internal/v1/identity/resolve",
            "/internal/v1/jwks",
            "/docs",
            "/openapi.json",
            "/admin/",
            "/HEALTHZ",
        ):
            probe(port, path, 404, code="NOT_FOUND")
        probe(port, "/readyz", 405, method="POST", code="METHOD_NOT_ALLOWED")

    # Slice 6: auth -> core call over the internal Compose network with service credential & request ID.
    execute(
        "auth",
        "python",
        "/opt/launch.py",
        "python",
        "-c",
        """
import asyncio, os
from uuid import uuid4
import httpx
from authsvc.config import read_config
from authsvc.core_client import resolve_identity

cfg = read_config(os.environ)
UNKNOWN = {"erp_user_ref": "ci-unknown-ref", "site": "ci-site"}

async def main():
    rid = uuid4().hex
    # A valid service token and an unknown ERP user must return 404, which resolve_identity maps to None.
    assert await resolve_identity(cfg, "ci-unknown-ref", "ci-site", rid) is None
    async with httpx.AsyncClient(timeout=3.0) as client:
        url = f"{cfg.core_base_url}/internal/v1/identity/resolve"
        for bad_headers in ({"X-Request-ID": rid}, {"X-Request-ID": rid, "X-Service-Token": "wrong-token"}):
            r = await client.post(url, json=UNKNOWN, headers=bad_headers)
            assert r.status_code == 401 and r.headers["X-Request-ID"] == rid, (r.status_code, r.text)
            assert r.json()["code"] == "SERVICE_UNAUTHORIZED", r.json()

asyncio.run(main())
""",
    )


def check_egress() -> None:
    # Inspect each live network namespace from the CI runner, including IPv6.
    # Looking up a documentation address sends no packets outside the project.
    for service in (
        "core",
        "auth",
        "ai-sync",
        "worker",
        "postgres",
        "cache",
        "session",
        "broker",
    ):
        cid = output(*COMPOSE, "ps", "-q", service)
        pid = output("docker", "inspect", "-f", "{{.State.Pid}}", cid)
        for address in ("192.0.2.1", "2001:db8::1"):
            route = subprocess.run(
                ["sudo", "nsenter", "-t", pid, "-n", "ip", "route", "get", address],
                check=False,
                capture_output=True,
                text=True,
                env={**os.environ, "LC_ALL": "C"},
            )
            assert route.returncode and "unreachable" in route.stderr.lower(), (
                service,
                address,
                route.stderr,
            )


def check_proxy_outage() -> None:
    # Last check on the disposable CI stack. Verify one failed upstream cannot serve another port.
    old_id = output(*COMPOSE, "ps", "-q", "auth")
    proxy_id = output(*COMPOSE, "ps", "-q", "proxy")
    started = output("docker", "inspect", "-f", "{{.State.StartedAt}}", proxy_id)
    output(*COMPOSE, "stop", "auth")
    probe(18001, "/readyz", 503, code="PROVIDER_UNAVAILABLE")
    probe(18000, "/readyz", 200)
    probe(18002, "/readyz", 200)

    output(
        *COMPOSE,
        "up",
        "--no-deps",
        "--no-build",
        "--force-recreate",
        "--wait",
        "--wait-timeout",
        "60",
        "auth",
    )
    assert output(*COMPOSE, "ps", "-q", "auth") != old_id
    # Allow the bounded Docker DNS cache to expire. Only repeat a readiness GET.
    deadline = time.monotonic() + 12
    while True:
        try:
            probe(18001, "/readyz", 200)
            break
        except AssertionError:
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)
    assert output(*COMPOSE, "ps", "-q", "proxy") == proxy_id
    assert (
        output("docker", "inspect", "-f", "{{.State.StartedAt}}", proxy_id) == started
    )
    print("Auth recreated; the same Nginx process served its readiness response.")


def check_roles() -> None:
    # Use a transaction so the synthetic table disappears even if an assertion fails.
    # Role prefix -> schema: the auth service's schema is "authsvc" because Supabase reserves "auth".
    schemas = {"core": "core", "auth": "authsvc", "aisync": "aisync"}
    for role, schema in schemas.items():
        other_role = "core" if role == "auth" else "auth"
        other = schemas[other_role]
        sql = f"""
            BEGIN;
            SET LOCAL ROLE {other_role}_migrator;
            CREATE TABLE {other}.slice5_private_probe (id integer);
            SET LOCAL ROLE {role}_migrator;
            CREATE TABLE {schema}.slice5_probe (id integer);
            SET LOCAL ROLE {role}_app;
            INSERT INTO {schema}.slice5_probe VALUES (1);
            SELECT count(*) = 1
                AND NOT has_schema_privilege(current_user, '{schema}', 'CREATE')
                AND NOT has_schema_privilege(current_user, '{other}', 'USAGE')
                AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
                AND NOT pg_has_role(current_user, '{role}_migrator', 'MEMBER')
            FROM {schema}.slice5_probe;
            DO $test$
            BEGIN
                BEGIN
                    CREATE TABLE {schema}.forbidden_ddl (id integer);
                    RAISE EXCEPTION 'runtime DDL unexpectedly succeeded';
                EXCEPTION WHEN insufficient_privilege THEN NULL;
                END;
                BEGIN
                    PERFORM * FROM {other}.slice5_private_probe;
                    RAISE EXCEPTION 'cross-schema read unexpectedly succeeded';
                EXCEPTION WHEN insufficient_privilege THEN NULL;
                END;
            END $test$;
            ROLLBACK;
        """
        result = execute(
            "postgres",
            "sh",
            "-ec",
            'exec psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$POSTGRES_DB" -c "$1"',
            "sh",
            sql,
        )
        assert result == "t", schema


def check_valkey() -> None:
    for service in ("cache", "session", "broker"):
        unauthenticated = execute(service, "valkey-cli", "ping")
        assert "NOAUTH" in unauthenticated, service
        result = execute(
            service,
            "sh",
            "-ec",
            'export VALKEYCLI_AUTH="$(cat /run/secrets/valkey_password)"; '
            "valkey-cli --raw CONFIG GET maxmemory-policy; valkey-cli --raw CONFIG GET appendonly",
        )
        policy, aof = (
            ("allkeys-lru", "no") if service == "cache" else ("noeviction", "yes")
        )
        assert result.splitlines() == ["maxmemory-policy", policy, "appendonly", aof], (
            service
        )


def _query_count(table: str, tenant_id: str, key: str) -> int:
    sql = (
        f"SELECT count(*) FROM aisync.{table} "
        f"WHERE tenant_id = '{tenant_id}' AND idempotency_key = '{key}'"
    )
    return int(
        execute(
            "postgres",
            "sh",
            "-ec",
            'exec psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$POSTGRES_DB" -c "$1"',
            "sh",
            sql,
        )
    )


def _effect_count(tenant_id: str, key: str) -> int:
    return _query_count("mock_effects", tenant_id, key)


def _claim_count(tenant_id: str, key: str) -> int:
    return _query_count("idempotency_claims", tenant_id, key)


def _wait_worker_log(task_id: str, status_msg: str, timeout: float = 75.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        logs = output(*COMPOSE, "logs", "--no-color", "worker")
        if any(task_id in line and status_msg in line for line in logs.splitlines()):
            return
        time.sleep(1.0)
    raise AssertionError(
        f"Expected ({task_id!r}, {status_msg!r}) in worker logs within {timeout}s"
    )


def _wait_effect(
    tenant_id: str, key: str, expected: int = 1, timeout: float = 20.0
) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if _effect_count(tenant_id, key) == expected:
            return
        time.sleep(0.5)
    raise AssertionError(
        f"Expected {expected} effects for ({tenant_id}, {key}), got {_effect_count(tenant_id, key)}"
    )


def check_broker_and_idempotency() -> None:
    def enqueue(expr: str) -> str:
        return execute(
            "ai-sync",
            "python",
            "/opt/launch.py",
            "python",
            "-c",
            f"from aisync.worker import app; from aisync.tasks import mock_ai; app.set_current(); r = {expr}; print(r.id)",
        )

    k_dup = f"slice7-dup-{uuid4().hex[:16]}"
    k_eta = f"slice7-eta-{uuid4().hex[:16]}"
    k_retry = f"slice7-rty-{uuid4().hex[:16]}"
    k_exhaust = f"slice7-exh-{uuid4().hex[:16]}"
    k_kill = f"slice7-kil-{uuid4().hex[:16]}"
    k_brk = f"slice7-brk-{uuid4().hex[:16]}"

    # Queue retry exhaustion early so its ~62s backoff overlaps with the other checks.
    exhaust_id = enqueue(
        f"mock_ai.delay({k_exhaust!r}, 'exhaust', tenant_id='tenant-a', fail_times=10)"
    )

    # 1. Task run, duplicate-processing safety, and tenant-aware isolation.
    enqueue(f"mock_ai.delay({k_dup!r}, 'run1', tenant_id='tenant-a')")
    _wait_effect("tenant-a", k_dup, 1)
    enqueue(
        f"mock_ai.delay({k_dup!r}, 'run1', tenant_id='tenant-a')"
    )  # same key AND payload: a redelivery
    time.sleep(2)
    assert (
        _effect_count("tenant-a", k_dup) == 1 and _claim_count("tenant-a", k_dup) == 1
    )
    enqueue(f"mock_ai.delay({k_dup!r}, 'run3', tenant_id='tenant-b')")
    _wait_effect("tenant-b", k_dup, 1)
    assert _claim_count("tenant-b", k_dup) == 1

    # 2. Countdown / ETA.
    enqueue(
        f"mock_ai.apply_async(({k_eta!r}, 'eta'), kwargs={{'tenant_id': 'tenant-a'}}, countdown=2)"
    )
    assert _effect_count("tenant-a", k_eta) == 0
    _wait_effect("tenant-a", k_eta, 1, timeout=15.0)

    # 3. Retry with backoff.
    enqueue(f"mock_ai.delay({k_retry!r}, 'retry', tenant_id='tenant-a', fail_times=1)")
    _wait_effect("tenant-a", k_retry, 1, timeout=20.0)

    # 4. Late-ack redelivery after SIGKILL (kill -9) mid-task.
    enqueue(
        f"mock_ai.delay({k_kill!r}, 'kill', tenant_id='tenant-a', sleep_seconds=4.0)"
    )
    time.sleep(1.5)
    worker_cid = output(*COMPOSE, "ps", "-q", "worker")
    output("docker", "kill", "-s", "KILL", worker_cid)
    assert _effect_count("tenant-a", k_kill) == 0
    output(
        *COMPOSE,
        "up",
        "--no-deps",
        "--no-build",
        "--wait",
        "--wait-timeout",
        "60",
        "worker",
    )
    # Recovery takes about visibility_timeout (45 s in CI, 600 s in production) plus one 10 s restore sweep.
    _wait_effect("tenant-a", k_kill, 1, timeout=150.0)
    time.sleep(
        12
    )  # one more sweep: a duplicate redelivery would show up as a second effect
    assert (
        _effect_count("tenant-a", k_kill) == 1 and _claim_count("tenant-a", k_kill) == 1
    )

    # 5. Broker restart preserves queued task (AOF + noeviction).
    output(*COMPOSE, "stop", "worker")
    enqueue(f"mock_ai.delay({k_brk!r}, 'broker-restart', tenant_id='tenant-a')")
    output(*COMPOSE, "restart", "broker")
    output(
        *COMPOSE,
        "up",
        "--no-deps",
        "--no-build",
        "--wait",
        "--wait-timeout",
        "60",
        "worker",
    )
    _wait_effect("tenant-a", k_brk, 1, timeout=25.0)
    _wait_worker_log(exhaust_id, "task failed", timeout=75.0)
    assert _effect_count("tenant-a", k_exhaust) == 0
    assert _claim_count("tenant-a", k_exhaust) == 0
    print(
        "Valkey 9.2.2 + Celery 5.7.0 acceptance (run, dedup, tenant, ETA, retry, exhaustion, kill -9, broker restart) passed."
    )


def measure_memory(stage: str) -> dict[str, float]:
    cids = [c for c in output(*COMPOSE, "ps", "-q").splitlines() if c]
    assert cids, f"No running Compose containers found for {stage}"
    stats_raw = output(
        "docker",
        "stats",
        "--no-stream",
        "--format",
        r"{{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.PIDs}}",
        *cids,
    )
    table_rows: list[tuple[str, str, str, str]] = []
    for line in stats_raw.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) != 4:
            raise ValueError(f"Malformed docker stats row: {line!r}")
        table_rows.append((parts[0], parts[1], parts[2], parts[3]))

    inspect_raw = output("docker", "inspect", *cids)
    states = {
        info["Name"].lstrip("/"): {
            "RestartCount": info["RestartCount"],
            "OOMKilled": info["State"]["OOMKilled"],
        }
        for info in json.loads(inspect_raw)
    }
    usage_mib = evaluate_memory_budget(
        [(name, mem_usage) for name, mem_usage, _, _ in table_rows],
        states,
        budget_mib=MEMORY_BUDGET_MIB,
    )
    total_mib = sum(usage_mib.values())
    print(f"=== Compose memory ({stage}) ===")
    for name, mem_usage, mem_perc, pids in table_rows:
        print(
            f"  {name:24s}  {usage_mib[name]:7.2f} MiB  ({mem_usage})  {mem_perc}  PIDs={pids}"
        )
    print(f"Total ({stage}): {total_mib:.2f} MiB / {MEMORY_BUDGET_MIB:.1f} MiB budget")
    return usage_mib


def latency_summary(samples):
    """Min, median, nearest-rank p95 and max. Measurements carry no target."""
    if not samples or any(not math.isfinite(value) or value < 0 for value in samples):
        raise ValueError("Latency samples must be finite, non-negative and non-empty")
    ordered = sorted(samples)
    return (
        ordered[0],
        statistics.median(ordered),
        ordered[math.ceil(len(ordered) * 0.95) - 1],
        ordered[-1],
    )


def wait_for_health(
    service, check, *, timeout=60, clock=time.monotonic, sleep=time.sleep
):
    start = clock()
    while True:
        elapsed = clock() - start
        if elapsed >= timeout:
            raise TimeoutError(f"{service} never became healthy within {timeout}s")
        if check():
            return elapsed
        sleep(0.05)


def measure_cold_starts():
    """Process-cold API restarts. PostgreSQL, Valkey and OS caches remain warm."""
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise RuntimeError("Cold-start measurement requires a local or ci environment")
    from urllib.error import URLError

    label = (
        "CI amd64 evidence"
        if os.environ.get("CI") == "true" and platform.machine() == "x86_64"
        else "development evidence only"
    )
    print(f"=== CX2 process-cold measurements (milliseconds), {label} ===")
    print(
        "PostgreSQL/Valkey/OS caches retained; first request below is a readiness probe."
    )
    print(
        "This table measures readiness probes. The CI workload table is reported separately."
    )
    print("| service | metric | n | min | p50 | p95 nearest rank | max |")
    for service, port in (("core", 18000), ("auth", 18001), ("ai-sync", 18002)):
        samples: dict[str, list[float]] = {
            key: []
            for key in (
                "first healthz",
                "first readyz",
                "first measured readyz",
                "100th measured readyz",
            )
        }
        for _ in range(10):
            # Bound Docker itself as well as the HTTP requests.
            subprocess.run(
                [
                    *COMPOSE,
                    "up",
                    "--no-deps",
                    "--no-build",
                    "--force-recreate",
                    "-d",
                    service,
                ],
                check=True,
                timeout=40,
                capture_output=True,
            )
            cid = subprocess.check_output(
                [*COMPOSE, "ps", "-q", service], text=True, timeout=10
            ).strip()
            timestamp = subprocess.check_output(
                ["docker", "inspect", "-f", "{{.State.StartedAt}}", cid],
                text=True,
                timeout=10,
            ).strip()
            started = datetime.fromisoformat(timestamp)
            for path, key in (
                ("/healthz", "first healthz"),
                ("/readyz", "first readyz"),
            ):

                def check(port=port, path=path):
                    try:
                        with urlopen(
                            f"http://127.0.0.1:{port}{path}", timeout=1
                        ) as response:
                            return response.status == 200
                    except (URLError, TimeoutError):
                        return False

                wait_for_health(service, check)
                elapsed = (
                    datetime.now(started.tzinfo) - started
                ).total_seconds() * 1000
                if elapsed < 0:
                    raise RuntimeError(
                        "Container start timestamp is in the future; clock evidence is invalid"
                    )
                samples[key].append(elapsed)
            for request_number in range(1, 101):
                before = time.perf_counter()
                with urlopen(f"http://127.0.0.1:{port}/readyz", timeout=5) as response:
                    if response.status != 200:
                        raise RuntimeError(
                            f"{service} became unavailable during the measured requests"
                        )
                    response.read()
                elapsed = (time.perf_counter() - before) * 1000
                if request_number in (1, 100):
                    samples[
                        "first measured readyz"
                        if request_number == 1
                        else "100th measured readyz"
                    ].append(elapsed)
        for metric, values in samples.items():
            summary = latency_summary(values)
            print(
                f"| {service} | {metric} | {len(values)} | "
                + " | ".join(f"{value:.3f}" for value in summary)
                + " |"
            )


def parse_workload_result(raw: bytes) -> tuple[float, float]:
    try:
        result = json.loads(raw)
    except (ValueError, UnicodeError):
        raise RuntimeError("Invalid workload timing output") from None
    if (
        not isinstance(result, list)
        or len(result) != 2
        or any(
            type(value) not in {int, float}
            or value < 0
            or value > 10**12
            or not math.isfinite(value)
            for value in result
        )
    ):
        raise RuntimeError("Invalid workload timing output")
    return float(result[0]), float(result[1])


def run_workload_command(
    label: str, args: list[str], *, timeout: int, script: str | None = None
) -> bytes:
    try:
        result = subprocess.run(
            args,
            input=script.encode() if script is not None else None,
            capture_output=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"{label} workload benchmark timed out") from None
    if result.returncode:
        safe = re.fullmatch(
            rb"CX2B_(LOGIN_401|LOGIN_429|CORE_401|HTTP_UNAVAILABLE|EFFECT_TIMEOUT|TOKEN_EXPIRED|(?:LOGIN|CORE)_[45][0-9]{2}_(?:AUTH_UNAVAILABLE|AUTH_VERIFIER_UNAVAILABLE|VALIDATION_ERROR|INTERNAL_ERROR|UNKNOWN)_N[0-9]{1,3})\s*",
            result.stderr,
        )
        suffix = f" ({safe.group(1).decode()})" if safe else ""
        raise RuntimeError(f"{label} workload benchmark failed{suffix}")
    return result.stdout


# Executed via stdin inside Auth. Passwords and tokens stay in that Python process.
_AUTH_WORKLOAD = """
import json
import sys
from time import monotonic, perf_counter, sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from authsvc.verifier import DEFAULT_SYNTHETIC_USERS

mode = sys.argv[1]
body = json.dumps({
    'username': 'clerk', 'password': DEFAULT_SYNTHETIC_USERS['clerk'][0],
    'device_label': 'CI benchmark'
}).encode()

def request(url, *, body=None, headers=None, label):
    try:
        with urlopen(Request(url, data=body, headers=headers or {}), timeout=5) as response:
            return json.load(response)
    except HTTPError as error:
        if label == 'LOGIN' and error.code in (401, 429):
            raise SystemExit(f'CX2B_LOGIN_{error.code}') from None
        if label == 'CORE' and error.code == 401:
            raise SystemExit('CX2B_CORE_401') from None
        try:
            code = json.loads(error.read(4096)).get('code')
        except (ValueError, AttributeError, OSError):
            code = None
        allowed = ('AUTH_UNAVAILABLE', 'AUTH_VERIFIER_UNAVAILABLE', 'VALIDATION_ERROR', 'INTERNAL_ERROR')
        code = code if code in allowed else 'UNKNOWN'
        raise SystemExit(f'CX2B_{label}_{error.code}_{code}_N{sample_number}') from None
    except (URLError, TimeoutError, ValueError):
        raise SystemExit('CX2B_HTTP_UNAVAILABLE') from None

def login():
    token = request('http://127.0.0.1:8000/api/v1/auth/login', body=body,
                    headers={'Content-Type': 'application/json'}, label='LOGIN')
    if not isinstance(token, dict) or not isinstance(token.get('access'), str):
        raise SystemExit('CX2B_HTTP_UNAVAILABLE')
    return token

sample_number = 0
if mode == 'core':
    sleep(1.10)
    token = login()
    expires = monotonic() + token['expires_in']
    print('CX2B_READY', flush=True)
    if sys.stdin.readline() != 'go\\n':
        raise SystemExit('CX2B_HTTP_UNAVAILABLE')
samples = []
for index in range(100):
    sample_number = index + 1
    # Private one-off Auth has the real limiter, five calls per one-second window.
    # Wait outside timers. Measure the same successful synthetic user throughout.
    if mode == 'auth' and index and index % 5 == 0:
        sleep(1.10)
    start = perf_counter()
    if mode == 'auth':
        login()
    else:
        if monotonic() >= expires - 5:
            raise SystemExit('CX2B_TOKEN_EXPIRED')
        request('http://core:8000/api/v1/me',
                headers={'Authorization': 'Bearer ' + token['access']}, label='CORE')
    if index in (0, 99):
        samples.append((perf_counter() - start) * 1000)
print(json.dumps(samples))
"""

_AI_WORKLOAD = """
import json
import os
from time import monotonic, perf_counter, sleep
from uuid import uuid4

import psycopg
from aisync.tasks import mock_ai
from aisync.worker import app

app.set_current()
samples = []
with psycopg.connect(os.environ['DATABASE_URL'], autocommit=True, connect_timeout=5,
                     options='-c statement_timeout=3000') as conn:
    for index in range(100):
        key = 'cx2b-' + uuid4().hex
        start = perf_counter()
        mock_ai.delay(key, 'timing', tenant_id='cx2b')
        deadline = monotonic() + 8
        while not conn.execute(
            'SELECT 1 FROM aisync.mock_effects WHERE tenant_id=%s AND idempotency_key=%s',
            ('cx2b', key)
        ).fetchone():
            if monotonic() >= deadline:
                raise SystemExit('CX2B_EFFECT_TIMEOUT')
            sleep(0.01)
        if index in (0, 99):
            samples.append((perf_counter() - start) * 1000)
print(json.dumps(samples))
"""


def wait_for_workload_container(name: str) -> None:
    def healthy() -> bool:
        status = run_workload_command(
            "Auth readiness",
            ["docker", "inspect", "--format", "{{.State.Health.Status}}", name],
            timeout=5,
        )
        return status.strip() == b"healthy"

    wait_for_health("Auth workload container", healthy, timeout=45)


def measure_core_after_token(name: str) -> tuple[float, float]:
    # The token must be issued before restarting Core, otherwise login's identity
    # lookup warms Core's database connection before the first /me measurement.
    args = ["docker", "exec", "-i", name, "python", "-c", _AUTH_WORKLOAD, "core"]
    with subprocess.Popen(
        args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE
    ) as process:
        assert process.stdout is not None
        try:
            with selectors.DefaultSelector() as ready:
                ready.register(process.stdout, selectors.EVENT_READ)
                if (
                    not ready.select(timeout=12)
                    or os.read(process.stdout.fileno(), 64) != b"CX2B_READY\n"
                ):
                    raise RuntimeError(
                        "Core workload could not acquire its synthetic token"
                    )
            run_workload_command(
                "Core restart",
                [
                    *COMPOSE,
                    "up",
                    "--no-deps",
                    "--no-build",
                    "--force-recreate",
                    "--wait",
                    "--wait-timeout",
                    "35",
                    "core",
                ],
                timeout=45,
            )
            output_bytes, stderr = process.communicate(input=b"go\n", timeout=45)
            if process.returncode:
                if stderr.strip() == b"CX2B_TOKEN_EXPIRED":
                    raise RuntimeError("Core workload token expired during the sample")
                raise RuntimeError("Core workload benchmark failed")
            return parse_workload_result(output_bytes)
        except subprocess.TimeoutExpired:
            raise RuntimeError("Core workload benchmark timed out") from None
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)


_AUTH_MIGRATE = """
import os
from pathlib import Path
from urllib.parse import quote

from alembic import command
from alembic.config import Config

password = Path('/run/secrets/auth_migrator').read_text().rstrip('\\n')
database = quote(os.environ['CX2B_POSTGRES_DB'], safe='')
os.environ['DATABASE_URL'] = (
    'postgresql://auth_migrator:' + quote(password, safe='') + '@postgres:5432/' + database
)
command.upgrade(Config('/app/alembic.ini'), 'head')
"""


def prepare_auth_timing_schema() -> None:
    # Existing Compose bootstrap owns role provisioning. The benchmark alone
    # uses its auth owner file and Auth's packaged migration on the internal net.
    image = (
        run_workload_command(
            "Auth migration image", [*COMPOSE, "images", "-q", "auth"], timeout=10
        )
        .decode()
        .strip()
    )
    if not re.fullmatch(r"(?:sha256:)?[0-9a-f]{12,64}", image):
        raise RuntimeError("Expected one locally built Auth image")
    database = run_workload_command(
        "Auth migration database",
        [*COMPOSE, "exec", "-T", "postgres", "sh", "-ec", 'printf %s "$POSTGRES_DB"'],
        timeout=10,
    ).decode()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}", database):
        raise RuntimeError("Expected a disposable PostgreSQL fixture database")
    network = run_workload_command(
        "Auth migration network",
        [
            "docker",
            "network",
            "inspect",
            "--format",
            '{{.Internal}} {{index .Labels "com.docker.compose.project"}}',
            "isolutions_default",
        ],
        timeout=10,
    )
    if network.strip() != b"true isolutions":
        raise RuntimeError("Auth migration requires the private Compose network")
    secret_file = ROOT / "secrets" / "auth_migrator"
    if not secret_file.is_file():
        raise RuntimeError("Auth migration owner file missing")
    run_workload_command(
        "Auth schema migration",
        [
            "docker",
            "run",
            "--rm",
            "-i",
            "--network",
            "isolutions_default",
            "--memory",
            "192m",
            "--cpus",
            "0.5",
            "--pids-limit",
            "64",
            "--read-only",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
            "-e",
            f"CX2B_POSTGRES_DB={database}",
            "-v",
            f"{secret_file}:/run/secrets/auth_migrator:ro",
            "--entrypoint",
            "python",
            image,
            "-",
        ],
        timeout=30,
        script=_AUTH_MIGRATE,
    )


def measure_workloads() -> None:
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise RuntimeError("Workload measurement requires a local or ci environment")
    prepare_auth_timing_schema()
    run_workload_command(
        "Synthetic identity seed",
        [
            *COMPOSE,
            "exec",
            "-T",
            "core",
            "python",
            "/opt/launch.py",
            "python",
            "manage.py",
            "seed_t04_synthetic",
        ],
        timeout=20,
    )
    samples: dict[str, list[tuple[float, float]]] = {
        "auth": [],
        "core": [],
        "ai-sync": [],
    }
    for _ in range(10):
        name = "isolutions-cx2b-" + uuid4().hex
        try:
            # Same image, dependencies, DB and private network. No ports are published.
            run_workload_command(
                "Auth startup",
                [
                    *COMPOSE,
                    "run",
                    "-d",
                    "--no-deps",
                    "--name",
                    name,
                    "-e",
                    "AUTH_LOGIN_WINDOW_SECONDS=1",
                    "auth",
                ],
                timeout=25,
            )
            wait_for_workload_container(name)
            args = ["docker", "exec", "-i", name, "python", "-"]
            raw = run_workload_command(
                "Auth", [*args, "auth"], timeout=75, script=_AUTH_WORKLOAD
            )
            samples["auth"].append(parse_workload_result(raw))
            samples["core"].append(measure_core_after_token(name))
        finally:
            subprocess.run(
                ["docker", "rm", "-f", "-v", name],
                capture_output=True,
                check=False,
                timeout=15,
            )
        run_workload_command(
            "Worker restart",
            [
                *COMPOSE,
                "up",
                "--no-deps",
                "--no-build",
                "--force-recreate",
                "--wait",
                "--wait-timeout",
                "35",
                "worker",
            ],
            timeout=45,
        )
        raw = run_workload_command(
            "AI mock enqueue-to-effect",
            [
                *COMPOSE,
                "exec",
                "-T",
                "ai-sync",
                "python",
                "/opt/launch.py",
                "python",
                "-",
            ],
            timeout=45,
            script=_AI_WORKLOAD,
        )
        samples["ai-sync"].append(parse_workload_result(raw))

    label = (
        "CI amd64 evidence"
        if os.environ.get("CI") == "true" and platform.machine() == "x86_64"
        else "development evidence only"
    )
    print(f"=== CX2b workload timing (milliseconds), {label} ===")
    print(
        "Auth uses its real limiter with a one-second window in a private, disposable container; pacing is excluded."
    )
    print(
        "Core uses /api/v1/me. AI uses mock-task enqueue through observation of the committed effect (10 ms polling)."
    )
    print("| service | request | n | min | p50 | p95 nearest rank | max |")
    for service, pairs in samples.items():
        for ordinal, index in (("first", 0), ("100th", 1)):
            minimum, p50, p95, maximum = latency_summary(
                [pair[index] for pair in pairs]
            )
            print(
                f"| {service} | {ordinal} | {len(pairs)} | {minimum:.3f} | {p50:.3f} | {p95:.3f} | {maximum:.3f} |"
            )


if __name__ == "__main__":
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise SystemExit("Compose verification requires a local or ci environment")
    check_stack()
    measure_memory("idle")
    check_routes()
    check_egress()
    check_roles()
    check_valkey()
    check_broker_and_idempotency()
    measure_memory("after light load")
    proxy_id = output(*COMPOSE, "ps", "-q", "proxy")
    print(
        "Proxy memory after light probe traffic:",
        output("docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", proxy_id),
    )
    print("Proxy peak bytes:", execute("proxy", "cat", "/sys/fs/cgroup/memory.peak"))
    measure_cold_starts()
    if os.environ.get("CI") == "true":
        measure_workloads()
    check_proxy_outage()
    print("Compose readiness, isolation, role grants and Valkey policies passed.")
