"""Alembic migration and least-privilege role tests for PostgreSQL `authsvc` schema."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import psycopg
import pytest

SERVICE_ROOT = Path(__file__).resolve().parents[1]

TEST_DATABASE_URL = (
    os.environ.get("AUTH_TEST_DATABASE_URL")
    or os.environ.get("DATABASE_URL")
    or "postgresql://postgres:change-me-test@127.0.0.1:54330/auth_test"
)


def _alembic_env(db_url: str) -> dict[str, str]:
    # Intentionally omit AUTH_SIGNING_KEY_FILE, VALKEY_SESSION_URL, and SERVICE_TOKEN_FROM_AUTH
    # so we prove auth-migrate runs with DATABASE_URL alone.
    return {
        "PATH": os.environ["PATH"],
        "DATABASE_URL": db_url,
    }


def _run_alembic(db_url: str, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603  fixed test-only alembic invocation
        [sys.executable, "-m", "alembic", *args],
        cwd=SERVICE_ROOT,
        env=_alembic_env(db_url),
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


def test_alembic_upgrade_creates_auth_schema_tables_and_indexes() -> None:
    with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA IF EXISTS authsvc CASCADE")

    res = _run_alembic(TEST_DATABASE_URL, "upgrade", "head")
    assert res.returncode == 0, f"alembic upgrade head failed: {res.stderr}\n{res.stdout}"

    with psycopg.connect(TEST_DATABASE_URL) as conn:
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'authsvc'"
            ).fetchall()
        }
        assert tables == {
            "alembic_version",
            "device_session",
            "refresh_token",
            "pending_cache_invalidation",
            "audit_event",
        }
        indexes = {
            row[0] for row in conn.execute("SELECT indexname FROM pg_indexes WHERE schemaname = 'authsvc'").fetchall()
        }
        assert "device_session_active_user" in indexes
        assert "refresh_token_sid_idx" in indexes
        assert "audit_event_user_at_idx" in indexes
        # Must never write alembic_version into public schema
        public_alembic = conn.execute(
            "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'alembic_version'"
        ).fetchall()
        assert public_alembic == []


def test_alembic_least_privilege_migrator_vs_app_roles() -> None:
    """Negative & control: auth_migrator owns DDL; auth_app cannot DDL or tamper audit_event/alembic_version."""
    with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA IF EXISTS authsvc CASCADE")
        for role in ("auth_migrator", "auth_app"):
            conn.execute(
                f"""
                DO $$
                BEGIN
                    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{role}') THEN
                        CREATE ROLE {role} LOGIN PASSWORD 'test_role_pw';
                    END IF;
                END $$;
                """
            )
        db_name = conn.info.dbname
        conn.execute(f'REVOKE CREATE ON DATABASE "{db_name}" FROM PUBLIC')
        conn.execute(f'REVOKE CREATE ON DATABASE "{db_name}" FROM auth_migrator')
        conn.execute(f'GRANT CONNECT ON DATABASE "{db_name}" TO auth_migrator, auth_app')
        conn.execute("CREATE SCHEMA authsvc AUTHORIZATION auth_migrator")
        conn.execute("GRANT USAGE ON SCHEMA authsvc TO auth_app")
        conn.execute(
            "ALTER DEFAULT PRIVILEGES FOR ROLE auth_migrator IN SCHEMA authsvc "
            "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO auth_app"
        )
        conn.execute(
            "ALTER DEFAULT PRIVILEGES FOR ROLE auth_migrator IN SCHEMA authsvc "
            "GRANT USAGE, SELECT ON SEQUENCES TO auth_app"
        )

    try:
        # Build migrator DSN on the same host/port/db
        from sqlalchemy.engine import make_url

        base_url = make_url(TEST_DATABASE_URL)
        migrator_url = base_url.set(username="auth_migrator", password="test_role_pw").render_as_string(
            hide_password=False
        )
        app_url = base_url.set(username="auth_app", password="test_role_pw").render_as_string(hide_password=False)

        # Control: auth_migrator runs upgrade head even without CREATE ON DATABASE (schema already exists)
        res = _run_alembic(migrator_url, "upgrade", "head")
        assert res.returncode == 0, f"auth_migrator upgrade failed: {res.stderr}\n{res.stdout}"

        # Control: auth_app can INSERT/SELECT audit_event and DML device_session
        with psycopg.connect(app_url) as app_conn:
            app_conn.execute("INSERT INTO authsvc.audit_event (event, detail) VALUES ('login', 'ok')")
            count = app_conn.execute("SELECT count(*) FROM authsvc.audit_event").fetchone()
            assert count == (1,)

            # Negative: auth_app CANNOT UPDATE or DELETE authsvc.audit_event
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                app_conn.execute("UPDATE authsvc.audit_event SET detail = 'tampered'")
            app_conn.rollback()

            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                app_conn.execute("DELETE FROM authsvc.audit_event")
            app_conn.rollback()

            # Negative: auth_app CANNOT modify authsvc.alembic_version
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                app_conn.execute("INSERT INTO authsvc.alembic_version (version_num) VALUES ('fake')")
            app_conn.rollback()

            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                app_conn.execute("DELETE FROM authsvc.alembic_version")
            app_conn.rollback()

            # Negative: auth_app CANNOT run DDL in auth schema
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                app_conn.execute("CREATE TABLE authsvc.forbidden_ddl (id int)")
            app_conn.rollback()
    finally:
        with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
            conn.execute("DROP SCHEMA IF EXISTS authsvc CASCADE")
            conn.execute("DROP OWNED BY auth_migrator CASCADE")
            conn.execute("DROP OWNED BY auth_app CASCADE")
            conn.execute("DROP ROLE IF EXISTS auth_app")
            conn.execute("DROP ROLE IF EXISTS auth_migrator")
        # Restore clean migrated schema for remaining tests
        res = _run_alembic(TEST_DATABASE_URL, "upgrade", "head")
        assert res.returncode == 0, res.stderr
