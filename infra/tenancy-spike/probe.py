"""Run inside the private fixture network with mounted, synthetic file secrets."""

import argparse
import json
import os
from contextlib import ExitStack
from pathlib import Path
from time import monotonic, sleep
from uuid import UUID

import psycopg
from pooler import compare
from psycopg import sql
from psycopg.errors import OperationalError
from routing import BudgetExhausted, Route, TenantPools, resolve_route


def connect(user, database, *, port=5432):
    return psycopg.connect(
        host="127.0.0.1",
        port=port,
        user=user,
        dbname=database,
        password=Path("/run/cx5", user).read_text(),
        connect_timeout=3,
        autocommit=True,
        options="-c statement_timeout=5000" if port == 5432 else None,
    )


def names(route):
    suffix = route.tenant.hex
    return "r_" + suffix, "d_" + suffix


def create_login(admin, role):
    admin.execute(
        sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
            sql.Identifier(role),
            sql.Literal(Path("/run/cx5", role).read_text()),
        )
    )


def provision(admin, routes):
    for route in routes:
        role, database = names(route)
        create_login(admin, role)
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database)))
        admin.execute(
            sql.SQL("REVOKE ALL ON DATABASE {} FROM PUBLIC").format(
                sql.Identifier(database)
            )
        )
        admin.execute(
            sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(
                sql.Identifier(database),
                sql.Identifier(role),
            )
        )
        with connect("postgres", database) as owner:
            owner.execute(
                "CREATE TABLE textile_piece (piece_id bigint PRIMARY KEY, metres numeric(9,2) NOT NULL)"
            )
            owner.execute(
                "INSERT INTO textile_piece SELECT n, (75 + n % 60)::numeric FROM generate_series(1,1000) n"
            )
            owner.execute(
                sql.SQL("GRANT SELECT ON textile_piece TO {}").format(
                    sql.Identifier(role)
                )
            )
    admin.execute("REVOKE ALL ON DATABASE postgres FROM PUBLIC")
    for role in ("observer_control", "fleet_migrator"):
        create_login(admin, role)
        admin.execute(
            sql.SQL("GRANT CONNECT ON DATABASE postgres TO {}").format(
                sql.Identifier(role)
            )
        )
    admin.execute("REVOKE CONNECT ON DATABASE template1 FROM PUBLIC")
    admin.execute("CREATE SCHEMA control")
    admin.execute("CREATE SCHEMA migration_fixture AUTHORIZATION fleet_migrator")
    admin.execute("CREATE TABLE control.tenant_registry (tenant uuid PRIMARY KEY)")
    admin.execute("GRANT USAGE ON SCHEMA control TO observer_control")
    admin.execute("GRANT SELECT ON control.tenant_registry TO observer_control")
    for route in routes:
        admin.execute(
            "INSERT INTO control.tenant_registry VALUES (%s)", (route.tenant,)
        )


def snapshot(admin):
    memory = admin.execute(
        "SELECT pg_read_file('/sys/fs/cgroup/memory.stat', 0, 16384, true)"
    ).fetchone()[0]
    fields = dict(line.split() for line in memory.splitlines()) if memory else {}
    return {
        "client_connections": admin.execute(
            "SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend'"
        ).fetchone()[0],
        "postgres_anon_bytes": int(fields["anon"]) if "anon" in fields else None,
        "postgres_shmem_bytes": int(fields["shmem"]) if "shmem" in fields else None,
        "catalog_bytes": admin.execute(
            "SELECT pg_total_relation_size('pg_database')"
        ).fetchone()[0],
    }


def tenant_connect(route: Route) -> psycopg.Connection:
    return connect(*names(route))


