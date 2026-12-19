"""Compatibility checks for the disposable transaction pooler."""

from contextlib import ExitStack

from psycopg.errors import OperationalError, QueryCanceled


def compare(connect, admin, routes):
    role, database = routes[0]
    with (
        connect(role, database, port=6432) as first,
        connect(role, database, port=6432) as second,
    ):
        first.execute("SELECT %s::integer", (1,), prepare=True)
        second.execute("SELECT %s::integer", (2,), prepare=True)
        if first.execute("SELECT %s::integer", (3,), prepare=True).fetchone() != (3,):
            raise RuntimeError("Protocol-level prepared statement failed")
        with first.transaction():
            first.execute("SET LOCAL statement_timeout = '50ms'")
            try:
                first.execute("SELECT pg_sleep(0.2)")
            except QueryCanceled:
                pass
            else:
                raise RuntimeError("SET LOCAL statement timeout did not cancel")
        with second.transaction():
            if second.execute("SHOW statement_timeout").fetchone() == ("50ms",):
                raise RuntimeError("SET LOCAL survived its transaction")
        first.execute("SELECT pg_advisory_lock(407)")
        if second.execute("SELECT pg_advisory_unlock(407)").fetchone() != (True,):
            raise RuntimeError("Session advisory-lock leak control did not reproduce")
        first.execute("PREPARE cx5_statement AS SELECT 1")
        if second.execute("EXECUTE cx5_statement").fetchone() != (1,):
            raise RuntimeError("SQL PREPARE isolation control did not reproduce")
        second.execute("DEALLOCATE cx5_statement")
        with first.transaction():
            first.execute("SELECT 1")
            try:
                second.execute("SELECT 1")
            except OperationalError as exc:
                if "query_wait_timeout" not in str(exc):
                    raise
            else:
                raise RuntimeError("Long transaction did not occupy its single backend")
    with connect("postgres", database) as unpooled:
        with unpooled.transaction(force_rollback=True):
            unpooled.execute("CREATE TABLE migration_control (id integer)")
            unpooled.execute("INSERT INTO migration_control VALUES (1)")
        if unpooled.execute("SELECT to_regclass('migration_control')").fetchone() != (
            None,
        ):
            raise RuntimeError("Direct migration rollback control failed")
    with ExitStack() as clients:
        sessions = [
            clients.enter_context(connect(user, db, port=6432))
            for user, db in routes
            for _ in range(3)
        ]
        for session in sessions:
            session.execute("SELECT sum(metres) FROM textile_piece")
        server_sessions = admin.execute(
            "SELECT count(*) FROM pg_stat_activity WHERE backend_type='client backend'"
        ).fetchone()[0]
    return {
        "logical_clients": len(sessions),
        "postgres_client_sessions_including_observer": server_sessions,
        "protocol_named_prepare": "works with tracking enabled",
        "sql_prepare": "visible to another client on reused backend",
        "set_local_and_statement_timeout": "transaction-scoped and cancels",
        "session_advisory_lock": "visible to another client on reused backend",
        "long_transaction": "occupies backend; second client hits bounded query wait",
        "direct_migration": "transactional DDL rolled back over unpooled connection",
    }
