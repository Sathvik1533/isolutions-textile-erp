#!/usr/bin/env bash
# Auth-contract spike: FastAPI auth service (issuer) + Django verifier, on Django 6.1.4 and 5.2.20.
# Needs: Poetry 2.x, Python 3.13, PostgreSQL 17 binaries, valkey-server 9.2.
# Starts a PRIVATE throw-away PostgreSQL (127.0.0.1:54329) and Valkey (127.0.0.1:63799) in a temp dir.
# Usage: ./run_spike.sh [v61|v52 ...]   (default: both)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
PY="${SPIKE_PYTHON:-/opt/homebrew/bin/python3.13}"
VALKEY_SERVER="${VALKEY_SERVER:-valkey-server}"
PORT=54329
VPORT=63799
TMP="$(mktemp -d)"
cleanup() {
  [ -n "${VPID:-}" ] && kill "$VPID" 2>/dev/null || true
  "$PG_BIN/pg_ctl" -D "$TMP/data" -m fast stop >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

"$PG_BIN/initdb" -D "$TMP/data" -A trust -E UTF8 --no-locale >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=127.0.0.1" -l "$TMP/pg.log" -w start >/dev/null
"$PG_BIN/createdb" -h 127.0.0.1 -p $PORT spike
"$VALKEY_SERVER" --port $VPORT --bind 127.0.0.1 --save "" --appendonly no --dir "$TMP" >"$TMP/valkey.log" 2>&1 &
VPID=$!
sleep 0.5
echo "PostgreSQL: $("$PG_BIN/psql" -h 127.0.0.1 -p $PORT -d spike -Atc 'show server_version')"
echo "Valkey: $("$VALKEY_SERVER" --version | awk '{print $3}')"

export POETRY_VIRTUALENVS_IN_PROJECT=true DJANGO_SETTINGS_MODULE=coresvc.settings SPIKE_DB_PORT=$PORT \
  SPIKE_VALKEY_URL="redis://127.0.0.1:$VPORT/0" PYTHONPATH="$HERE/app"
VARIANTS=("$@"); [ ${#VARIANTS[@]} -eq 0 ] && VARIANTS=(v61 v52)
for v in "${VARIANTS[@]}"; do
  echo; echo "================ $v ================"
  cd "$HERE/$v"
  poetry env use "$PY" >/dev/null
  poetry install --no-interaction --quiet
  poetry run python -c "import django,rest_framework,jwt,fastapi,psycopg,redis,sys;print('python',sys.version.split()[0],'| django',django.get_version(),'| drf',rest_framework.VERSION,'| pyjwt',jwt.__version__,'| fastapi',fastapi.__version__,'| psycopg',psycopg.__version__,'| redis-py',redis.__version__)"
  echo "--- run 1: normal (must pass) ---"
  poetry run pytest "$HERE/app/tests" -q -p no:cacheprovider
  echo "--- run 2: DeprecationWarning = error ---"
  poetry run pytest "$HERE/app/tests" -q -p no:cacheprovider -W error::DeprecationWarning -W error::PendingDeprecationWarning || echo "(run 2 had failures: see above)"
done