def boundary(admin, routes):
    role, _ = names(routes[0])
    _, database = names(routes[1])
    admin.execute(
        sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(
            sql.Identifier(database), sql.Identifier(role)
        )
    )
    try:
        with connect(role, database) as control:
            control.execute("SELECT 1")
            try:
                control.execute("SELECT count(*) FROM textile_piece")
            except psycopg.errors.InsufficientPrivilege as exc:
                read_denial = exc.sqlstate
            else:
                raise RuntimeError(
                    "Cross-tenant read unexpectedly succeeded with connect-only access"
                )
    finally:
        admin.execute(
            sql.SQL("REVOKE CONNECT ON DATABASE {} FROM {}").format(
                sql.Identifier(database), sql.Identifier(role)
            )
        )
    try:
        connect(role, names(routes[1])[1]).close()
    except OperationalError as exc:
        if exc.sqlstate == "42501" or "permission denied for database" in str(exc):
            return "42501", read_denial
        raise
    raise RuntimeError("Cross-tenant connection unexpectedly succeeded")


def reset_control(pool, route):
    with pool.lease(route) as conn:
        conn.execute("SET search_path TO pg_catalog")
        conn.execute("SELECT pg_advisory_lock(42)")
        conn.execute("BEGIN")
        before = conn.execute(
            "SELECT current_setting('search_path'), count(*) FROM pg_locks "
            "WHERE pid=pg_backend_pid() AND locktype='advisory'"
        ).fetchone()
        if before != ("pg_catalog", 1):
            raise RuntimeError("Reset failing control did not reproduce dirty session")
        pid = conn.info.backend_pid
    with pool.lease(route) as conn:
        if conn.info.backend_pid != pid:
            raise RuntimeError("Reset control did not reuse the same connection")
        after = conn.execute(
            "SELECT current_setting('search_path'), count(*) FROM pg_locks "
            "WHERE pid=pg_backend_pid() AND locktype='advisory'"
        ).fetchone()
        if after[0] == "pg_catalog" or after[1] != 0:
            raise RuntimeError("Pool reset leaked session state")
    return True


