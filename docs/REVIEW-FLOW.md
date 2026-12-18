# Review flow: how a builder hands work to Claude

**Scope:** any builder (Antigravity lane A, Codex lane B) and any Claude session. The repo is the source of truth. Memory tools (claude-mem, graphify) can help a session get oriented, but they never trigger a review and are never trusted over git, GitHub or these files.

## The signal (builder side)
When a builder has a draft PR ready for review, it must do all of these, in this order:
1. Push its branch and open or update a DRAFT PR. Never mark it ready.
2. Add the label `review-requested` to the PR.
3. Commit its report section in its own lane file (`docs/reports/ANTIGRAVITY.md` or `docs/reports/CODEX.md`) with status `READY FOR REVIEW` and the exact head SHA.
4. Never remove the label, never merge, never edit HANDOFF, PROGRESS, TECH-DEBT, DECISIONS, AGENTS or CLAUDE.

A new head SHA means a new review. Pushing without updating the report is a defect.

## The check (Claude side, any session)
1. `gh pr list --label review-requested --state open`
2. For each PR: `gh pr view <n> --json headRefOid,headRefName,mergeStateStatus` and compare the SHA with the report section. If they differ, the report is stale: stop and ask the builder.
3. Read the report section, then follow docs/briefs/REVIEW-CHECKLIST.md.
4. `gh pr checks <n>`: every required check must be green.

Nothing to review: do nothing and say so.

## The merge rule (DECISIONS #49)
Merge only when all of these hold:
- every CI check is green on the reviewed head SHA;
- the PR touches no decision, no security boundary, no CI or branch setting, and no spend;
- production readiness is covered: the report lists how the change can still fail and each item has a test or is marked NOT COVERED.

Otherwise do not merge. Ask Sathvik, with the specific reason.

## After review
- Accepted and merged: mark the report section `ACCEPTED`, remove the `review-requested` label, update HANDOFF, PROGRESS and TECH-DEBT.
- Fixes needed on the builder's branch: Claude may push a new commit (never force-push), re-run checks, and record each fix in the report.
- Rejected: mark the section `BLOCKED` with the numbered reasons, and leave the label on.

## Starting a session
Run `/loop 60m` with the check above, or run the check once by hand. Read this file, then docs/briefs/REVIEW-CHECKLIST.md, then docs/reports/README.md.
