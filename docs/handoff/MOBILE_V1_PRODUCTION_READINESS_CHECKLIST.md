# Mobile V1 Production Readiness Checklist

- **Owner of this file:** Claude (reviewer). **Updated:** 22 Dec 2026. Every row needs **evidence** (a command output, a CI link, a device log, a signed document) before it can be ticked. A model's report or a green local test is not evidence for rows marked **Independent**. Related: [MOBILE_V1_TEST_AND_RELEASE_READINESS.md](./MOBILE_V1_TEST_AND_RELEASE_READINESS.md).
- **Overall verdict today: NOT READY.** States: `MET` (evidence attached), `PARTIAL`, `NOT MET`, `N/A`.

## A. Code quality (each task and the whole branch)

| # | Check | Evidence needed | State |
|---|---|---|---|
| A1 | Lint, typecheck, full Jest pass on **Node 24**, warm and `--no-cache` | Command output with Node version | `MET` at `51960b6` (532/532). Re-run on every merge. |
| A2 | No skipped, loosened or disabled tests; no raised timeouts; no suppressions | `review_task_branch.sh` output plus a read of the diff | Per task |
| A3 | New logic has a test that fails when the logic is broken (mutation check) | Independent: the reviewer's own run | Per task |
| A4 | No new dependency without a `VERSION-PINS.md` approval | Diff of `package.json` and lockfile | Per task |
| A5 | `bun audit --audit-level=high` exit 0 | Output | `MET` at `51960b6` |
| A6 | Repo guard `check_repo.py` 5/5, `git diff --check` | Output | `MET` |

## B. Security and privacy

| # | Check | Evidence | State |
|---|---|---|---|
| B1 | Tenant and user isolation in the cache and in-flight requests; another user never sees a copy | `resilienceIntegration.test.tsx` and review | `MET` (tests); **Independent** review pending |
| B2 | Authorization failure never falls back to saved data | Test plus review | `MET` (tests) |
| B3 | Logs redact tokens, URL queries and personal data; log buffer cleared at logout | `cachePurge.test.ts` | `MET` (tests) |
| B4 | No secrets, personal paths or customer data in the repo or in model prompts | Diff scan per push | Per push |
| B5 | Native privacy screen for Recents / app switcher (`FLAG_SECURE` or equivalent) | Device screenshot of Recents on Android and iOS | `NOT MET` (CR-04, needs a package approval) |
| B6 | Independent mobile and API security review; no open critical or high finding | Signed review | `NOT MET` |
| B7 | Privacy consent and AI data rules applied before any personal data goes to an AI provider | Approved vendor config | `NOT MET` (no AI provider active) |

## C. Functional completeness (V1 scope)

| # | Check | State |
|---|---|---|
| C1 | Login, session, org and context selection | `PARTIAL` (works against mocks; live backend not integrated) |
| C2 | Reports: catalogue, search, grid, group, drill, tabs, favourites, recents | `PARTIAL` (mock and unit-tested; live backend PRs unmerged) |
| C3 | Report states: loading, empty, error, offline, stale | `PARTIAL` (MOB-A2 adds the proof) |
| C4 | Exports and print (T15), five charts (T18) | `NOT MET` (blocked: contract, packages, R2, chart definitions) |
| C5 | AI credit balance | `PARTIAL` (read only; needs backend PR #77 merged) |
| C6 | AI tasks (ASK, EXPLAIN, CAPTURE) | `NOT MET` (blocked: owner decision 8) |
| C7 | Device sessions list and revoke | `NOT MET` (no backend endpoint) |
| C8 | F09 share by WhatsApp or email with approval | `NOT MET` (MOB-A3 builds only the option logic) |
| C9 | UX polish session and NFR hardening queue ([MOBILE_TWO_PHASE_DELIVERY_AND_NFR_QUEUE.md](./MOBILE_TWO_PHASE_DELIVERY_AND_NFR_QUEUE.md)) | `NOT STARTED` (after agent work is reviewed) |

## D. Platform and quality evidence (needs real devices and CI)

| # | Check | Evidence | State |
|---|---|---|---|
| D1 | Protected CI green on the release commit | CI run link | `PARTIAL`: draft PR #78 ran CI on 22 Dec. 6 of 7 checks pass including lint, types and 532/532 tests; the audit step fails on a new `plist` advisory (D10). Not green until that is fixed. |
| D2 | Android release build installs and passes the critical paths on a real phone | Device log, screenshots | `NOT MET` |
| D3 | iOS release build on a real iPhone or TestFlight | Same | `NOT MET` (needs an Apple Developer account) |
| D4 | 320 dp width and 200% text, TalkBack, VoiceOver | Device recordings; Jest guards (MOB-A1) are only partial proof | `NOT MET` |
| D5 | Poor-network behaviour on a phone (airplane mode, slow 3G, recovery) | Device test log | `NOT MET` (simulated in Jest only) |
| D6 | Startup time, memory and crash-free targets from the NFR document | Release-build measurements | `NOT MET` |
| D7 | Android and iOS parity audit | Written audit | `NOT MET` |

## E. Operations and release

| # | Check | Evidence | State |
|---|---|---|---|
| E1 | Production API host set; release builds reach it | `expo config` for production | `NOT MET` (CR-06) |
| E2 | Live backend integration tests against merged contracts | Test run against a real environment | `NOT MET` |
| E3 | Monitoring, alerts and recovery drill | Runbook and drill record | `NOT MET` |
| E4 | Signed builds, store accounts, privacy disclosures, billing policy | Store console evidence | `NOT MET` |
| E5 | Release notes, support procedure, rollback plan | Documents | `NOT MET` |
| E6 | Human review of every shared-branch merge | Review verdicts in `CLAUDE_REVIEW_FINDINGS.md` | Ongoing |

## F. Sign-off

| Role | Who | Done |
|---|---|---|
| Independent code and security review | Claude, plus a second reviewer for Claude's own code | No |
| Device and CI evidence | Owner or tester with phones | No |
| Product acceptance and release approval | Mama | No |

Rule: no item moves to `MET` without its evidence attached or linked. "Production ready" is never claimed from local tests.
