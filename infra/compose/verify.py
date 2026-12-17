"""CI acceptance checks for the live local-foundation stack. Never print inspect payloads."""

import json
import os
import subprocess
import time
from datetime import datetime
from pathlib import Path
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
        "ai-sync": {"broker_password"},
        "worker": {"broker_password"},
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
            assert info["RestartCount"] == 0 and not info["State"]["OOMKilled"]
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
        if service in {"bootstrap", "migrate"}:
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
            "/internal/v1/service-check",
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
        "-c",
        """
import asyncio, os
from pathlib import Path
from uuid import uuid4
import httpx
from authsvc.config import read_config
from authsvc.core_client import check_core_service

os.environ["SERVICE_TOKEN_FROM_AUTH"] = Path("/run/secrets/service_token_from_auth").read_text().strip()
cfg = read_config(os.environ)

async def main():
    rid = uuid4().hex
    status, body, echoed = await check_core_service(cfg, rid)
    assert status == 200 and body == {"status": "ok"} and echoed == rid, (status, body, echoed)
    async with httpx.AsyncClient(timeout=3.0) as client:
        for bad_headers in ({"X-Request-ID": rid}, {"X-Request-ID": rid, "X-Service-Token": "wrong-token"}):
            r = await client.get(f"{cfg.core_base_url}/internal/v1/service-check", headers=bad_headers)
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
    for schema in ("core", "auth", "aisync"):
        other = "core" if schema == "auth" else "auth"
        sql = f"""
            BEGIN;
            SET LOCAL ROLE {other}_migrator;
            CREATE TABLE {other}.slice5_private_probe (id integer);
            SET LOCAL ROLE {schema}_migrator;
            CREATE TABLE {schema}.slice5_probe (id integer);
            SET LOCAL ROLE {schema}_app;
            INSERT INTO {schema}.slice5_probe VALUES (1);
            SELECT count(*) = 1
                AND NOT has_schema_privilege(current_user, '{schema}', 'CREATE')
                AND NOT has_schema_privilege(current_user, '{other}', 'USAGE')
                AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
                AND NOT pg_has_role(current_user, '{schema}_migrator', 'MEMBER')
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


if __name__ == "__main__":
    check_stack()
    check_routes()
    check_egress()
    check_roles()
    check_valkey()
    proxy_id = output(*COMPOSE, "ps", "-q", "proxy")
    print(
        "Proxy memory after light probe traffic:",
        output("docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", proxy_id),
    )
    print("Proxy peak bytes:", execute("proxy", "cat", "/sys/fs/cgroup/memory.peak"))
    check_proxy_outage()
    print("Compose readiness, isolation, role grants and Valkey policies passed.")
