# services/auth

Status: **T01 slice 3: skeleton.** Health, readiness, JSON logs with request ID, problem+json errors, fail-fast config with security-invariant bounds, Ed25519 key loading. **No login, refresh, introspection, JWKS publication or rate limiting yet** (T04; DECISIONS #41 governs the limiter).

FastAPI, the **only** JWT issuer and session owner (ADR-37). PostgreSQL is the session authority; Valkey is a mirror only (D10), so readiness checks PostgreSQL and deliberately not Valkey. Async SQLAlchemy 2.1 (`[asyncio]` extra, psycopg 3) because session introspection runs on every protected request and must not exhaust a thread pool. Alembic and the `auth` schema arrive with the first table in T04 (DECISIONS #44).

| Endpoint | Meaning |
|---|---|
| `GET /healthz` | Liveness, never touches PostgreSQL or Valkey |
| `GET /readyz` | `SELECT 1` with a 1.5 s statement timeout inside a 3 s total ceiling; 503 `{"status":"unavailable"}` |
| `/docs`, `/openapi.json` | only when `APP_ENV` is local or ci |

**Configuration** ([authsvc/config.py](authsvc/config.py)): `AUTH_ACCESS_LIFETIME_SECONDS` 60–300 (default 300), `AUTH_SESSION_IDLE_TIMEOUT_SECONDS` 60–900, `AUTH_SESSION_ABSOLUTE_LIFETIME_SECONDS` 900–43200. Values outside these bounds stop start-up: configuration cannot widen a security invariant (DECISIONS #42).

**Signing key** ([authsvc/keys.py](authsvc/keys.py)): mounted as a file at `AUTH_SIGNING_KEY_FILE`, never baked into the image or passed as an environment value. Missing, unreadable, oversized, encrypted, non-PEM or non-Ed25519 keys stop start-up with exit code 1 and one JSON log line. Only the public JWK (`kty=OKP`, `crv=Ed25519`) is ever exported.

## Checks (Python 3.13, Poetry 2.x; light, no Docker)
```sh
cd services/auth
POETRY_VIRTUALENVS_IN_PROJECT=true poetry env use python3.13 && poetry install
poetry run ruff check . && poetry run ruff format --check . && poetry run mypy authsvc && poetry run pip-audit --strict
# tests: unit tests need no database; DB tests use AUTH_TEST_DATABASE_URL (default: private PostgreSQL on 127.0.0.1:54330, see services/core README)
poetry run pytest -q -W error::DeprecationWarning
```
Image: multi-stage, non-root uid 10001, base pinned by digest, uvicorn as PID 1 (`python -m authsvc`) with a 20 s graceful shutdown, server header hidden. Container-level evidence moves to CI (DECISIONS #45).
