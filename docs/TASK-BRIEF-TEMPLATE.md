# Task brief template (for Antigravity or any builder agent)

Copy to `docs/briefs/<TASK>.md`, fill the brackets, get Sathvik's written "approved: <TASK>", then the builder starts. Claude reviews every result before merge.

## 1. Roles
Sathvik approves. Claude is architect and strict reviewer (and writes the highest-risk tests and SQL). Codex keeps the handoff. The builder implements ONLY this brief. The builder never changes `docs/DECISIONS.md`, picks a security mechanism that is not written down, adds a dependency outside `docs/VERSION-PINS.md`, widens scope, or says anything is production-ready. A design question goes under "Questions for Claude" in HANDOFF.md and the builder stops on that point.

## 2. Before starting (mandatory, AGENTS.md)
Give Sathvik a time estimate per step and in total, with the CI-waiting share. If the task needs file or object storage, open with "R2 PURCHASE NEEDED NOW: <task>, <what>, <size>". Read: HANDOFF.md (top), AGENTS.md "Mandatory rules", DECISIONS #41 to #52, TECH-DEBT, and the docs listed in the brief.

## 3. Scope
In: [services, files, behaviour]. Out: [exact list].

## 4. Acceptance (write the table into docs/PROGRESS.md before coding)
| # | Criterion | Test or command | Expected |
|---|---|---|---|
Every safety rule needs a NEGATIVE test (the check fails on bad input) and a CONTROL (the same test passes when the fault is removed), so it can be seen to fail.

## 5. Real-world tests (mandatory, not optional)
For every input a person or system can supply, test what really happens, not just the tidy case: regional digits (Gujarati, Devanagari, Arabic-Indic), pasted trailing newlines and spaces, hostile or oversized strings, impossible dates (month 13, 30 February, a leap day), concurrent duplicates (20 at once), a dependency down (database, Valkey, the other service), a killed process, and the same request twice. Name each test for the situation it models.

## 6. Local checks before handover (CI-first; keep the Mac light)
Services: `ruff check`, `ruff format --check`, `mypy`, `pytest -W error::DeprecationWarning`, `pip-audit --strict`. Mobile: `bun run lint`, `typecheck`, `test -- --ci`, `bun audit --audit-level=high` (Node 24). Always: Gitleaks over `origin/main..HEAD` (docker image `zricethezav/gitleaks`), actionlint if a workflow changed (docker `rhysd/actionlint`, the CI uses shellcheck), Trivy on any image you change (docker `aquasec/trivy`, CRITICAL,HIGH, fixable, must exit 0). Copy the real output into the handover. A test that was never seen failing is not evidence.

## 7. Git and handover
One logical change per commit, `type(T0x): description`, trailer `Co-Authored-By: <model> <noreply@example.com>`. Never push to `main`, merge, force-push, change CI or branch settings, or use real data or secrets. Push is allowed ONLY if the launch message says "push approved": then push to `feat/<TASK>-<name>` with `git push origin HEAD:feat/<TASK>-<name>` and open a DRAFT PR for CI. Otherwise keep everything local and hand over a bundle in `/Users/k.sathvik/t01-handover/<TASK>/` with `STATUS.md`. Never mark the PR ready or merge it.

## 8. Stop and report if
a CI check stays red after two fix attempts; a change would weaken a decision, the auth boundary, or the rule that core and ai-sync never hold the signing key; a design question is open; a step needs a real secret, a paid service, a deployment, a DNS change or real data; your usage is running low (write the checkpoint first).

## 9. Evidence and final report
Label results "CI amd64 evidence" (with the run link) or "development evidence only". A skipped or not-run check is "NOT RUN" with the reason. Report: each acceptance row (pass, fail, NOT RUN) with evidence, commits, CI links, open questions, limitations, debt, estimate versus actual, and the model you used. Put the evidence in your lane report (see below); Claude updates HANDOFF.md, PROGRESS.md and LEARNING.md after review.

**Write your report in your lane's file, not in HANDOFF.md:** Antigravity in docs/reports/ANTIGRAVITY.md, Codex in docs/reports/CODEX.md (format and rules: docs/reports/README.md). Claude reviews in a separate session started with `/resume-development`, which reads the reports and open draft PRs, so the report is the only thing Claude is guaranteed to read. It must contain: task id, PR link and head SHA, the commands Claude should re-run, the acceptance table with each row's evidence, what you did NOT verify, open questions for Claude, your estimate versus actual, and your model. Keep it under one page per item. Update it at every stopping point so it is never stale. Do not edit HANDOFF.md, PROGRESS.md, TECH-DEBT.md or LEARNING.md; Claude updates them after review so two builders never conflict.