def run(tenant_count, *, use_pooler=False):
    routes = [Route(UUID(int=i), "active") for i in range(1, tenant_count + 1)]
    registry = {route.tenant: route for route in routes}
    routes = [resolve_route({"tid": str(route.tenant)}, registry) for route in routes]
    with connect("postgres", "postgres") as admin:
        admin.execute("SET statement_timeout = '20s'")
        initial = snapshot(admin)
        with connect("postgres", "postgres") as light_baseline:
            light_baseline.execute("SELECT count(*) FROM pg_catalog.pg_database")
            initial_light = snapshot(admin)
        provision(admin, routes)
        empty_pools = snapshot(admin)
        example_disk_bytes = admin.execute(
            "SELECT pg_database_size(%s)", (names(routes[0])[1],)
        ).fetchone()[0]
        with tenant_connect(routes[0]) as positive:
            row = positive.execute("SELECT count(*) FROM textile_piece").fetchone()
            if row != (1000,):
                raise RuntimeError("Same-tenant read control failed")
        denial, read_denial = boundary(admin, routes)
        tenant_role, _ = names(routes[0])
        admin.execute(
            sql.SQL("GRANT CONNECT ON DATABASE postgres TO {}").format(
                sql.Identifier(tenant_role)
            )
        )
        try:
            with connect(tenant_role, "postgres") as guarded:
                try:
                    guarded.execute(
                        "CREATE TABLE control.unauthorized_write (id integer)"
                    )
                except psycopg.errors.InsufficientPrivilege as exc:
                    control_write_denial = exc.sqlstate
                else:
                    raise RuntimeError(
                        "Tenant role unexpectedly created a control-plane object"
                    )
        finally:
            admin.execute(
                sql.SQL("REVOKE CONNECT ON DATABASE postgres FROM {}").format(
                    sql.Identifier(tenant_role)
                )
            )
        limit = int(admin.execute("SHOW max_connections").fetchone()[0])
        reserved = 15
        app_reserve = 3
        budget = min(32, limit - reserved - app_reserve)
        naive_denial: str | None = None
        with ExitStack() as naive:
            opened = 0
            try:
                for route in routes:
                    for _ in range(3):
                        naive.enter_context(tenant_connect(route))
                        opened += 1
            except OperationalError as exc:
                denied = ("remaining connection slots are reserved", "too many clients")
                if exc.sqlstate != "53300" and not any(
                    message in str(exc) for message in denied
                ):
                    raise
                naive_denial = "53300"
            naive_counts = snapshot(admin)

        pool = TenantPools(tenant_connect, budget, 3, 0.5)
        try:
            reset = reset_control(pool, routes[0])
            with ExitStack() as busy:
                for _ in range(3):
                    busy.enter_context(pool.lease(routes[0]))
                started = monotonic()
                with pool.lease(routes[1]) as light:
                    if light.execute(
                        "SELECT count(*) FROM textile_piece"
                    ).fetchone() != (1000,):
                        raise RuntimeError("Light tenant control failed")
                light_ms = (monotonic() - started) * 1000
                for index in range(budget - 3):
                    lease = busy.enter_context(
                        pool.lease(routes[1 + index % (len(routes) - 1)])
                    )
                    lease.execute("SELECT sum(metres) FROM textile_piece")
                active = snapshot(admin)
                started = monotonic()
                try:
                    with pool.lease(routes[-1]):
                        raise RuntimeError("Shared tenant budget was exceeded")
                except BudgetExhausted as exc:
                    exhausted = {
                        "ms": (monotonic() - started) * 1000,
                        "retry_after": exc.retry_after_seconds,
                    }
                with (
                    connect("observer_control", "postgres") as control,
                    connect("fleet_migrator", "postgres") as migration,
                ):
                    if control.execute(
                        "SELECT count(*) FROM control.tenant_registry"
                    ).fetchone() != (len(routes),):
                        raise RuntimeError("Reserved control-plane lookup failed")
                    with migration.transaction(force_rollback=True):
                        migration.execute(
                            "CREATE TABLE migration_fixture.reserved_slot (id integer)"
                        )
                    admin.execute("SELECT 1")
                    reserved_active = snapshot(admin)
            idle = snapshot(admin)
            sleep(0.55)
            pool.evict_idle()
            deadline = monotonic() + 5
            while True:
                evicted = snapshot(admin)
                if evicted["client_connections"] == 1:
                    break
                if monotonic() >= deadline:
                    raise RuntimeError(
                        "PostgreSQL did not drain evicted idle connections"
                    )
                sleep(0.05)
        finally:
            pool.close_idle()
        pooler_result = (
            compare(connect, admin, [names(route) for route in routes])
            if use_pooler
            else None
        )
    return {
        "pooler": pooler_result,
        "evidence": "development evidence only",
        "tenant_count": tenant_count,
        "max_connections": limit,
        "tenant_budget": budget,
        "baseline": initial,
        "sample_tenant_database_bytes_including_fixture_data": example_disk_bytes,
        "baseline_light": initial_light,
        "tenant_databases_idle": empty_pools,
        "reserved_active": reserved_active,
        "light_query_ms_while_heavy_holds_cap": light_ms,
        "cross_database_sqlstate": denial,
        "control_plane_create_sqlstate_if_connect_granted": control_write_denial,
        "cross_database_read_sqlstate_if_connect_granted": read_denial,
        "naive_opened": opened,
        "naive_sqlstate": naive_denial,
        "naive": naive_counts,
        "bounded_active": active,
        "bounded_idle": idle,
        "evicted": evicted,
        "exhaustion": exhausted,
        "reset_reused_session": reset,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tenants", type=int, choices=(15, 30), default=15)
    parser.add_argument("--pooler", action="store_true")
    args = parser.parse_args()
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise SystemExit("CX5 requires a synthetic fixture environment")
    try:
        print(json.dumps(run(args.tenants, use_pooler=args.pooler), sort_keys=True))
    except psycopg.Error as error:
        raise SystemExit(
            f"Fixture SQL failed ({error.sqlstate or 'connection error'})"
        ) from None
