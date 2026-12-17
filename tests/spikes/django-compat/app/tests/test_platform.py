"""Framework-level checks on Django itself: system checks, migrations, middleware, PostgreSQL, pool."""
import django
import pytest
from django.core.management import call_command
from django.db import connection


def test_system_checks_pass():
    call_command("check")


def test_no_missing_migrations(db):
    call_command("makemigrations", "--check", "--dry-run")


def test_runs_on_postgresql_17_with_pool(db):
    assert connection.vendor == "postgresql"
    assert connection.pg_version >= 170000
    assert getattr(connection, "pool", None) is not None  # pool option active
    with connection.cursor() as cur:
        cur.execute("select 1")
        assert cur.fetchone() == (1,)


def test_middleware_stack_serves_admin_login(client, db):
    r = client.get("/admin/login/")
    assert r.status_code == 200
    assert "csrftoken" in r.cookies


def test_reports_django_version():
    print("DJANGO", django.get_version())
    assert django.VERSION >= (5, 2)
