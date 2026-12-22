# ISOLUTIONSAI v3.6 specification: reconciliation audit against the Mobile repository

Written for: Sathvik (product owner), 21 Dec 2026. Read-only audit by Claude Opus 5.5. Nothing in the repository was changed.

Status words follow the specification's vocabulary: NOT STARTED, IN PROGRESS, IMPLEMENTED — UNVERIFIED, IMPLEMENTED — TESTED, ACCEPTED, BLOCKED, NOT APPLICABLE.

## Contents

1. Verified project and Git status
2. Documents located and inspected
3. Specification hierarchy and authority (proposal)
4. Product-boundary check
5. Conflict and compatibility matrix
6. Missing requirements and gaps
7. Engineering recommendations
8. Security and production-readiness implications
9. Owner decisions required
10. Recommended implementation sequence
11. Risks and dependencies
12. Evidence index

---

## 1. Verified project and Git status (checked 21 Dec 2026)

**Main checkout** (`~/Downloads/iSolutions-V1-Claude-Developer-Pack`)
- Branch: `docs/mobile-discovery-and-handoff`.
- HEAD: `89ce7af` (the 21 Dec checkpoint).
- Working tree is clean and in sync with origin.
- `origin/main`: `3c0c64f`.

**CI on the open PRs**

| PR | What it is | CI now | Compared with the checkpoint |
|---|---|---|---|
| #75 | Docs and handoff | 4 pass, 1 skipping | Was running |
| #76 | Report contract sync | 18 of 18 pass | Unchanged |
| #77 | T19 credit ledger | 18 of 18 pass | Compose was re-running |

On #77, the first Compose run had failed because the ai-sync worker was not healthy within 60 s. The re-run passed in 14 min 11 s, so that failure was a slow-runner flake, not a T19 defect.

**Open PRs:** 22 in total. The oldest are #29 and #42 (18 Dec). The M3 chain is 7 PRs deep (#66 → #67 → #68 → #69 → #71 → #76), and the M4 chain (#60 → #61 → #64 → #65 → #72 → #74) is 6 deep. Nothing from M3 or M4 is merged.

**This repository's actual role**
- The Expo mobile app (`apps/mobile`).
- Its cloud backend:
  - Django core: tenant control plane, reporting, billing;
  - FastAPI auth: the only token issuer (ADR-37);
  - FastAPI ai-sync: ERP ingestion and AI;
  - the .NET ERP connector.
- Shared contracts in `packages/contracts`.

So the backend already holds several capabilities that the v3.6 spec calls *shared ecosystem* services. See C-03.

## 2. Documents located and inspected

**Location:** `~/Desktop/ERP must docs /`. The folder name ends with a space. It contains four plain folders, not zip files, plus one uploaded file.

| Item | Count |
|---|---|
| All files | 506 |
| Unique text files | 191 (≈54,300 words) |
| PNG files (concept boards) | 15 |

**Duplication:**
- The *Complete Ecosystem Specification* folder contains every other folder byte-for-byte, with one exception: `V3_5_MANDATORY_AGENT_BOOTSTRAP.md` in the Starter Prompts folder.
- That bootstrap copy **lacks §16, the v3.6 teaching gate**, which `governance/AI_AGENT_ENGINEERING_CONTRACT.md` has.
- The uploaded AI credits document is byte-identical to `ISOLUTIONSAI_V3_6_SUPPLEMENT/COMMERCIAL/AI_CREDITS_REVENUE_AND_SUBSCRIPTION_BUSINESS_MODEL.md`.

**Packaging facts:**
- There is **no separate "Desktop ERP v3.6" package**. The Desktop specification is `Desktop_ERP_Complete_Architecture_Parallel_Development_v3_5` inside the Complete folder.
- The product specifications are labelled v3.4 or v3.5. "v3.6" is a *supplement* only: the commercial model, a visual reference library, a feature status register and integration notes.

