"""Django verifies tokens; it never issues them and never holds the auth signing key (ADR-37, D14)."""

from pathlib import Path

CORE = Path(__file__).resolve().parent.parent / "core"
FORBIDDEN = ["AUTH_SIGNING", "PRIVATE KEY", "Ed25519PrivateKey", "jwt.encode", "import jwt", "from jwt"]


def test_core_source_has_no_token_signing_capability():
    hits = [
        f"{path.name}: {needle}"
        for path in CORE.rglob("*.py")
        for needle in FORBIDDEN
        if needle in path.read_text(encoding="utf-8")
    ]
    assert hits == []


def test_runtime_dependencies_do_not_include_a_jwt_library_yet():
    # PyJWT arrives in T04 for verification only. When it does, update this test to assert the verify-only boundary.
    pyproject = (CORE.parent / "pyproject.toml").read_text(encoding="utf-8")
    main_deps = pyproject.split("[tool.poetry]")[0]
    assert "jwt" not in main_deps.lower()
