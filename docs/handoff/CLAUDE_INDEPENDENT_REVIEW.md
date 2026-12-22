# Claude Independent Review — Mobile App V1 (`agent/antigravity-implementation`)

- **Overall verdict:** M0 `REVIEWED` (with correction CR-03) · M1 `REVIEWED` (open: CR-04, blocked on pin approval) · M2 `CORRECTION REQUIRED` (CR-01) · Gate 2 repair `REVIEWED`. Nothing is production-ready.
- **Reviewer / date:** Claude (Opus 5.5), 21 Dec 2026.
- **Exact commits reviewed:** base `336e0f5078377170faebe605fec563dfa1762be8`; head `ec3c11cc9930aaa56f27b0b1e415db8fc31818aa` (code head `38ff525210f8173ff76c71a81e1d16bed9ce8032`). Local and `origin` were equal at review time; the working tree was clean; there was no stash.
- **Method:** a separate detached Git worktree, so Antigravity's working folder was never touched. Every check was re-run there. The source was read directly, not taken from the summaries.
- **Findings ledger:** [CLAUDE_REVIEW_FINDINGS.md](./CLAUDE_REVIEW_FINDINGS.md).

## 1. Scope

| Area | Files inspected |
|---|---|
| Git and scope | `git log 336e0f5..ec3c11c`, `git diff --stat`, `git diff --name-only` (out-of-scope result: none) |
| Security / transport | `src/auth/apiClient.ts`, `src/diagnostics/clientLogger.ts`, `src/reports/reportsApi.ts` (transport resolution), `eas.json` |
| Lifecycle / privacy | `app/_layout.tsx`, `app/(tabs)/_layout.tsx`, `src/context/OrgContextProvider.tsx`, `src/components/PrivacyMask.tsx`, `src/theme/platform.ts` |
| Network / cache | `src/network/resilientFetch.ts` (monitor and callers), `src/cache/sessionScopedCache.ts` (keys, purge, lifecycle binding), `src/components/OfflineBanner.tsx` |
| Docs | all `docs/handoff/*.md` (status, packet, control file, spec report) |

Not reviewed line by line: the full bodies of `resilientFetch.ts` (858 lines) and `sessionScopedCache.ts` (549 lines). Their behaviour was assessed through their tests and their (absent) call sites; see CR-01.

## 2. Test evidence (Claude's own runs, commit `ec3c11c`)

| Command | Result |
|---|---|
| `python3 scripts/check_repo.py .` | PASS 5/5 |
| `git diff --check 336e0f5..HEAD` | PASS (exit 0) |
| `cd apps/mobile && bun run lint` | PASS (ESLint clean, Prettier clean) |
| `bun run typecheck` | PASS (exit 0) |
| `bun run test -- --ci` (warm cache) | PASS 24/24 suites, 477/477 tests, 4.9 s |
| `bun run test -- --ci` (first run after fresh install) | **FAIL** 7 suites, 9 tests (timeouts); the same suites pass when re-run serially (`--runInBand`: 6/6 suites, 156/156; `contextFlow` 27/27) |
| `bun run test -- --ci --no-cache` | **FAIL** 7 suites, 25 tests, 85 s |
| same, at base `336e0f5` | **FAIL** 5 suites, 7 tests, 56 s (pre-existing) |
| `bun audit --audit-level=high` | PASS (exit 0) |
| `cd packages/design-tokens && npm test` | PASS 21 passed, 1 todo |
| Native Android/iOS build, device, simulator | **NOT RUN** (no `eas`, Xcode or device in this environment) |
| Live backend / database integration | **NOT RUN** (backend PRs unmerged) |

## 3. Architecture and requirements

- The 4-app boundary holds: no edits to `services/`, `apps/web/`, `connector/` or `packages/contracts/`.
- M2 builds the right primitives but leaves them unconnected (CR-01). The traceability rows for offline banner, backoff and cache should read "library + unit tests", not "implemented".
- AI (M4): `app/(tabs)/ai.tsx` is still the T03 placeholder. There is no AI code to review. This matches Antigravity's disclosure.
- Specification docs: a re-check of the R1 reconciliation against the owner decisions in the reconciliation pack is still open. It is queued as the acceptance-register task, not done in this review.

## 4. Coordination process review (control file §9)

- Claude can read `docs/handoff/SHARED_ENGINEERING_CONTROL.md` and the same Git history (`ec3c11c` local = origin). **Read access is confirmed.**
- Missing safeguards found:
  1. **Remote visibility was never checked.** The push rule assumes a private repository, but the repository is `PUBLIC` (CR-03). The rule should require `gh repo view --json visibility` before the first push.
  2. **Test evidence did not say whether the cache was warm or cold** (CR-02). Evidence should record the exact flags.
  3. The control file listed workflow states but no single "current writer" field. One was added in §13.
- **Operational status:** the shared workflow is confirmed for reading and review. Pushing stays **blocked** until the owner confirms the public remote is acceptable, or makes it private.


## 22 Dec 2026 addendum: first CI evidence (draft PR #78)

- **What ran:** the repository's TypeScript workflow on `agent/antigravity-implementation` (owner-authorised draft PR, never to be merged without the owner).
- **Passed in CI:** repo hygiene, workflow lint, dependency review, design-tokens tests, and for the Mobile app: lint, type check and **26/26 suites, 532/532 tests** (about 15 s on a clean runner). This is the first independent confirmation that the local results hold on a fresh machine.
- **Failed in CI:** secret scan (CR-08, fixed in `4494c5e`) and the Mobile dependency audit (CR-09, awaiting owner decision D10).
- **What this does and does not prove:** CI proves a clean-runner build and test pass. It does not prove device behaviour, live backend integration or production readiness.


## 22 Dec 2026 addendum: independent review of PRs #70, #75, #59, #74, #77

Full findings, dependency graph, conflict matrix, merge order, the #77 reservation-expiry analysis and the 9Router gating are in [PR_MERGE_PLAN.md](./PR_MERGE_PLAN.md). Summary: **#70 recommended** (Mobile only; 22 report types match the corrected contract field for field; 10 of 10 API paths exist in the backend; clean trial merges); **#59 recommended** (three rows, title correct, body omits #77, a gap at decision number 76); **#75 recommended** after a fast-forward push of local commit `2a85f46` (nothing is overwritten; audit hash intact); **#74 deferred** (backend sync only, five unmerged PRs below it); **#77 not yet** (conflicts with every reports PR in four `services/core` files, expiry policy needs work, decision D11). Corrections to my own earlier claims: the "#77 merges cleanly" note was wrong and was fixed; a scratch task branch I created was removed. Nothing was merged.