**Read in full**
- v3.6 supplement:
  - manifest;
  - commercial model;
  - Mobile and Shared integration notes and feature indexes;
  - `README_AND_USAGE_RULES`;
  - `FEATURE_STATUS_REGISTER.csv`.
- Mobile product folder:
  - `SPECIFICATION`, `PRD`, `PRODUCT_DECISIONS_AND_OPEN_QUESTIONS`;
  - `core/` (HLD, LLD, contracts, model, product architecture, testing and deployment);
  - `planning/MILESTONE` and `planning/TASK_SLICES`;
  - all of `supporting/`;
  - quality profile, applicability, v3.5 manifest, continuation prompt.
- Governance:
  - quality gates, capacity/NFR, Rattle, security audit standard, decision governance;
  - the agent contract and the bootstrap.
- Shared:
  - master architecture, AI platform, identity, hosting and multi-tenancy, sync, reporting;
  - engineering decisions, commercial costing, NFR, security, scalability;
  - the ecosystem traceability matrix;
  - agent assignment.
- Other products: the Web ERP PRD and LLD, and the Desktop PRD.

**Read by headings and key sections only**
- Feature-by-feature teaching policy.
- DevOps (branch model section read in full).
- Observability, backup and DR (backup section read in full).
- The 85-item security checklist.

**Not read:**
- learning and teaching guides, guided chat handoffs, the data structures guide;
- Desktop, Web ERP and Website product folders beyond their PRDs;
- `REAL_WORLD_REFERENCES`;
- the PNG concept boards;
- the Web ERP and Website bootstrap prompts.

None of these govern the Mobile repository directly. Reading them is recommended before any Web ERP or Desktop work.

**Prompt-injection check:** the specification contains instructions addressed to agents (contracts, starter prompts). I treated them as requirements data. None asked for secrets, external calls or destructive actions.

## 3. Specification hierarchy and authority (proposal; owner to confirm)

