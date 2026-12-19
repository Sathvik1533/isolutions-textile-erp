# Execution board (19 Dec 2026, update on top of the 18 Dec evening board below)

**19 Dec, T06.2 (Claude):** #51 T06.1 merged (`7363c1a`). **T06.2 built** (PR `feat/T06.2-tenant-routing`, security boundary, merge needs Sathvik): organization data in per-tenant databases behind each tenant's own role, bounded pools (cap 3, budget `min(32, max_connections - 18)`), 503 `TENANT_BUSY` when full; 348 core tests, 10 mutation proofs. Next: M2 close-out, then the T07 brief.

**19 Dec, later (Claude):** merged since: #36 T05.4 mobile, #40 CX5, #41 CX2b, #47 pooler smoke. In review: #48 DG1 (fix `30b85a2`, waits for Sathvik's network-rule approval), #49 T05P (D5 fix, D6 mobile re-check, phone re-run pending). **T06.1 built** (PR `feat/T06.1-permission-epochs`): database triggers move `permission_epoch` on every grant or structure change, `require_permission` is production code, D6 server side closed; 14 new tests, 7 mutation proofs. Next: T06.2 per-tenant routing (CX5 numbers), M2 close-out, then the T07 brief. Codex paused this week.

**19 Dec changes:** merged kit sections 9, 10, 11, 11.4 and the DG1 brief (#32 to #35, #37 to #39, #43). Open drafts: #36 T05.4 mobile (reviewed, waiting for Antigravity to push an update from `main`), #40 CX5 (CI red only on the pooler smoke step, needs Sathvik's approval of a small CI change), #41 CX2b, #42 CX6 (building). ERP: the Desktop ERP developer delivered steps 0, 1, 3 and 5 on proposed and built facts (business tables not yet built); Claude's review of the 18 contract points is next. Antigravity has no unblocked task after #36 and DG1 until Claude finishes T06.1 and writes the T07 brief. Details: HANDOFF.md checkpoint of 19 Dec.

## (18 Dec 2026, evening) Execution board (18 Dec 2026, evening)

Written for: Sathvik. One page of truth for "what is done, what is running, what can start, what is blocked". Authority order is unchanged: GitHub and CI first, then this board, then reports. [TASKS.md](TASKS.md) is the task list, [HANDOFF.md](../HANDOFF.md) the session checkpoint, and each agent keeps its own report ([ANTIGRAVITY.md](reports/ANTIGRAVITY.md), [CODEX.md](reports/CODEX.md)). Time figures are **lower bounds** for one focused session including a first review pass; a review that sends fixes back adds time. Nothing on this board is a production-readiness claim.

## 1. Completed (merged to `main`, CI evidence)
| Item | PR and merge | Acceptance and evidence |
|---|---|---|
| M0 foundation, workflows, review tooling, merge rule | #1 to #5, #9, #13, #14, #16, #18 | Hygiene, actionlint, Gitleaks, dependency review green |
| T01 local backend foundation (core, auth skeleton, ai-sync, Compose, Valkey and Celery D2 final) | #6, #12 | CI amd64 14/14 incl. live Compose job and `kill -9` recovery; idle 317.7 MiB |
| T02 OpenAPI contract and 1M-row synthetic seed | #7, #10 | TEMP schema; seed guarded (D08 done) |
| T03 Expo UI shell and design tokens | #8, #11 | Mobile CI green; static login look |
| **T04 real login** (FastAPI auth, Django verifier, SecureStore session) | #17 (`9293bc0`) | CI 17/17 on `b9b14bb`; mobile jest 64/64, 0 act warnings; 202 ported tests (87 spike cases mapped). Open: Django 5.2 not in CI; phone-to-backend not yet evidence |
| CX1 ai-sync Alembic | #15 (`856ff9e`) | CI 14/14 incl. 119 real-PostgreSQL tests |
| CX2 cold-start measurements | #19, #26 | CI amd64; **partial**: readiness probes only (D11 open until CX2b) |
| CX3 backup and restore drill | #23 (`01325ed`) | CI 14/14; the drill itself is development evidence only |
| CX4 PostgreSQL baseline on the 1M seed | #25 (`7c0820b`) | CI 14/14; numbers are development evidence only, no target |
| **T03P login polish** (O06 palette, logo slot, field behaviour, platform adapter, haptics) | #28 (`6e0390c`) | CI 7/7; Claude's acceptance tests untouched; mobile jest 118/118 on clean runs; NOT RUN: release-build performance, iOS, 200% font at 320 dp |
| **T05.1 to T05.3 organization context backend** (company, branch, outlet, financial year, grants, selection API) | #30 (`7b1a669`) | CI 14/14; core 282 passed; each safeguard broken on purpose and caught by a test |
| **T06.3 and T06.4 row-level security** | #31 (`66f3320`) | CI 14/14; core 295 passed; 13 leak tests as a real non-superuser role |
| Docs: briefs, login spec, ADR-61, decisions #41 to #70, ERP integration kit | #20, #21, #22, #24, #27 and this PR | Hygiene and Gitleaks green |

## 2. Running now
| Item | Agent | State |
|---|---|---|
| **CX5 tenancy routing and connection-budget spike** | Codex | In progress: worktree `cx5-tenancy-spike` has uncommitted files (routing, probe, run, tests); no PR yet. Finding already verified by Claude from Azure's own documentation: the burstable **B1ms tier in the cost plan allows 50 connections, 35 usable**, so connection budgeting is mandatory |
| **T05.4 mobile** (organization setup, context selection, no-access and revoked states) | Antigravity | Prompt given by Sathvik; builds against the merged backend |
| Codex queue after CX5 | Codex | CX2b, CX6, then T13a slice 1 (briefs on `main`) |
| T06.1 permission epochs and grants enforcement | Claude | Next to build |
| Device gate, Android release build | Claude and Antigravity | Approved to start (DECISIONS #69) |
| ERP integration kit | Sathvik | Messages ready to send to the Desktop ERP developer and Mama ([ERP-INTEGRATION-KIT.md](ERP-INTEGRATION-KIT.md)) |
| T24 costed plan | Claude | Prepared; discussed last (nothing billable) |

## 3. Ready to start
| Item | Agent | Needs | Estimate (build + review) | Acceptance |
|---|---|---|---|---|
| **CX5** tenancy routing and connection-budget spike | Codex | Nothing | 4 to 6 h + 1 h | [CX5.md](briefs/CX5.md): 15 tenants, exhaustion, routing denial, state-leak, PgBouncer matrix, memory |
| CX2b first-request timing on real endpoints (closes D11) | Codex | Nothing | 1.5 to 2.5 h + 0.5 h | [CX2B.md](briefs/CX2B.md) |
| CX6 workload controls in ai-sync | Codex | Nothing | 4 to 6 h + 1 h | [CX6.md](briefs/CX6.md), 9 rows |
| T13a.1 synchronization foundation, slice 1 | Codex | After CX5 and CX6 | 3 to 5 h + 1 h | [T13A.md](briefs/T13A.md) |
| **T05.1 to T05.3** backend slices (control plane, provisional schema, context API) | Antigravity (second session) or the next free slot | Sathvik's written "approved: T05"; Claude's tests first (2 to 3 h) | 2 to 4 h each + 1 h | [T05.md](briefs/T05.md), 20 rows. Touches only `services/core`, so it can run beside T03P |
| T24 plan review | Sathvik | The costed plan Claude presents | Decision | Plan, taxes and charges verified from Azure's own price data |

## 4. Dependency-blocked
| Item | Blocked by |
|---|---|
| Sync engine T13a and connector T13c | **Not built yet.** T13a is briefed and waits in Codex's queue (after CX5, CX2b, CX6); T13c (ours, runs next to the ERP) gets its brief after T13a slice 1. Real ERP data reaches the cloud only when the connector, the ERP's outbox or Change Tracking, and the mapping from the real schema all exist |
| T05.4 mobile screens | T03P merged; D12 module can be built, locked only after Mama confirms |
| T06.1 to T06.4 grants, per-tenant routing, RLS, leak tests | T05 and CX5 findings (Claude writes the RLS SQL and tests) |
| T07 to T11 reports, search, grid, aggregation, favourites | T06 accepted |
| T04G Google sign-in | Google brief questions Q1 to Q5, Q7, Q8; T05 |
| T12, T13b, T14 real ERP mapping, ingestion, control commands | The contract and schema from Mama and the Desktop ERP developer after billing development, then a formal reconciliation (#66) |
| T15 to T18 exports, admin, audit, BI | T08 and T10 |
| T19, T20 credits, model adapter | T06 accepted and Claude's briefs |
| T21 to T23 AI features | T20 |
| T24 activation, T25 to T26, T29 to T36 | Sathvik's approval of the presented plan; measured evidence on production-equivalent infrastructure; Mama's device matrix (D6) |

## 5. Estimates in hours (honest version)
| Work | Lower bound |
|---|---|
| T03P through review | 2 to 3 h wall-clock |
| CX5, CX6 (Codex, in sequence) | about 10 to 14 h of Codex time; CX2b adds 2 to 3 h |
| T05 as a whole | 4 slices of 2 to 4 h plus 2 to 3 h of Claude test writing and about 4 h of review; **about 1 to 1.5 working days wall-clock** with the backend slices in parallel |
| T06 as a whole | about 1 to 1.5 working days (Claude's RLS SQL and leak tests are the long pole) |
| M3 (T07 to T11) | several days; split into slices per task |
I will not promise "hours" for work whose acceptance is measured evidence (isolation, load, recovery); I will slice it so each slice is hours.

## 6. Critical path to the end of M2
1. Sathvik: approve Antigravity's T03P prompt and write "approved: T05".
2. T03P merged (Antigravity, about 2 to 3 h) in parallel with Claude's T05 tests (2 to 3 h) and CX5 (Codex, 4 to 6 h).
3. T05.1, T05.2, T05.3 (backend, parallel with T03P), then T05.4 (mobile).
4. T06.1 and T06.2 use the CX5 findings; Claude writes the RLS SQL and leak tests; T06.3 and T06.4 follow.
5. Mama: confirm D12, the password-reset route, the field-border contrast choice; send the ERP contract when ready (T12 does not block M2 or M3).
Everything else, including real ERP sync, waits behind that chain or behind Mama's contract.

## 7. Evidence labels and rules that stay
CI amd64 is the evidence for service and mobile tests; local runs are "development evidence only"; a check that did not run is NOT RUN. Claude reviews every PR with docs/briefs/REVIEW-CHECKLIST.md and merges under DECISIONS #49 (security-boundary, CI and spend changes need Sathvik). No purchase, no billable resource and no DNS change without Sathvik's approval of the presented plan.
