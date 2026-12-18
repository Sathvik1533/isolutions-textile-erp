#!/usr/bin/env bash
# Disposable synthetic PostgreSQL and ai-sync only. Never publishes a DB port.
set -euo pipefail
image="${1:?pass the built ai-sync image tag}"
name="cx1-smoke-${RANDOM}-$$"
tmpdir="$(mktemp -d)"
cleanup() {
  docker rm -f "$name-api" "$name-db" "$name-neg" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  rm -rf "$tmpdir"
}
trap cleanup EXIT
printf '%s' change-me-cx1-synthetic > "$tmpdir/db_password"
chmod 0444 "$tmpdir/db_password"
docker network create --internal "$name" >/dev/null
docker run -d --name "$name-db" --network "$name" --network-alias postgres \
  --user postgres --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 384m --cpus 1 --pids-limit 128 \
  --tmpfs /var/lib/postgresql/data:size=128m,uid=999,gid=999,mode=0700 \
  --tmpfs /var/run/postgresql:size=1m,uid=999,gid=999,mode=0700 \
  --tmpfs /tmp:size=16m,mode=1777 \
  -v "$tmpdir/db_password:/run/secrets/db_password:ro" \
  -e POSTGRES_PASSWORD_FILE=/run/secrets/db_password -e POSTGRES_DB=cx1_test \
  postgres:17.11@sha256:ff87138949ad9a46f32ff23bd6852b52ce024a13dffe9b4087be98292cdd3b4f >/dev/null
ready=0
for _ in {1..60}; do
  if [ "$(docker inspect -f '{{.State.Running}}' "$name-db")" != true ]; then
    docker logs "$name-db" >&2
    exit 1
  fi
  if docker exec "$name-db" pg_isready -h 127.0.0.1 -U postgres -d cx1_test >/dev/null; then ready=1; break; fi
  sleep 0.5
done
test "$ready" = 1
docker exec "$name-db" psql -X -v ON_ERROR_STOP=1 -U postgres -d cx1_test -c \
 "CREATE ROLE aisync_app; CREATE SCHEMA aisync; GRANT USAGE ON SCHEMA aisync TO aisync_app;" >/dev/null
args=(--network "$name" --read-only --cap-drop ALL --security-opt no-new-privileges
      --memory 256m --cpus 1 --pids-limit 128 --tmpfs /tmp:size=16m,mode=1777
      -v "$tmpdir/db_password:/run/secrets/db_password:ro" -e APP_ENV=ci
      -e VALKEY_BROKER_URL=redis://:change-me-ci@127.0.0.1:1/0)
# Keep the synthetic credential out of Docker's argv and inspect metadata.
launcher='import os,sys; from pathlib import Path; from urllib.parse import quote
os.environ["DATABASE_URL"]="postgresql://postgres:"+quote(Path("/run/secrets/db_password").read_text(),safe="")+"@postgres:5432/cx1_test"
os.execvp(sys.argv[1],sys.argv[1:])'
docker run -d --name "$name-neg" "${args[@]}" "$image" python -c "$launcher" python -m aisync api >/dev/null
for _ in {1..40}; do
  if [ "$(docker inspect -f '{{.State.Running}}' "$name-neg")" = false ]; then break; fi
  sleep 0.25
done
test "$(docker inspect -f '{{.State.Running}}' "$name-neg")" = false
test "$(docker inspect -f '{{.State.ExitCode}}' "$name-neg")" = 1
docker logs "$name-neg" > "$tmpdir/refusal" 2>&1
grep -q 'database migration check failed' "$tmpdir/refusal"
docker run --rm "${args[@]}" "$image" python -c "$launcher" python -m aisync.db
docker run -d --name "$name-api" "${args[@]}" "$image" python -c "$launcher" python -m aisync api >/dev/null
ready=0
for _ in {1..60}; do
  if docker exec "$name-api" python -c \
    'from urllib.request import urlopen; assert urlopen("http://127.0.0.1:8000/healthz",timeout=2).status==200' \
    >/dev/null 2>&1; then ready=1; break; fi
  sleep 0.5
done
test "$ready" = 1
docker stop -t 25 "$name-api" >/dev/null
test "$(docker inspect -f '{{.State.ExitCode}}' "$name-api")" = 0
echo 'ai-sync refused unmigrated DB, accepted migrated DB, answered healthz and stopped cleanly.'
