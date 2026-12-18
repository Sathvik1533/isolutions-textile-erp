"""Real PostgreSQL migration acceptance. Each test owns a disposable database."""

import os
import subprocess
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import psycopg
import pytest
from psycopg import sql
from sqlalchemy.engine import make_url

from aisync.db import ensure_schema, migration_config, require_schema_head

# Historical schema contract, independent of the migration implementation.
LEGACY = """
CREATE TABLE aisync.idempotency_claims (
 tenant_id TEXT NOT NULL, task_name TEXT NOT NULL, idempotency_key TEXT NOT NULL,
 payload_hash TEXT NOT NULL, claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY (tenant_id, task_name, idempotency_key));
CREATE TABLE aisync.mock_effects (
 id BIGSERIAL PRIMARY KEY, tenant_id TEXT NOT NULL, idempotency_key TEXT NOT NULL,
 effect_count INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
GRANT SELECT, INSERT ON aisync.idempotency_claims TO aisync_app;
REVOKE UPDATE, DELETE, TRUNCATE ON aisync.idempotency_claims FROM aisync_app;
"""


@pytest.fixture
def database():
    base = os.environ.get("DATABASE_URL", "")
    if not base:
        pytest.fail("DATABASE_URL is required for migration acceptance")
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        pytest.fail("Disposable database tests require APP_ENV=local or ci")
    name = "cx1_test_" + uuid.uuid4().hex
    with psycopg.connect(base, autocommit=True) as admin:
        assert admin.info.server_version // 10000 == 17
        admin.execute(
            "DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aisync_app') "
            "THEN CREATE ROLE aisync_app NOLOGIN; END IF; END $$"
        )
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    target_url = make_url(base).set(database=name).render_as_string(hide_password=False)
    try:
        with psycopg.connect(target_url) as conn:
            conn.execute("CREATE SCHEMA aisync")
            conn.execute("GRANT USAGE ON SCHEMA aisync TO aisync_app")
            conn.execute(
                "ALTER DEFAULT PRIVILEGES IN SCHEMA aisync GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO aisync_app"
            )
        yield target_url
    finally:
        with psycopg.connect(base, autocommit=True) as admin:
            admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))


def snapshot(url: str) -> tuple[list[tuple[Any, ...]], list[tuple[Any, ...]], list[tuple[Any, ...]]]:
    with psycopg.connect(url) as conn:
        columns = conn.execute(
            "SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns "
            "WHERE table_schema='aisync' AND table_name <> 'alembic_version' ORDER BY table_name,ordinal_position"
        ).fetchall()
        constraints = conn.execute(
            "SELECT c.relname,pg_get_constraintdef(k.oid) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid "
            "JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='aisync' "
            "AND c.relname<>'alembic_version' ORDER BY 1,2"
        ).fetchall()
        grants = conn.execute(
            "SELECT table_name,privilege_type FROM information_schema.role_table_grants "
            "WHERE table_schema='aisync' AND grantee='aisync_app' AND table_name<>'alembic_version' ORDER BY 1,2"
        ).fetchall()
    return columns, constraints, grants


def command(url: str, action: str, revision: str) -> None:
    from alembic import command as alembic_command

    cfg = migration_config()
    cfg.attributes["database_url"] = url
    getattr(alembic_command, action)(cfg, revision)


def test_baseline_matches_legacy_and_round_trips(database):
    with psycopg.connect(database) as conn:
        conn.execute(LEGACY)
    before = snapshot(database)
    # Adopt populated legacy tables without erasing their data.
    with psycopg.connect(database) as conn:
        conn.execute("INSERT INTO aisync.mock_effects (tenant_id,idempotency_key) VALUES ('fixture','retained')")
    ensure_schema(database)
    assert snapshot(database) == before  # empty information_schema / grants diff
    with psycopg.connect(database) as conn:
        assert conn.execute("SELECT count(*) FROM aisync.mock_effects").fetchone() == (1,)
    command(database, "downgrade", "base")
    command(database, "upgrade", "head")
    assert snapshot(database) == before
    require_schema_head(database)


