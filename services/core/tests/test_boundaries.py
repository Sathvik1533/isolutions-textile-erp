"""Django verifies tokens; it never issues them and never holds the auth signing key (ADR-37, D14)."""

from pathlib import Path

CORE = Path(__file__).resolve().parent.parent / "core"
FORBIDDEN_SIGNING = [
    "AUTH_SIGNING",
    "PRIVATE KEY",
    "Ed25519PrivateKey",
    "jwt.encode",
    "private_key",
]
FORBIDDEN_CROSS_SERVICE = ["authsvc", "fastapi", "ai_sync", "ai-sync"]


def test_core_source_has_no_token_signing_capability():
    hits = [
        f"{path.name}: {needle}"
        for path in CORE.rglob("*.py")
        for needle in FORBIDDEN_SIGNING
        if needle in path.read_text(encoding="utf-8")
    ]
    assert hits == []


def test_core_source_has_no_cross_service_imports():
    hits = [
        f"{path.name}: {needle}"
        for path in CORE.rglob("*.py")
        for needle in FORBIDDEN_CROSS_SERVICE
        if needle in path.read_text(encoding="utf-8").lower()
    ]
    assert hits == []


def test_runtime_dependencies_include_verify_only_jwt_and_no_fastapi():
    pyproject = (CORE.parent / "pyproject.toml").read_text(encoding="utf-8")
    main_deps = pyproject.split("[tool.poetry]")[0].lower()
    assert "pyjwt[crypto]==2.15.1" in main_deps
    assert "cryptography==51.0.1" in main_deps
    assert "httpx==0.29.0" in main_deps
    assert "fastapi" not in main_deps
    assert "simplejwt" not in main_deps