| Rank | Source | Use |
|---|---|---|
| 1 | Explicit owner decisions: approved rows in `docs/DECISIONS.md` and direct owner answers (for example Mama's 21 Dec answers on export) | Binding |
| 2 | v3.6 items marked OWNER-DIRECTION or OWNER-DECISION: the five product boundaries, shared-first hosting, local-primary versus cloud-primary, limited included AI, the 15-task free tier | Binding. Where they contradict rank 1, the owner decides (see C-01). |
| 3 | Repository `PRD.md` and approved ADRs | Detailed V1 scope where v3.6 is silent. v3.6 Mobile documents are mostly generic templates. |
| 4 | v3.6 governance (quality gates, agent contract, security standard, capacity profile) | Process standard, adapted to the actual stack |
| 5 | v3.6 items marked BASELINE or PROPOSED, and template documents | Candidates only |
| 6 | Agent recommendations | Advisory |

Repository code and tests are the *implementation* truth. The specification is *requirements* authority, not proof that anything is implemented.

## 4. Product-boundary check

| Boundary (v3.6) | Repository evidence | Status |
|---|---|---|
| Mobile is a companion, not a full ERP clone | `PRD.md`: reporting companion; #04: no direct ERP writes; `apps/mobile` has login, context, shell and reports, with the AI tab a disabled placeholder (`apps/mobile/app/(tabs)/ai.tsx:114`) | Respected |
| No direct database access from clients | The mobile app calls REST APIs only; the ERP connector pushes outbound and is never publicly exposed (T13c) | Respected |
| Desktop + Cloud is local-primary, and cloud is an asynchronous projection | #04, `docs/DESKTOP-SYNC.md`, T13a–T14 (PRs #60–#74) | Respected; IMPLEMENTED — TESTED locally, not merged |
| Web ERP is cloud-primary and an independent product | Nothing in this repository; `apps/web` is not scaffolded (MD-11) | NOT APPLICABLE here. Open question C-04. |
| Web Reporting is a module of Web ERP, not a fifth product | MD-11 names "Web ERP / Web Reporting framework" | Respected. Keep the wording. |
| Website has no ERP workflows | NOT APPLICABLE to this repository | — |
| Shared services are reached through versioned contracts | `packages/contracts/openapi/v1.json` plus the contract checker (T02), and #76 fixes drift | Respected; contracts exist |

## 5. Conflict and compatibility matrix

Severity: Critical, High, Medium, Low. "Owner" means the owner's approval is needed.

| ID | Spec source (section) | Repository evidence | Impact | Severity | Recommended resolution | Owner |
|---|---|---|---|---|---|---|
| C-01 | Commercial §2–3: the Free tier is **15 completed eligible tasks**, recommended as a one-time allowance | `docs/DECISIONS.md:12` (#08: "Shared tenant credits, **20 trial**"); `docs/BILLING.md:10` ("Free trial targets ~10–12 mixed tasks"), `:14` ("Free 20 credits"); T19 test fixture grants 20 (`services/core/tests/test_billing.py`, `led`). The ledger code has no hard-coded 20. | Trial semantics differ: a **count of tasks** versus **weighted credits** | High | Owner confirms that 15 completed tasks replaces #08's 20 credits. Then implement a free-task counter, checked inside the same locked transaction as `reserve`, separate from credits. Credits stay the paid unit. | Yes |
| C-02 | `FEATURE_STATUS_REGISTER.csv`: "Mobile App — AI and proactive assistance — PROPOSED, not approved implementation scope" | `PRD.md:21-24`: F12 and AI-01/02/03 in the 17 Dec baseline; MD-01 still open (`docs/mobile-discovery/MOBILE_DECISION_REGISTER.md:7`) | T20–T22 might build features v3.6 classes as unapproved | High | Owner confirms AI-01, AI-02 and AI-03 are approved V1 (M6) scope, or defers them | Yes |
| C-03 | Master §3; Commercial §6–7 ("central commercial control plane… products must not implement independent billing logic"); Agent Assignment (Track E: shared ecosystem) | This repository already holds the sole token issuer (`services/auth`, ADR-37), the tenant control plane (ADR-61, #62), the credit ledger (#77), and `PRD.md:22` "AI experiences (**one API across four clients**)" | If Web ERP or Desktop later build their own identity or wallet, the spec is broken and wallets are duplicated. If this backend *is* the shared platform, it needs product and feature dimensions now. | **Critical** (architecture) | Owner designates this repository's auth, control plane, billing and AI gateway as the **Shared Ecosystem platform**, consumed by Web ERP, Desktop and Website through `packages/contracts`. Web ERP business modules stay in their own repository. | Yes |
| C-04 | Master §4: Web ERP cloud-primary; Web ERP PRD "full ERP modules", "not dependent on Desktop" | #04: the cloud holds read projections of Desktop data. This was the first mismatch in the 20 Dec audit, still unresolved. | Can one customer run Desktop and Web ERP on the **same books**? If yes, there are two authorities. | High | The owner states the rule. Recommendation: per company, the books live in exactly one place (Desktop-primary or Web-ERP-primary), never both. | Yes |
| C-05 | Mobile `planning/MILESTONE.md`: M0–M7 (M4 = reporting and barcode, M6 = AI) | `docs/TASKS.md`: M0–M8 (M3 reports, M4 sync, M5 export and BI, M6 AI and billing, M7 cloud, M8 pilot) | Agents and humans will mix the two numberings | Medium | Keep the repository numbering, because every PR, brief and close-out uses it, and add a single mapping table | Light approval |
| C-06 | Mobile PRD: notifications, approvals, selected business actions, lookups, attachments, activity; MOB-010 push and deep links; MOB-012 barcode | None of these is built. Open register items: MD-02 approvals (conflicts with #04), MD-06 barcode, MD-07 push, MD-14 attachments (`MOBILE_DECISION_REGISTER.md:8,12,13,20`) | Mobile V1 scope is unclear beyond reporting | Medium | Owner picks which of these are V1, using the existing MD items rather than new ones | Yes |
| C-07 | Reporting §6: large exports run as async jobs (job ID, status, cancel, expiry, secure download). Mama (21 Dec): R2 plus a "notification" when ready. | Export is not built (T15). Push is undecided (MD-07). No object storage yet (#48). | "Notification" needs a delivery channel | Medium | Start with an in-app job list and a status check that backs off and stops when the app is in the background. Add phone push after MD-07. The R2 bucket purchase is needed. | Yes (channel, R2 purchase) |
| C-08 | Capacity profile: launch scenario 100 concurrent sessions; growth scenario 1,000, as a test, not a promise | `docs/NFR-SLO.md:9` (N05 ladder 1/5/10/20/50) | The launch target is below the spec's scenario | Medium | T25 extends the local ladder to 100 (development evidence only). Test 1,000 only on staging once a budget is approved. Record it under the open T27 approval. | Yes (T27) |
| C-09 | Commercial §4D: allowance, top-up and promotional credit "separately identifiable"; §4B estimate then final settlement; §6 entitlement service; §8 usage by feature, product and user | PR #77: entry kinds identify grants, but **spending does not draw from buckets**; `commit` charges exactly the reserved amount (no partial settlement); no entitlement model; reservations have no product or feature field | Analytics, refunds and expiry by bucket are not possible yet | Medium | Add to slice 2 or T20: (a) product and feature on each reservation; (b) `settle(actual ≤ reserved)`; (c) an entitlement table. Bucket order and expiry are policy questions for the owner. | Bucket and expiry policy only |
| C-10 | Commercial §5: a credit is a commercial unit, not rupees or tokens; define its precision | Credits are integers (#77); `BILLING.md:14` "INR 0.50 per credit" is a hypothesis | Compatible | Low | Confirm whole-number credits | Light |
| C-11 | Mobile `planning/` standard: 7 statuses and 8 named planning files plus `docs/adr/` | `TASKS.md` uses Done, Implemented, Planned and "CI NOT RUN". Existing files: `EXECUTION-BOARD.md`, `PROGRESS.md`, `RELEASE-CHECKLIST.md`, `DECISIONS.md`; `docs/adr/` has 2 ADRs. | Vocabulary drift; the spec's MOB-001 says "do not duplicate existing work" | Low–Medium | Adopt the 7 statuses from now on. Add one index mapping each spec file name to the existing file; no duplicate files. | Yes (TASKS and PROGRESS are owner-controlled) |
| C-12 | Agent contract §16 and the teaching policy: a 12-section teaching report after **every** feature slice, recorded in `learning/CORE_CODE_WALKTHROUGH.md` | `docs/LEARNING.md` (221 lines), ADR-19 (plain English), `/engineering-mentor` | Adds about 20–30 min per slice. The file location differs. | Medium (process) | Put the 12-section report in each PR description and append a summary to `docs/LEARNING.md`; no new folder | Yes |
| C-13 | The Mobile `supporting/*.md` files are about 50-word templates ("Define scope…") | The repository has the concrete versions: `AI-HARNESS.md`, `MOBILE-ENGINEERING.md`, `mobile-discovery/*` | The spec cannot be the detailed authority for Mobile | Low | Hierarchy rank 3 (section 3) | Confirm the hierarchy |
| C-14 | The bootstrap lacks §16; packaging is labelled v3.4/v3.5/v3.6 | — | Agents could follow the older contract | Low | Treat `governance/AI_AGENT_ENGINEERING_CONTRACT.md` (with §16) as the authoritative version | Light |
| C-15 | DevOps §1: "short-lived task branches" | 22 open PRs; stacks 7 and 6 deep; the oldest is 3 days old | Merge conflicts grow and review gets harder; evidence goes stale | **High** (delivery) | Land the stacks bottom-up before opening new stacks (R1) | Owner merges |
| C-16 | Reporting: no vendor selected; evaluate Crystal, Telerik, DevExpress, Power BI with a proof of concept | Custom metadata-driven engine (`PRD.md`, #63; T07–T11). PDF location undecided (MD-04, MD-05); official copy versus copy undecided (MD-21). Mama: A4 and the user's selected printer. | Server-side PDF and Excel generation needs a library choice | Medium | Generate Excel and PDF on the server from the stored snapshot, so the output matches the screen exactly. Choose the library by ADR. Desktop official documents stay separate (MD-05). | ADR plus MD-21 |
| C-17 | Identity §2 and §6: evaluate OIDC; MFA policy; PKCE for public clients | ADR-37 custom issuer (approved); #53 Google sign-in with explicit linking, which matches spec §7 "never auto-merge" | Aligned. MFA policy is missing; PKCE will be needed for Google sign-in. | Low–Medium | Record that ADR-37 satisfies the identity-provider ADR. Ask the owner about MFA policy. | MFA only |
| C-18 | AI platform §2–3: retrieval pipeline, embeddings, vector store, LangGraph | `docs/AI-HARNESS.md:6`: deterministic tool allowlist over report APIs; no RAG | Compatible: the spec says "where justified" | Low | No vector store or LangGraph until a document question-answering feature is approved (R14) | No |
| C-19 | Commercial §7, Website: anonymous traffic needs a separate public quota | The shared gateway would host it | Future | Low | When the Website AI is approved, give it its own budget and never let it spend from a customer wallet | Later |
| C-20 | Security standard: a private, gitignored `AUDIT.md` | The repository is **public** | Audit findings must not be published | Low | Keep audit reports in `~/Documents/erp-handoff-private/` | No |

**Aligned, no action:**
- Tenant isolation: the spec requires an ADR, and ADR-61 (database per tenant) is approved under #62.
- Idempotent outbox and sync (T13).
- Deny-by-default authorization.
- Mobile caches that are not authoritative.
- AI never posts consequential actions (AI-03 stages only).
- Provider keys stay on the server.
- Reserve before spend, and no negative balances under concurrency (tested in #77).
- Failed tasks are not charged: `release` frees the hold.

## 6. Missing requirements and gaps (neither spec nor repository answers these)

1. **The 5 charts:** Mama said five are most important but did not name them.
2. **Free-tier eligibility:** per tenant or per user, the reset policy, and whether multi-step agent tasks count once.
3. **Mobile V1 workflows beyond reporting:** approvals, barcode, push, attachments (C-06).
4. **Export "notification" channel:** in-app or phone push (C-07).
5. **MFA policy** for admins and users.
6. **Recovery targets:** RTO and RPO numbers per data class (also part of T27).
7. **Entitlement schema:** which product or feature a plan unlocks, separate from ERP permissions (ECO-016).
8. **Credit buckets:** spending order, expiry and refunds (C-09).
9. **Data ownership when one customer uses both Desktop and Web ERP** (C-04).
10. **The "/ERP notice" skill** you mentioned. It is not among the skills available in this environment; I need its exact name and location.

## 7. Engineering recommendations

Business rules are untouched here; these are methods only. Each line states: what, why it fits this project, where it applies, the trade-off, **now or later**, and how to verify it.

| ID | Technique | Why it fits here | Where | Trade-off | When | Verify by |
|---|---|---|---|---|---|---|
| R1 | **Land the stacked PRs bottom-up (a merge train)** before starting new stacks | 22 open PRs, chains 6–7 deep; the spec requires short-lived branches | M3 #66→#76, M4 #60→#74 | Owner review time, about 30–45 min per chain at the PR level | **Now** | Open PR count falls; `main` CI green after each merge |
| R2 | **Shared-platform boundary behind versioned contracts**, extending the existing `packages/contracts` and the T02 checker | One auth, one wallet and one AI gateway for four products (spec §6 and §7) | auth, core control plane, billing, AI gateway | Contract changes need versioning discipline | **Now**, after C-03 | Contract tests fail on drift (proved in #76) |
| R3 | **Stay a modular monolith:** Django core plus the 2 FastAPI services already approved; no new services, Kafka, Kubernetes or Redis-as-truth | The spec itself forbids these without measured need; the workload is small | Whole backend | Less independent scaling, which is not needed yet | **Now** (as a standard) | Every new component has an ADR |
| R4 | **Product and feature dimensions on every reservation and usage row**, added before data exists | Spec §8 dashboards and margins; cheap now, a migration later | `billing_reservation` (T19 slice 2 or T20) | Two columns, one index | **Now** (with T20) | Test: usage report grouped by product and feature |
| R5 | **Free-task counter in the same locked transaction as `reserve`** | The 15-task rule must block *before* provider spend, under concurrency | `core/billing/ledger.py` | One extra query | **After the C-01 decision** | Test: 15 parallel tasks complete and the 16th is refused; a failed task is not counted |
| R6 | **Hard spend caps on the server** (per tenant and global, daily INR) checked before each provider call | Provider alerts are not caps (quality gates §7) | AI gateway (T20) | Can refuse legitimate work near the cap | **Now** (T20) | Test: the cap blocks the call; the provider mock receives no request |
| R7 | **Async export jobs on the existing Celery, with R2 and short-lived signed download links**, plus an in-app job list that backs off and stops in the background | Spec Reporting §6, Mama's choice, the quality gates' polling rules | T15 | One R2 bucket to manage | **Now** (T15, after the R2 purchase) | Tests: tenant B cannot download A's file; the link expires; the job can be cancelled |
| R8 | **Mutation testing as a standard for money, security and sync code** | It found 3 real test gaps in #77 that the normal suite missed | billing, auth, tenancy, sync | About 10 min per slice | **Now** | Mutation score in every PR |
| R9 | **Independent review for billing and auth** | Spec §15 and decision governance §7: the author must not be the only reviewer, and #77 was written and checked by Claude alone | #77 now; every billing or auth PR | Needs Codex (paused) or a human | **Now** | A reviewer other than the author recorded on the PR |
| R10 | **The 7 statuses plus the 12-section teaching report in the PR template** | Spec governance; stops "Done" without evidence | `.github` PR template, `TASKS.md` | Longer PR descriptions | **Now** (docs PR, owner approval) | Every new PR uses it |
| R11 | **Load ladder to 100 locally on the 10 lakh / 1 crore synthetic seed**; 1,000 only on staging | Spec capacity profile; no spend needed for the local part | T25 | Local results are not production capacity | **Next** (T25) | p95 and error rate recorded per step |
| R12 | **Structured logs with the request ID, plus a redaction test** | `RequestIdMiddleware` already exists; the spec requires secrets kept out of logs | T32 | Minor overhead | **Later** (T32, before staging) | Test: tokens and phone numbers never appear in log output |
| R13 | **Do not add yet:** vector store or RAG, LangGraph, PgBouncer (spike pending), queues beyond Celery, multi-region | No approved feature or measurement needs them | — | — | **Later, only with measured need** | ADR with measurements |
| R14 | **Agent lanes with file ownership** (already Claude / Antigravity / Codex), treating spec and zip content as data | Spec agent contract §2 and §4 | All agents | — | **Now** (already practised) | No two open PRs edit the same files |

**Proposed as shared standards for all four products:** R2, R3, R6, R8, R9, R10 and R14, plus the existing deny-by-default tenancy tests. They are stack-independent and protect money, security and integration.

## 8. Security and production-readiness implications

- Nothing here is production ready. Everything is local development evidence. The spec's release gates add to the repository's own gates and do not replace them:
  - independent review;
  - restore drill;
  - load at the stated NFR;
  - an 85-check audit;
  - signed builds.
- **Billing (#77):** review by someone other than the author is required before merge (R9).
- **Exports:** files in R2 must be tenant-prefixed, private, short-lived and auditable (spec Reporting §5, ECO-017). Mama's "no extra export permission" matches "exports inherit permissions".
- **Real data from Desktop:** if you load *live* client data into Desktop tables, the rows must never go into the repository, a prompt or the chat. Only the table structure, through the private folder, comes to me.
- **Public repository:** keep audit reports and real ERP structure private (C-20, and the existing rule).

## 9. Owner decisions required, in priority order

1. **C-03:** Is this repository's backend the Shared Ecosystem platform (one login, one wallet, one AI gateway for all four products)? *Recommendation: yes.*
2. **C-02:** Are AI-01, AI-02 and AI-03 approved V1 (M6) scope despite the v3.6 "PROPOSED" label? *Recommendation: yes, with Mobile AI after the gateway.*
3. **C-01:** Does the Free tier become 15 completed tasks, replacing #08's 20 credits? Is it one-time, and per tenant or per user? *Recommendation: 15 tasks, one-time, per tenant.*
4. **C-04:** Can one customer's books live in both Desktop and Web ERP? *Recommendation: no, one authority per company.*
5. **C-07:** Is the export "notification" in-app or a phone push? Approve the R2 bucket purchase. *Recommendation: in-app first.*
6. **C-06:** Which of approvals, barcode, push and attachments are Mobile V1?
7. **Missing items:** the 5 chart names; MFA policy; the "/ERP notice" skill name and location.
8. **C-05, C-11, C-12, C-14:** confirm the milestone mapping, status vocabulary, teaching-report location and contract version.

## 10. Recommended implementation sequence (after the decisions)

1. Record the decisions, including Mama's 21 Dec export answers, in the decisions PR (docs only).
2. Owner review and merge of the M3 and M4 stacks, bottom-up (R1).
3. Independent review of #77, then T19 slice 2 with product and feature dimensions, partial settlement and the free-task counter (R4, R5).
4. T15 Excel/PDF async export (R7), once R2 is purchased.
5. T20 AI gateway with spend caps (R6), then T21 and T22.
6. T25 load ladder to 100 (R11) and T32 observability (R12).
7. T12 real ERP mapping, when the Desktop tables and data structure arrive.

## 11. Risks and dependencies

- **The PR backlog is the critical path.** Every new PR on an unmerged stack raises conflict risk.
- **If C-03 is not decided before T20,** the AI gateway may be built mobile-specific and later need reshaping for Web ERP and Desktop.
- **The free-tier semantics (C-01) change the T19 data model.** Deciding late means a migration.
- **The spec is mostly templates for Mobile.** Its acceptance criteria are not measurable without the repository's own documents.
- **Codex is paused,** so independent review capacity is limited.
- **The R2 purchase** gates T15.
- **Real data** depends on Desktop table creation and the skill output.

## 12. Evidence index

- **Spec root:** `~/Desktop/ERP must docs /ISOLUTIONSAI_COMPLETE_ECOSYSTEM_SPECIFICATION_PARALLEL_ENGINEERING_v3_6_UPDATED/`
  - `ISOLUTIONSAI_V3_6_SUPPLEMENT/` (manifest; `COMMERCIAL/…BUSINESS_MODEL.md`; `VISUAL_FEATURE_REFERENCE_LIBRARY/FEATURE_STATUS_REGISTER.csv`)
  - `Mobile_App_Complete_Architecture_Parallel_Development_v3_5/` (SPECIFICATION, PRD, `core/`, `planning/`, `governance/`, `supporting/`, `SHARED/`)
  - `Web_ERP_…/PRD.md`, `Desktop_ERP_…/PRD.md`
- **Repository** (`docs/mobile-discovery-and-handoff` at `89ce7af`):
  - `docs/DECISIONS.md:8` (#04), `:12` (#08), `:84` (#53), `:93` (#62);
  - `docs/BILLING.md:2,10,12,14`;
  - `PRD.md:9-24`;
  - `docs/NFR-SLO.md:9`;
  - `docs/AI-HARNESS.md:4-6`;
  - `docs/mobile-discovery/MOBILE_DECISION_REGISTER.md:7-27`;
  - `docs/TASKS.md`;
  - `apps/mobile/app/(tabs)/ai.tsx:114`;
  - PR #77 (`services/core/core/billing/`).
- **CI:** `gh pr checks` for 75, 76 and 77 (21 Dec); the Compose re-run passed (run 50762922977).