def test_unmigrated_database_refuses_api_and_worker_then_accepts_head(database):
    env = {
        **os.environ,
        "DATABASE_URL": database,
        "APP_ENV": "ci",
        "VALKEY_BROKER_URL": "redis://:change-me-ci@127.0.0.1:1/0",
    }
    for role in ("api", "worker"):
        result = subprocess.run(  # noqa: S603  role is fixed by this test
            [sys.executable, "-m", "aisync", role], env=env, capture_output=True, text=True, timeout=10, check=False
        )
        assert result.returncode == 1 and "database migration check failed" in result.stderr
    ensure_schema(database)
    require_schema_head(database)
    # Control: direct Celery module loads successfully only after migrations.
    result = subprocess.run(
        [sys.executable, "-c", "import aisync.worker"], env=env, capture_output=True, text=True, timeout=10, check=False
    )
    assert result.returncode == 0


def test_repeat_and_twenty_concurrent_migrations(database):
    # Separate processes avoid Alembic's intentionally process-global environment context.
    def migrate(_):
        return subprocess.run(
            [sys.executable, "-m", "aisync.db"],
            env={**os.environ, "DATABASE_URL": database},
            capture_output=True,
            timeout=40,
            check=False,
        ).returncode

    with ThreadPoolExecutor(max_workers=20) as pool:
        assert list(pool.map(migrate, range(20))) == [0] * 20
    ensure_schema(database)
    require_schema_head(database)


def test_runtime_cannot_migrate_or_change_version(database):
    ensure_schema(database)
    with psycopg.connect(database) as conn:
        for statement in (
            "UPDATE aisync.alembic_version SET version_num='bad'",
            "DELETE FROM aisync.alembic_version",
            "TRUNCATE aisync.alembic_version",
        ):
            with conn.transaction(force_rollback=True):
                conn.execute("SET LOCAL ROLE aisync_app")
                with pytest.raises(psycopg.errors.InsufficientPrivilege):
                    conn.execute(statement)
            with conn.transaction(force_rollback=True):
                conn.execute("GRANT UPDATE, DELETE, TRUNCATE ON aisync.alembic_version TO aisync_app")
                conn.execute("SET LOCAL ROLE aisync_app")
                conn.execute(statement)


@pytest.mark.parametrize(
    "fault,match",
    [
        ("SELECT 1/0", "division by zero"),
        ("SELECT pg_terminate_backend(pg_backend_pid())", "terminating connection"),
    ],
)
def test_mid_migration_failure_rolls_back_all_tables(database, tmp_path, fault, match):
    # Inject an actual PostgreSQL exception after baseline DDL and before revision commit.
    import shutil

    from alembic import command as alembic_command

    location = Path(str(migration_config().get_main_option("script_location")))
    shutil.copytree(location, tmp_path / "migrations")
    migration = tmp_path / "migrations/versions/0001_baseline.py"
    content = migration.read_text()
    migration.write_text(
        content.replace("        op.execute(statement)", f"        op.execute(statement)\n    op.execute({fault!r})")
    )
    cfg = migration_config()
    cfg.set_main_option("script_location", str(tmp_path / "migrations"))
    cfg.attributes["database_url"] = database
    with pytest.raises(Exception, match=match):
        alembic_command.upgrade(cfg, "head")
    assert snapshot(database)[0] == []
    ensure_schema(database)  # removed fault: migration succeeds
    require_schema_head(database)


def test_runtime_owner_check_refuses_migration_but_allows_revision_read(database):
    ensure_schema(database)
    runtime_url = make_url(database).update_query_dict({"options": "-c role=aisync_app"})
    runtime = runtime_url.render_as_string(hide_password=False)
    require_schema_head(runtime)
    with pytest.raises(RuntimeError, match="schema owner"):
        ensure_schema(runtime)
    ensure_schema(database)  # owner control
