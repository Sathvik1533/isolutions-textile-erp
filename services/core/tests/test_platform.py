"""Framework-level checks: system checks, zero missing migrations, PostgreSQL 17 with pool, versions."""

from __future__ import annotations

import django
import jwt
from django.core.management import call_command
from django.db import connection


def test_system_checks_pass():
    call_command("check")


def test_no_missing_migrations(db):
    call_command("makemigrations", "--check", "--dry-run")


def test_runs_on_postgresql_17_with_pool(db):
    assert connection.vendor == "postgresql"
    assert connection.pg_version >= 170000
    assert getattr(connection, "pool", None) is not None


def test_reports_versions():
    assert django.VERSION >= (5, 2)
    assert jwt.__version__ == "2.15.1"
