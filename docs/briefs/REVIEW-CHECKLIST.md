# Claude review checklist (for a session started with /resume-development)

The full protocol (mobile, architecture, test-quality and Codex gates, finding format, verdicts) is [docs/REVIEW-PROTOCOL.md](../REVIEW-PROTOCOL.md). This file is its mechanical step list.

Use this when docs/reports/ANTIGRAVITY.md or docs/reports/CODEX.md has a section marked READY FOR REVIEW, or a builder has an open draft PR. Also check that the builder edited only the files its lane owns. Keep it tight: Claude's usage is limited, so verify rather than re-derive.

1. **Integrity.** The PR head SHA (or bundle head) equals the request. Only the files the brief allows changed. No decision, CI setting, branch setting, secret or real data touched. Read `git diff --stat origin/main...HEAD` first.
2. **Do not trust the report.** Re-run the light checks yourself on the exact head: ruff, mypy, pytest, pip-audit (services); bun lint, typecheck, test, audit (mobile, Node 24); Gitleaks over `origin/main..HEAD`; actionlint if a workflow changed; Trivy on any changed image. Compare with the claimed numbers.
3. **CI.** `gh pr checks <n>`: every check green, a skip is reported as a skip, the live Compose job passes when services or infra changed.
4. **Security read.** Open the files that decide who can do what (auth, tokens, sessions, tenant filters, SQL, secrets, logs). Look for: a default instead of a required value, a fallback that opens access, a test knob reachable in production, a secret or token in a log or error, a check that can pass without running.
5. **Probe like the real world** (brief section 5): regional digits, trailing newlines, hostile or oversized input, concurrency, a dependency down. Write the probe, run it, keep it as a test.
6. **Negative evidence.** Each new safety test must fail against the original code or without the fix. Show it.
7. **Verdict** per unit: ACCEPTED, CHANGES REQUIRED, BLOCKED BY DEPENDENCY or NEEDS PRODUCT DECISION, with findings graded Critical/High/Medium/Low in the format of [docs/REVIEW-PROTOCOL.md](../REVIEW-PROTOCOL.md) section 6. Return corrections to the responsible builder; do not silently rewrite its work. A small fix may be pushed to the builder's branch (new commit, never force-push) only if it is recorded in the report section and trivial or the builder is out of usage. Re-review the corrected diff and check CI on the latest SHA.
8. **Merge** only under DECISIONS #49 (all checks green, no decision, security boundary, CI setting or spend touched). Otherwise ask Sathvik. After merging, mark the report section ACCEPTED, update HANDOFF.md, PROGRESS.md and TECH-DEBT.md (builders must not), and if the other lane is still open tell it to merge main before handover.
