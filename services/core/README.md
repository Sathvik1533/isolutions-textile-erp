# services/core

Status: **T01 slice 2: skeleton with health, readiness, JSON logs and problem+json errors.** No business models, no login.

Django 6.1.4 + DRF, the business authority (RBAC, reporting, billing). It only *verifies* tokens that `services/auth` issues (ADR-37); that verifier arrives in T04. Read root AGENTS.md first. Business schemas here are TEMP until the real desktop/web schema is supplied (ADR-05).

| Endpoint | Meaning |
|---|---|
| `GET /healthz` | Liveness. Never touches the database. |
| `GET /readyz` | Readiness. `SELECT 1` with bounded connect, pool and statement timeouts; 503 `{"status":"unavailable"}` on failure, error text never returned. |
| anything else | 404 `application/problem+json` with `request_id`. |

Configuration fails fast: see [core/config.py](core/config.py) and the root [.env.example](../../.env.example). Placeholder values (`change-me...`) are accepted only when `APP_ENV` is `local` or `ci`.

## Run the checks (needs Python 3.13 and Poetry 2.x)
```sh
cd services/core
POETRY_VIRTUALENVS_IN_PROJECT=true poetry env use python3.13 && poetry install
# throw-away PostgreSQL 17 on 127.0.0.1:54330 (does not touch any other database); stop it afterwards with pg_ctl stop
PGB=/opt/homebrew/opt/postgresql@17/bin; D=$(mktemp -d)
$PGB/initdb -D $D/data -U postgres -A trust --no-locale >/dev/null
$PGB/pg_ctl -D $D/data -o "-p 54330 -k $D -c listen_addresses=127.0.0.1" -l $D/pg.log -w start
poetry run pytest -q && poetry run ruff check . && poetry run ruff format --check . && poetry run mypy core && poetry run pip-audit --strict
```

## Image
```sh
docker build -t isolutions-core:t01 services/core
# hardened run (needs a reachable PostgreSQL; Compose does this properly in slice 5)
docker run --rm --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 256m \
  -p 127.0.0.1:18000:8000 -e APP_ENV=ci -e DJANGO_SECRET_KEY=change-me-test-only \
  -e DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1 -e DATABASE_URL=postgresql://user:change-me-test@host.docker.internal:5432/db isolutions-core:t01
```
Multi-stage (Poetry only in the builder), non-root uid 10001, base image pinned by digest, gunicorn is PID 1 and drains on SIGTERM (`graceful_timeout` 25 s, so Compose `stop_grace_period` must be above that). The gunicorn control socket is disabled.
