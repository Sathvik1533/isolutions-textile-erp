# v3.6 reconciliation pack (21 Dec 2026)

**Status:** documentation and proposals only. No source code, configuration, package, database, infrastructure or external service was changed for this pack. Nothing here is ACCEPTED until Sathvik approves it. The rows for `docs/DECISIONS.md` are applied only in the approved decisions PR.

| File | What it is | Status |
|---|---|---|
| [V3_6_RECONCILIATION_AUDIT.md](V3_6_RECONCILIATION_AUDIT.md) | The 12-section read-only audit, copied **verbatim** | Preserved. Its C-01 recommendation ("15 completed tasks, per tenant") has been **corrected by the owner**: see the decision register, OD-04. The audit itself is not edited. |
| [OWNER-DECISIONS-AND-CONFLICT-MATRIX.md](OWNER-DECISIONS-AND-CONFLICT-MATRIX.md) | Owner decision register, conflict matrix with file and line, proposed DECISIONS rows, `/erp-facts` answer, spec coverage | Proposed |
| [SHARED-PLATFORM-AND-IDENTITY-PROPOSAL.md](SHARED-PLATFORM-AND-IDENTITY-PROPOSAL.md) | Central platform, one-account identity, sessions, entitlements, APIs, sequences, threats, scenarios | Proposed |
| [AI-CREDITS-RECONCILIATION.md](AI-CREDITS-RECONCILIATION.md) | Global 15-credit rule, settlement rules, wallet ownership options, Website visitors, revenue and cost monitoring | Rule, Q-W1, Q-W2 and Q-L4 (conditional) approved; other settlement questions open |
| [ADR-PROPOSAL-DATA-AUTHORITY.md](ADR-PROPOSAL-DATA-AUTHORITY.md) | One write authority per company per deployment; Desktop and Web ERP coexistence | Direction approved; implementation not authorized |
| [T15-EXPORTS-R2-PLAN.md](T15-EXPORTS-R2-PLAN.md) | Exports, private R2, in-app notification, cost, tests, acceptance | Design approved (7 days, 5-minute links); account check pending; build not authorized |
| [T18-CHART-PROPOSAL.md](T18-CHART-PROPOSAL.md) | The five approved charts, data needs, open definitions | Charts approved; definitions open |

**Audit preservation evidence:**
- Source: the session scratchpad copy, 27,092 bytes, 272 lines, written 21 Dec 2026 at 16:18.
- Copy: `cmp` reports identical. SHA-256 for both is `ed58bbddf8a3462edd61394af7ae06e9a947e46407757757a5336d49ac90bf6f`.
- 13 level-2 headings: Contents plus sections 1 to 12.

## Status words used in this pack

NOT STARTED · IN PROGRESS · IMPLEMENTED — UNVERIFIED · IMPLEMENTED — TESTED · ACCEPTED · BLOCKED · NOT APPLICABLE.

"IMPLEMENTED — TESTED" means automated tests pass, locally or in CI. It is **not** ACCEPTED: acceptance needs review, a merge and, where relevant, a device gate. `docs/TASKS.md` still uses older words; aligning it is part of the decisions PR (audit C-11).

## Verified state (21 Dec 2026)

Repository: `Sathvik1533/isolutions-textile-erp`, the only repository in scope. Desktop ERP, Web ERP and Website have no repository here.

