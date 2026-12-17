"""Service boundaries: no cross-service imports; Django never signs tokens; auth has no AI dependency."""
from pathlib import Path

APP = Path(__file__).resolve().parent.parent


def sources(pkg):
    return {p: p.read_text() for p in (APP / pkg).rglob("*.py")}


def test_auth_service_imports_nothing_from_django_or_core():
    for path, text in sources("authsvc").items():
        assert "coresvc" not in text and "import django" not in text and "from django" not in text, path


def test_core_imports_nothing_from_auth_service_or_fastapi():
    for path, text in sources("coresvc").items():
        assert "authsvc" not in text and "fastapi" not in text, path


def test_django_cannot_issue_tokens():
    for path, text in sources("coresvc").items():
        assert "jwt.encode" not in text and "PrivateKey" not in text and "private_key" not in text, path


def test_auth_service_has_no_ai_dependency():
    # Code-level only. Runtime isolation (separate containers, CPU/RAM limits, load) is T01/T32 evidence.
    for path, text in sources("authsvc").items():
        lowered = text.lower()
        assert "ai-sync" not in lowered and "openai" not in lowered and "anthropic" not in lowered, path
