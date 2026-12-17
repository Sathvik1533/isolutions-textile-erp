#!/usr/bin/env bash
# Reproduces the Django compatibility spike. Needs: Poetry 2.x, Python 3.13, PostgreSQL 17 binaries.
# Starts a PRIVATE throw-away Postgres on 127.0.0.1:54329 in a temp dir; touches no other database.
# Usage: ./run_spike.sh [v61|v52 ...]   (default: both)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
PY="${SPIKE_PYTHON:-/opt/homebrew/bin/python3.13}"
PORT=54329
TMP="$(mktemp -d)"
trap '"$PG_BIN/pg_ctl" -D "$TMP/data" -m fast stop >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

"$PG_BIN/initdb" -D "$TMP/data" -A trust -E UTF8 --no-locale >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=127.0.0.1" -l "$TMP/pg.log" -w start >/dev/null
"$PG_BIN/createdb" -h 127.0.0.1 -p $PORT spike
echo "PostgreSQL: $("$PG_BIN/psql" -h 127.0.0.1 -p $PORT -d spike -Atc 'show server_version')"

export POETRY_VIRTUALENVS_IN_PROJECT=true DJANGO_SETTINGS_MODULE=spike.settings SPIKE_DB_PORT=$PORT PYTHONPATH="$HERE/app"
VARIANTS=("$@"); [ ${#VARIANTS[@]} -eq 0 ] && VARIANTS=(v61 v52)
for v in "${VARIANTS[@]}"; do
  echo; echo "================ $v ================"
  cd "$HERE/$v"
  poetry env use "$PY" >/dev/null
  poetry install --no-interaction --quiet
  poetry run python -c "import django,rest_framework,rest_framework_simplejwt,psycopg,sys;print('python',sys.version.split()[0],'| django',django.get_version(),'| drf',rest_framework.VERSION,'| psycopg',psycopg.__version__)"
  echo "--- run 1: normal (must pass) ---"
  poetry run pytest "$HERE/app/tests" -q -p no:cacheprovider
  echo "--- run 2: DeprecationWarning = error (informational) ---"
  poetry run pytest "$HERE/app/tests" -q -p no:cacheprovider -W error::DeprecationWarning -W error::PendingDeprecationWarning || echo "(run 2 had failures: see above)"
done
