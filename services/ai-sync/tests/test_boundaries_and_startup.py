"""Service boundaries (ADR-37) and real process start-up behaviour."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PKG = ROOT / "aisync"
RUNTIME = (ROOT / "pyproject.toml").read_text(encoding="utf-8").split("[tool.poetry]")[0].lower()


def test_no_signing_key_session_access_or_other_service_code():
    forbidden = ["AUTH_SIGNING", "PRIVATE KEY", "jwt", "VALKEY_SESSION", "import django", "authsvc", "coresvc"]
    hits = [f"{p.name}: {n}" for p in PKG.rglob("*.py") for n in forbidden if n in p.read_text(encoding="utf-8")]
    assert hits == []


@pytest.mark.parametrize(
    "dependency",
    [
        "langchain",
        "langgraph",
        "openai",
        "anthropic",
        "litellm",
        "langfuse",
        "google-genai",
        "django",
        "pyjwt",
        "sqlalchemy",
    ],
)
def test_no_ai_provider_framework_or_unrelated_dependency_yet(dependency):
    assert dependency not in RUNTIME


def _start(*args: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603  fixed argv and env
        [sys.executable, "-m", "aisync", *args],
        cwd=ROOT,
        env={"PATH": os.environ["PATH"], **env},
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


@pytest.mark.parametrize("role", ["api", "worker"])
def test_both_roles_refuse_to_start_without_a_broker_url(role):
    result = _start(role, env={"APP_ENV": "ci"})
    assert result.returncode == 1 and "VALKEY_BROKER_URL" in result.stderr and "Traceback" not in result.stderr


@pytest.mark.parametrize("role", ["api", "worker"])
def test_both_roles_refuse_live_ai_mode(role):
    env = {
        "APP_ENV": "ci",
        "VALKEY_BROKER_URL": "redis://:change-me@127.0.0.1:1/0",
        "DATABASE_URL": "postgresql://aisync_app:change-me@127.0.0.1:1/erp_test",
        "AI_PROVIDER_MODE": "live",
    }
    result = _start(role, env=env)
    assert result.returncode == 1 and "AI_PROVIDER_MODE" in result.stderr


def test_placeholder_broker_password_refused_in_production():
    env = {
        "APP_ENV": "production",
        "VALKEY_BROKER_URL": "redis://:change-me-local-only@127.0.0.1:1/0",
        "DATABASE_URL": "postgresql://aisync_app:Real-Db-Pw-9@127.0.0.1:1/erp",
    }
    result = _start("api", env=env)
    assert result.returncode == 1 and "placeholder" in result.stderr and "change-me-local-only" not in result.stderr


@pytest.mark.parametrize("args", [[], ["nonsense"], ["api", "extra"]])
def test_usage_error_exits_2(args):
    assert _start(*args, env={"APP_ENV": "ci"}).returncode == 2
