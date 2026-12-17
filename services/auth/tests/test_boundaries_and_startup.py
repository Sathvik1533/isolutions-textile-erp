"""Architecture boundaries (ADR-37) and real process start-up behaviour."""

import os
import subprocess
import sys
from pathlib import Path

from tests.conftest import write_ed25519_pem

ROOT = Path(__file__).resolve().parent.parent
PKG = ROOT / "authsvc"


def test_auth_never_imports_another_service():
    hits = [
        p.name
        for p in PKG.rglob("*.py")
        for needle in ("import core", "from core", "import coresvc", "from coresvc")
        if needle in p.read_text(encoding="utf-8")
    ]
    assert hits == []


def test_no_ai_or_celery_dependency_in_auth_runtime():
    runtime = (ROOT / "pyproject.toml").read_text(encoding="utf-8").split("[tool.poetry]")[0].lower()
    for forbidden in ("celery", "openai", "anthropic", "langfuse", "django"):
        assert forbidden not in runtime


def _start(env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "authsvc"],
        cwd=ROOT,
        env={"PATH": os.environ["PATH"], **env},
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


def test_process_refuses_to_start_without_signing_key(tmp_path):
    result = _start(
        {
            "APP_ENV": "ci",
            "DATABASE_URL": "postgresql://u:change-me@127.0.0.1:1/x",
            "AUTH_SIGNING_KEY_FILE": str(tmp_path / "absent.pem"),
            "AUTH_SIGNING_KID": "k1",
            "SERVICE_TOKEN_FROM_AUTH": "change-me-test-only",
        }
    )
    assert result.returncode == 1
    assert "refusing to start" in result.stderr and "AUTH_SIGNING_KEY_FILE" in result.stderr
    assert "Traceback" not in result.stderr  # one clean JSON line, not a stack dump


def test_process_refuses_widened_token_lifetime(tmp_path):
    key = write_ed25519_pem(tmp_path / "k.pem")
    result = _start(
        {
            "APP_ENV": "ci",
            "DATABASE_URL": "postgresql://u:change-me@127.0.0.1:1/x",
            "AUTH_SIGNING_KEY_FILE": str(key),
            "AUTH_SIGNING_KID": "k1",
            "SERVICE_TOKEN_FROM_AUTH": "change-me-test-only",
            "AUTH_ACCESS_LIFETIME_SECONDS": "86400",
        }
    )
    assert result.returncode == 1 and "AUTH_ACCESS_LIFETIME_SECONDS" in result.stderr
    assert key.read_text().splitlines()[1] not in result.stderr
