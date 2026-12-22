#!/usr/bin/env bash
# Run inside the agent's worktree when it says it is done. Collects REAL facts so the report is not written from memory.
# Usage: agent_finish.sh <BASE-sha> <allowed-path-prefix>... [--run-checks]
set -u
[ "$#" -ge 2 ] || { echo "usage: $0 <BASE-sha> <allowed-path-prefix>... [--run-checks]" >&2; exit 2; }
base=$1; shift; run=0; paths=()
for a in "$@"; do if [ "$a" = "--run-checks" ]; then run=1; else paths+=("$a"); fi; done
branch=$(git branch --show-current); head=$(git rev-parse HEAD)
here=$(cd "$(dirname "$0")" && pwd)
echo "=== FACTS (copy into the report; do not retype) ==="
echo "BRANCH: $branch | BASE: $(git rev-parse "$base") | COMMIT: $head"
echo "NODE VERSION: $(node -v 2>/dev/null || echo missing)"
echo "FILES CHANGED:"; git diff --stat "$base..HEAD" | tail -20
[ -z "$(git status --porcelain)" ] && echo "WORKING TREE: clean" || { echo "WORKING TREE: NOT CLEAN (commit or explain):"; git status --short; }
if [ "$run" = 1 ] && [ -d apps/mobile ]; then
  echo "COMMANDS AND EXACT RESULTS (apps/mobile):"
  ( cd apps/mobile
    bun run lint >/tmp/isai_lint.txt 2>&1;      echo "  lint exit code: $?"
    bun run typecheck >/tmp/isai_tc.txt 2>&1;   echo "  typecheck exit code: $?"
    bun run test -- --ci --maxWorkers=2 >/tmp/isai_test.txt 2>&1; echo "  test exit code: $?"
    grep -E '^(Test Suites|Tests):' /tmp/isai_test.txt | sed 's/^/  /' )
fi
echo "MY OWN REVIEW-SCRIPT RESULT:"
bash "$here/review_task_branch.sh" "$base" "$branch" "${paths[@]}" 2>&1 | grep -E 'RED FLAG|RESULT' | sed 's/^/  /'
echo "=== END FACTS ==="
