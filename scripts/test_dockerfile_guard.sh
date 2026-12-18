#!/usr/bin/env bash
# Negative test for the Dockerfile build-time import guard.
# Proves that deleting a runtime dependency (packaging) from .venv before COPY into the
# runtime stage causes `docker build` to fail non-zero at the `RUN python -c` import guard.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DOCKERFILE="${REPO_ROOT}/services/ai-sync/Dockerfile"
CONTEXT_DIR="${REPO_ROOT}/services/ai-sync"
IMAGE_TAG="ci-guard-neg:test"

if [ ! -f "$SRC_DOCKERFILE" ]; then
  echo "FAIL: missing Dockerfile at $SRC_DOCKERFILE" >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  docker rmi -f "$IMAGE_TAG" >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

MOD_DOCKERFILE="${TMP_DIR}/Dockerfile"
BUILD_LOG="${TMP_DIR}/build.log"

python3 - "$SRC_DOCKERFILE" "$MOD_DOCKERFILE" <<'PY'
import sys
from pathlib import Path

src = Path(sys.argv[1]).read_text(encoding="utf-8")
needle = "RUN poetry install --only main --no-root"
if needle not in src:
    raise SystemExit(f"Expected line not found in {sys.argv[1]}: {needle}")
injection = (
    f"{needle}\n"
    "RUN ls -d /app/.venv/lib/python3.13/site-packages/packaging* >/dev/null "
    "&& rm -rf /app/.venv/lib/python3.13/site-packages/packaging*"
)
Path(sys.argv[2]).write_text(src.replace(needle, injection, 1), encoding="utf-8")
PY

set +e
docker build --progress=plain -f "$MOD_DOCKERFILE" -t "$IMAGE_TAG" "$CONTEXT_DIR" >"$BUILD_LOG" 2>&1
rc=$?
set -e

cat "$BUILD_LOG"

if [ "$rc" -eq 0 ]; then
  echo "FAIL: expected docker build to fail when packaging is missing, but it exited 0" >&2
  exit 1
fi

if ! grep -Eq 'No module named|ModuleNotFoundError' "$BUILD_LOG"; then
  echo "FAIL: docker build failed (rc=$rc) but output did not report No module named / ModuleNotFoundError" >&2
  exit 1
fi

if ! grep -q 'RUN python -c' "$BUILD_LOG"; then
  echo "FAIL: docker build failed (rc=$rc) but did not reach the RUN python -c import guard step" >&2
  exit 1
fi

echo "PASS: Dockerfile build-time import guard failed as expected (rc=$rc) on missing packaging"
