"""Framework-level checks kept from the earlier spike: system checks, migrations, PostgreSQL 17, pool."""
import django
import jwt
from django.core.management import call_command
from django.db import connection


def test_system_checks_pass():
    call_command("check")


def test_no_missing_migrations(db):
    call_command("makemigrations", "--check", "--dry-run")


def test_runs_on_postgresql_17_with_pool(db):
    assert connection.vendor == "postgresql" and connection.pg_version >= 170000
    assert getattr(connection, "pool", None) is not None


def test_middleware_stack_serves_admin_login(client, db):
    r = client.get("/admin/login/")
    assert r.status_code == 200 and "csrftoken" in r.cookies


def test_reports_versions():
    print("DJANGO", django.get_version(), "PYJWT", jwt.__version__)
    assert django.VERSION >= (5, 2)