| Item | Evidence | Status |
|---|---|---|
| `main` | `origin/main` = `3c0c64f`; last merges #63, #56, #55 on 19 Dec | M0–M2 merged |
| This branch | `docs/mobile-discovery-and-handoff` (PR #75, ready, not draft) at `89ce7af` before this pack; CI 4 pass, 1 skipped | Docs only |
| Open PRs | 22 open: M3 stack #66–#71 and #76; M4 stack #60–#62, #64, #65, #72, #74; Mobile #70, #73; T19 #77; SB1 #57, #58; docs #59, #75, #29; CX6 #42 | **No review decision recorded on any of them** (`reviewDecision` empty) |
| T19 credit ledger | PR #77, CI 18 of 18 green; local 372 passed; 23 of 23 mutations caught | IMPLEMENTED — TESTED, not reviewed, not merged |
| M3 report contract fix | PR #76, CI 18 of 18 green | IMPLEMENTED — TESTED, not reviewed |
| Identity, sessions, epochs, revocation | `services/auth`, `services/core/core/identity` (merged in M1 and M2) | IMPLEMENTED — TESTED, merged; production acceptance NOT claimed |
| Entitlements, person account, AI gateway, exports, charts | — | NOT STARTED |
| Real Desktop ERP schema | Handoff not received; `/erp-facts` not run | BLOCKED (external) |

**Not verified:**
- the Cloudflare account state (only public pricing was read);
- whether R2 needs a payment method for the free tier;
- R2's public-access default;
- production behaviour of anything;
- load capacity at 100 or 1,000 clients (no performance test has been run; T25 is NOT STARTED).

## Risk and dependency matrix

| # | Issue | Severity | Product | Evidence | Depends on | Recommended action | Approval | Status |
|---|---|---|---|---|---|---|---|---|
| G-01 | 22 open PRs, none reviewed; two stacks of 7 PRs each (audit C-15) | **High** | Platform, Mobile | `gh pr list` above | Sathvik's review time | Review and merge bottom-up: #59 (decisions), then M3 (#66→#71, #76), then M4 (#60→…). Pause new feature PRs until the queue is under 10 | Sathvik (merge) | BLOCKED on review |
| G-02 | Wallet keyed by tenant vs owner rule "per central customer account" | **High** (money) | Platform | `core/billing` in #77; OD-04 | Q-W1, Q-W2 | Decided: OD-13 (W-3) and OD-14 (V1 1:1). Verified that #77 represents it for V1 (credits doc §5.1); attribution columns and control-plane eligibility still missing | — | Decided; gaps documented |
| G-03 | Old credit values still in repo docs (20 trial, weights) | Medium | Platform | `DECISIONS.md:12`, `BILLING.md:5,10,14` | Decisions PR | Apply D-1 | Sathvik | NOT STARTED |
| G-04 | No product entitlements anywhere | Medium (High once a second product exists) | Platform | grep finds no entitlement model | OD-01 proposal approval | Small control-plane module before Web ERP | Sathvik | NOT STARTED |
| G-05 | No person-level account (login is per tenant) | Medium | Platform | `AUTH-ARCHITECTURE.md:127`, #62, #65 | Q-I3 | Build when Web ERP or Google sign-in starts | Sathvik | NOT STARTED |
| G-06 | Single token audience `isolutions-core` | Medium | Platform | `AUTH-ARCHITECTURE.md:29` | Second product | One audience per product | Sathvik | NOT STARTED |
| G-07 | Exports would put client financials in a non-India region | Medium | Mobile, Platform | R2 has no India location (data-location page) | #48 privacy and vendor review | Review before the first real-data export; synthetic data until then | Sathvik | NOT STARTED |
| G-08 | Core has no background worker; T15 needs one | Low | Platform | `services/core/pyproject.toml` has no Celery | Q-T1 | Add a Celery worker to Core on the existing Valkey broker | Sathvik (dependency) | NOT STARTED |
| G-09 | Data-authority rule not yet an ADR | Medium (High when Web ERP starts) | Desktop, Web ERP | OD-05 | ADR approval | Approve the ADR proposal | Sathvik | Proposed |
| G-10 | T20–T23 planned as M6 work; scope of each needed clarifying | Low | Mobile | `TASKS.md:26–29`, OD-16, OD-20 | Q-D1 | Decided: T20 = contract only (OD-16); T21–T23 are V1 AI work (OD-20), each authorized separately | — | Decided |
| G-11 | Spec templates (about 70 files) carry no requirements | Low | All | §5 of the decision register | Spec author | Treat repository docs as the concrete version (audit C-13) | — | Recorded |
| G-12 | Pre-launch security audit (85 checks) not run against this repository | **High** before launch | All | Spec `governance/SECURITY_AUDIT_CHECKLIST_85.md` | Merged code | Separate task (below); results stored privately, because the repository is public (audit C-20) | Sathvik | NOT STARTED |
| G-14 | One repository holds the Mobile app and the only shared-platform implementation, plus `connector/` and an `apps/web` placeholder (policy OD-11 says one repository per application) | Medium (High when Web ERP starts) | All | Rows H-34 to H-39 | Web ERP start | Decided: transitional co-location (OD-18). Keep-vs-extract proposal before Web ERP. Folder-table recommendations await approval | Sathvik (folder table) | Decided in part |
| G-15 | An R2 subscription is a pay-as-you-go commitment with **no hard spending cap** (budget alerts are email only) | Medium | Platform | Cloudflare get-started, budget-alerts and spend-management pages (T15 plan §2) | Account check | Approve activation explicitly; create a budget alert; alert at 70% of the free allowance; weekly usage check during the pilot | Sathvik | Open |
| G-13 | No load evidence for 100 or 1,000 clients | High before launch | Platform | T25 not started | Synthetic seed | Run T25 locally; claim nothing until measured | — | NOT STARTED |

## Execution plan (dependency order; one integrator; no parallel product start)

1. **Sathvik (no code):**
   - do the R2 account check (T15 plan §2); look only, change nothing;
   - approve or adjust the folder-ownership recommendations;
   - approve the Communication Platform document scope;
   - answer Q-L1, Q-L2, Q-L3, Q-L5 and Q-L6 when convenient; they block nothing today.
2. **Decisions PR (Claude, docs only, about 45 minutes, after approval):**
   - apply D-1 to D-11 to `docs/DECISIONS.md`;
   - apply the BILLING.md, PRD.md, TASKS.md (T20 contract-only; T21–T23 V1 AI work per OD-20), STAGES.md and TECH-STACK.md (Web ERP React + Next.js) amendments;
   - move the ADR into `docs/adr/`;
   - align the status words;
   - optionally include the `apps/web` removal with its four doc fixes (H-35).
3. **Review queue (Sathvik):** #59 → M3 stack (#66–#71, #76) → M4 stack → #77. This is the critical path.
4. **T15 (Claude, about 1 to 1.5 days in three slices).** It needs M3 merged and your go-ahead on the R2 subscription and the dependencies:
   - slice 1: the export API on the existing `/snapshots/{id}/exports` contract, plus a local S3 stub;
   - slice 2: the real private R2 bucket, signed links, 7-day expiry and cleanup verification;
   - slice 3: the Mobile Exports list, print and the device gate.
5. **Later, each separately authorized:**
   - T20 AI gateway **contract only**;
   - entitlements module;
   - per-product audiences and the device list;
   - person and customer-account layer;
   - wallet attribution columns;
   - T18 charts (after the open definitions are answered);
   - Shared Communication Platform (after design approval);
   - T25 load test;
   - T32 monitoring;
   - the 85-check security audit (private report);
   - an independent penetration test before any public launch.

## Engineering recommendations: now vs later

| Recommendation | Why | Where | Trade-off | When | How to verify |
|---|---|---|---|---|---|
| Commit-before-deliver for AI tasks | Makes "charged exactly once per delivered result" true by construction | T20 gateway + `core/billing` | One transaction spans result storage and charge | With the gateway (later) | Crash-injection test |
| One customer account ↔ one tenant (V1 invariant) | Lets #77's per-tenant wallet satisfy the global rule with no rework | Control plane | Multi-tenant customers need a later move to account-level storage | **Now** (a decision only) | Registry constraint and a test when accounts exist |
| Entitlement check separate from RBAC, using an epoch cache | Purchases and expiry take effect in seconds; the token stays small | Core control plane | One cached lookup per request | Before the second product | Expiry test within 60 seconds |
| Per-product token audience | A stolen Mobile token cannot call Web ERP | auth service | Clients must request the right audience | With Web ERP | Cross-audience rejection test |
| Excel formula-injection escaping | Customer-controlled text runs as formulas when opened | T15 exporter | Cells starting with "=" show as text | **Now** (in T15) | Unit test with `=HYPERLINK` |
| Two-layer export cleanup (lifecycle rule + sweeper + alert) | Never leave financial files behind if one layer fails | R2 + Core | A little extra code | **Now** (in T15) | Object older than 8 days → alert test |
| No Redis, queues, microservices or LangGraph added | Nothing measured requires them; Valkey and Celery already cover background work | — | Revisit only with load evidence (T25) | Standing rule | Architecture review in each brief |

## Teaching note (simple first)

- **One wallet, many doors.** Think of the 15 free credits as one prepaid card kept at the bank, and the four products as four shops. Each shop asks the bank "can I take one?" and the bank answers while holding a lock. Two shops asking at the same moment for the last credit get "yes" and "no", never two "yes". That is why the balance must live on the server and never in an app.
- **Reserve, then settle.** It works like a hotel card hold: the platform holds one credit when the task starts, and turns the hold into a real charge only when a usable result is saved. If the task fails, the hold is let go.
- **One writer per company's books.** Two people writing the same cash book in two cities and "merging" at night always ends in an argument. So each company has exactly one place where its books are written, and other places only read copies.
