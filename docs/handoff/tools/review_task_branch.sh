#!/usr/bin/env bash
# Mechanical first pass for reviewing an implementation agent's task branch.
# It finds red flags; it does NOT approve anything. A human or Claude still reads the diff.
#
# Usage: review_task_branch.sh <base-sha> <branch> <allowed-path-prefix>...
# Example: review_task_branch.sh 1a2b3c4 task/MOB-A1-a11y-guard \
#            apps/mobile/__tests__/a11yTextScale.test.tsx docs/handoff/evidence/MOB-A1.md
# Exit code: 0 = no red flags, 1 = red flags found, 2 = bad usage.
set -u
if [ "$#" -lt 3 ]; then echo "usage: $0 <base-sha> <branch> <allowed-path-prefix>..." >&2; exit 2; fi
base=$1; branch=$2; shift 2
git rev-parse --verify -q "$base^{commit}" >/dev/null || { echo "bad base: $base" >&2; exit 2; }
git rev-parse --verify -q "$branch^{commit}" >/dev/null || { echo "bad branch: $branch" >&2; exit 2; }
flags=0
flag() { echo "RED FLAG: $*"; flags=$((flags + 1)); }

echo "== commits"; git log --oneline "$base..$branch"
echo "== merge-base is the stated base?"
[ "$(git merge-base "$base" "$branch")" = "$(git rev-parse "$base^{commit}")" ] || flag "branch was not cut from the stated base"

echo "== files outside the allowed list"
while IFS= read -r f; do
  ok=0; for p in "$@"; do case "$f" in "$p"*) ok=1;; esac; done
  [ "$ok" = 1 ] || flag "out of scope: $f"
done < <(git diff --name-only "$base..$branch")

echo "== sensitive or shared config touched"
git diff --name-only "$base..$branch" | grep -E '(^|/)(package\.json|bun\.lockb?|package-lock\.json|eas\.json|app\.json|app\.config\.[a-z]+|jest\.config\.[a-z]+|jest\.setup\.[a-z]+|tsconfig.*\.json|\.eslintrc.*|eslint\.config\.[a-z]+|\.github/|\.env.*|openapi/)' \
  | while IFS= read -r f; do echo "RED FLAG: shared config changed: $f"; done | tee /dev/stderr | grep -q . && flags=$((flags + 1))

added=$(git diff -U0 "$base..$branch" | grep -E '^\+[^+]' || true)
removed_tests=$(git diff -U0 "$base..$branch" -- '*__tests__*' '*.test.*' | grep -cE '^-[^-]' || true)

echo "== test weakening and suppressions in added lines"
for pat in '\b(it|test|describe)\.(skip|only|todo)\b' '\bx(it|describe)\(' '@ts-ignore' '@ts-expect-error' 'eslint-disable' '\bas any\b' ': any\b' 'jest\.setTimeout' 'testTimeout' '--no-verify' 'process\.exit'; do
  hits=$(printf '%s\n' "$added" | grep -cE -e "$pat" || true)
  [ "$hits" -gt 0 ] && flag "$hits added line(s) match: $pat"
done
[ "$removed_tests" -gt 0 ] && echo "NOTE: $removed_tests line(s) removed from test files; read them to confirm no assertion was dropped"

echo "== secrets, personal paths, network calls in added lines"
for pat in '/Users/[A-Za-z0-9._-]+' '[A-Za-z0-9._-]+@(gmail|outlook|yahoo)\.com' 'eyJ[A-Za-z0-9_-]{10,}' 'ghp_[A-Za-z0-9]{20,}' 'sk-[A-Za-z0-9]{20,}' 'BEGIN (RSA|EC|OPENSSH|PRIVATE)' '(api[_-]?key|secret|password)[\"'\'' ]*[:=][\"'\'' ]*[A-Za-z0-9+/_-]{12,}'; do
  hits=$(printf '%s\n' "$added" | grep -cE -e "$pat" || true)
  [ "$hits" -gt 0 ] && flag "$hits added line(s) match sensitive pattern: $pat"
done
nethits=$(printf '%s\n' "$added" | grep -cE '\b(fetch|XMLHttpRequest|axios)\b|https?://' || true)
[ "$nethits" -gt 0 ] && echo "NOTE: $nethits added line(s) mention fetch or a URL; confirm each is intended and mocked in tests"

echo "== pushed anywhere? (agents must not push)"
git branch -r --contains "$branch" 2>/dev/null | grep -v '^$' | head -3 | while IFS= read -r r; do echo "RED FLAG: branch already on remote: $r"; done | tee /dev/stderr | grep -q . && flags=$((flags + 1))

echo "== diffstat"; git diff --stat "$base..$branch" | tail -15
handoff=$(git diff --name-only "$base..$branch" | grep -E '^docs/handoff/evidence/' | head -1 || true)
[ -n "$handoff" ] || flag "no evidence/handoff file on the branch"
if [ -n "$handoff" ]; then
  body=$(git show "$branch:$handoff" 2>/dev/null || true)
  for h in "Task ID" "Milestone review" "Commands run" "NOT RUN" "Files changed" "Known limit" "I did not push"; do
    printf '%s\n' "$body" | grep -qiF -e "$h" || flag "handoff $handoff is missing the required section: $h"
  done
fi

echo
if [ "$flags" -eq 0 ]; then echo "RESULT: no mechanical red flags. Now read the diff and re-run the gates yourself."; exit 0
else echo "RESULT: $flags red flag group(s). Resolve or explain each before approving."; exit 1; fi
