import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_production_settings_pass_django_deploy_check():
    env = {
        "PATH": os.environ["PATH"],
        "APP_ENV": "production",
        # Django W009 needs >= 50 chars and >= 5 distinct ones; low entropy on purpose so secret scanners stay quiet
        "DJANGO_SECRET_KEY": "fake-test-value-not-a-secret-" * 3,
        "DJANGO_ALLOWED_HOSTS": "api.example.test",
        "DATABASE_URL": "postgresql://u:realpassword@db.example.test:5432/d",
        "SERVICE_TOKEN_FROM_AUTH": "real-service-token-not-a-placeholder",
        "SERVICE_TOKEN_FROM_CORE": "real-core-token-not-a-placeholder",
    }
    result = subprocess.run(
        [sys.executable, "manage.py", "check", "--deploy", "--fail-level", "WARNING"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_service_refuses_to_start_with_placeholder_secret_in_production():
    env = {
        "PATH": os.environ["PATH"],
        "APP_ENV": "production",
        "DJANGO_SECRET_KEY": "change-me-local-only",
        "DJANGO_ALLOWED_HOSTS": "api.example.test",
        "DATABASE_URL": "postgresql://u:realpassword@db.example.test:5432/d",
        "SERVICE_TOKEN_FROM_AUTH": "real-service-token-not-a-placeholder",
        "SERVICE_TOKEN_FROM_CORE": "real-core-token-not-a-placeholder",
    }
    result = subprocess.run(
        [sys.executable, "manage.py", "check"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert result.returncode != 0 and "placeholder" in result.stderr


def test_service_refuses_to_start_without_service_token_from_core_in_production():
    env = {
        "PATH": os.environ["PATH"],
        "APP_ENV": "production",
        "DJANGO_SECRET_KEY": "fake-test-value-not-a-secret-" * 3,
        "DJANGO_ALLOWED_HOSTS": "api.example.test",
        "DATABASE_URL": "postgresql://u:realpassword@db.example.test:5432/d",
        "SERVICE_TOKEN_FROM_AUTH": "real-service-token-not-a-placeholder",
    }
    result = subprocess.run(
        [sys.executable, "manage.py", "check"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert result.returncode != 0 and "SERVICE_TOKEN_FROM_CORE" in result.stderr


def test_loading_the_wsgi_app_creates_no_database_pool_or_http_client_before_fork():
    # gunicorn preload_app imports core.wsgi in the master. Pools/sockets created there would be shared across forks.
    probe = (
        "import core.wsgi\n"
        "from django.db import connections\n"
        "from django.db.backends.postgresql.base import DatabaseWrapper as W\n"
        "from core.identity import runtime\n"
        "assert W._connection_pools == {}, W._connection_pools\n"
        "assert connections['default'].connection is None\n"
        "assert runtime._client is None, runtime._client\n"
        "print('no-pool-no-client')\n"
    )
    env = {
        "PATH": os.environ["PATH"],
        "APP_ENV": "ci",
        "DJANGO_SECRET_KEY": "change-me-test-only",
        "DJANGO_ALLOWED_HOSTS": "localhost",
        # port 1 is unreachable, so any connection attempt during app load would fail the probe
        "DATABASE_URL": "postgresql://u:change-me@127.0.0.1:1/unreachable",
        "SERVICE_TOKEN_FROM_AUTH": "change-me-test-only",
    }
    result = subprocess.run(  # noqa: S603  fixed probe source, fixed env
        [sys.executable, "-c", probe], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60, check=False
    )
    assert result.returncode == 0 and "no-pool-no-client" in result.stdout, result.stderr
