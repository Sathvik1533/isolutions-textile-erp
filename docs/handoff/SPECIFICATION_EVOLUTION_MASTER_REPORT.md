# Specification Evolution Master Report (v3.6 → Post-v3.6 Owner Decisions & Live Repo Baseline)

- **Generated:** 2026-12-21 (Stage 1 Single-Pass Discovery & Reconciliation; revised post Stage 1 Audit)
- **Decision Status Standard (Strict):** `OWNER APPROVED` | `OWNER-DIRECTED` | `PROPOSED — PENDING APPROVAL` | `ASSUMPTION` | `RESEARCH REQUIRED` | `SUPERSEDED` | `UNRESOLVED` | `IMPLEMENTED — NEEDS VERIFICATION` | `VERIFIED IMPLEMENTATION`
- **Change Type Standard (Strict):** `ADDED` | `MODIFIED` | `REMOVED` | `SUPERSEDED` | `CLARIFIED` | `UNCHANGED` | `CONFLICTING` | `NOT YET IMPLEMENTED` | `UNVERIFIABLE FROM AVAILABLE SOURCES`
- **Production Mandate:** Developing the actual production product, not a temporary prototype or throwaway MVP. All slices follow production engineering standards and report both implementation verification levels and production-readiness gaps.

---

## 1. Complete Source Inventory & Accessibility Report

### 1.1 Accessible Git Clones & Linked Worktrees
| Workspace / Path | Branch | HEAD SHA | Uncommitted Changes | Status / Notes |
|---|---|---|---|---|
| `/Users/k.sathvik/Downloads/isolutions-textile-erp` | `feat/MR1-t09-t11-grid-tree-tabs` | `336e0f5078377170faebe605fec563dfa1762be8` | None (clean) | **Recommended Git Baseline** for `agent/antigravity-implementation` (`0` behind `origin/main` `3c0c64f`; includes PRs #70 & #73, 364/364 mobile tests). Local `main` is `b3f077fa3b35edd81454d4b84ce1c5771a56bc2c` (1 behind `origin/main`). Has NOT fetched PR branches `#74`/`#75`/`#76`/`#77`. |
| `/Users/k.sathvik/Downloads/iSolutions-V1-Claude-Developer-Pack` | `docs/mobile-discovery-and-handoff` (PR #75) | `89ce7af7734b50b84a7cdb61eb74d73b5893047f` | `M AGENTS.md` (+107), `M CLAUDE.md` (+1), `M HANDOFF.md` (+111), `?? docs/reconciliation/` (9 files, 156,419 B) | **Preserved untouched**; holds 21 Dec evening owner decisions & reconciliation pack; has fetched `#59`/`#74`/`#76`/`#77`. |
| `/Users/k.sathvik/Downloads/iSolutions-mobile-discovery-v2` | Detached HEAD | `13312715e158acc5a3c62d40c179a2736e6b222d` | `?? docs/mobile-discovery-v2/` (18 files, 138,763 B), `?? MOBILE_DISCOVERY_V2_COMPLETE.zip` (131,640 B) | **Preserved untouched**; 20 Dec mobile/desktop discovery audit. |
| `/Users/k.sathvik/Downloads/iSolutions-docs-worktree` | `docs/handoff-19dec-d` | `78385d5f503a2338502891cf3d543358b2af9c49` | None | Linked worktree (19 Dec checkpoint). |
| `/Users/k.sathvik/Downloads/iSolutions-tests-worktree` | `test/login-polish-spec` | `3cbdb3c299d9a9fd7b5657e02b8ac74a5eacabc6` | None | Linked worktree (T03P tests; behind 48). |
| `/Users/k.sathvik/cx1-aisync-alembic` | `feat/CX1-aisync-alembic` | `3a09d106a975296051bcc93038fa76939c260270` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx2-cold-start-baseline` | `feat/CX2-cold-start-baseline` | `39f684f86e819424113940ce93982cbae3cfa763` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx2-workload-status` | `feat/CX2-workload-status` | `3609fd13b9e3f99bbfc5f27a59b872dbea3b1136` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx2b-workload-timing` | `feat/CX2b-workload-timing` | `1de0d257c628403adcff848fab3b23063a3b57cb` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx3-local-backup-restore` | `feat/CX3-local-backup-restore` | `4656bc8ae62245154a65ee17e1149b41efd4fc7c` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx4-postgres-baseline` | `feat/CX4-postgres-baseline` | `04a22f1de6696d116ab7b2c5b6bdfea6f563b393` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx5-tenancy-spike` | `feat/CX5-tenancy-spike` | `59791e581283407f0f5fbd62ed72c9243f2c993f` | Preserved untouched | Codex linked worktree. |
| `/Users/k.sathvik/cx6-workload-controls` | `feat/CX6-workload-controls` | `d960d75d055e7e9fb2cd2cd062485279ebbc5048` | Preserved untouched | Codex linked worktree. |
| `/private/tmp/claude-501/s/433462317073/scratchpad/` | `handoff-t061` (`0fbed77`, PR #76), `t19` (`9514a7f`, PR #77), `m4` (`c9c7342`, PR #74), `dec77` (`b0010a5`, PR #59) | Open PR heads | Accessible (`AI-V1-STRATEGY.md` 33,226 B; `AI-V1-STRATEGY-v2.md` 39,813 B; `V3_6_RECONCILIATION_AUDIT.md` 27,092 B) | Secret files (`t13a.url`, `mssql.url`, `mssql.pw`) intentionally NOT read. |

### 1.2 Desktop `_UPDATED` Folders & Complete Downloads Archive/Document Inventory
- **Desktop `_UPDATED` Folders (`/Users/k.sathvik/Desktop/ERP must docs /` — logical `stat` sums excl. `.DS_Store` vs `du` block allocation):**
  - `ISOLUTIONSAI_COMPLETE_ECOSYSTEM_SPECIFICATION_PARALLEL_ENGINEERING_v3_6_UPDATED/`: **345 files, 11,038,686 B** (`du`: 12M)
  - `ISOLUTIONSAI_Mobile_App_Complete_Architecture_Parallel_Development_v3_6_UPDATED/`: **92 files, 10,523,812 B** (`du`: 124K)
  - `ISOLUTIONSAI_Shared_Ecosystem_Architecture_Parallel_Engineering_v3_6_UPDATED/`: **50 files, 10,480,598 B** (`du`: 24K)
  - `ISOLUTIONSAI_v3_6_STARTER_PROMPTS_AND_AGENT_CONTRACT_UPDATED/`: **19 files, 74,651 B** (`du`: 8.0K)

- **Downloads Archives & Spec Documents (`/Users/k.sathvik/Downloads/`):**

| Exact Path | Size (Bytes) | Type / Role |
|---|---:|---|
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_COMPLETE_ECOSYSTEM_SPECIFICATION_PARALLEL_ENGINEERING_v3_6.zip` | 401,556 | Original v3.6 complete ecosystem ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_COMPLETE_ECOSYSTEM_SPECIFICATION_PARALLEL_ENGINEERING_v3_6_UPDATED.zip` | 10,072,573 | Updated v3.6 complete ecosystem ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Mobile_App_Complete_Architecture_Parallel_Development_v3_6.zip` | 95,245 | Original v3.6 Mobile App ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Mobile_App_Complete_Architecture_Parallel_Development_v3_6_UPDATED.zip` | 9,748,968 | Updated v3.6 Mobile App ZIP (+ `ISOLUTIONSAI_V3_6_SUPPLEMENT`) |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Shared_Ecosystem_Architecture_Parallel_Engineering_v3_6.zip` | 62,554 | Original v3.6 Shared Ecosystem ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Shared_Ecosystem_Architecture_Parallel_Engineering_v3_6_UPDATED.zip` | 9,723,876 | Updated v3.6 Shared Ecosystem ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_v3_6_STARTER_PROMPTS_AND_AGENT_CONTRACT.zip` | 31,445 | Original v3.6 Starter Prompts & Contract ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_v3_6_STARTER_PROMPTS_AND_AGENT_CONTRACT_UPDATED.zip` | 40,076 | Updated v3.6 Starter Prompts & Contract ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Desktop_ERP_Complete_Architecture_Parallel_Development_v3_6.zip` | 96,263 | Original v3.6 Desktop ERP ZIP (out-of-scope product) |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Desktop_ERP_Complete_Architecture_Parallel_Development_v3_6_UPDATED.zip` | 9,750,226 | Updated v3.6 Desktop ERP ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Desktop_ERP_Complete_Architecture_Parallel_Development_v3_6_UPDATED (1).zip` | 9,750,226 | Duplicate download of Updated Desktop ERP ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Web_ERP_Complete_Architecture_Parallel_Development_v3_6.zip` | 95,742 | Original v3.6 Web ERP ZIP (out-of-scope product) |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Web_ERP_Complete_Architecture_Parallel_Development_v3_6_UPDATED.zip` | 9,749,291 | Updated v3.6 Web ERP ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Standalone_Website_Complete_Architecture_Parallel_Development_v3_6.zip` | 94,495 | Original v3.6 Standalone Website ZIP (out-of-scope product) |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Standalone_Website_Complete_Architecture_Parallel_Development_v3_6_UPDATED.zip` | 9,748,059 | Updated v3.6 Standalone Website ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Four_ChatGPT_Guided_Learning_Handoffs.zip` | 22,103 | Guided learning handoffs (4 products) |
| `/Users/k.sathvik/Downloads/ISOLUTIONS CONTINUED PRD.zip` | 1,759,925 | Mama continued PRD folders/images (DCP, AI, Account, Barcode MTM) |
| `/Users/k.sathvik/Downloads/PRD-Discovery.zip` | 80,751 | Desktop ERP PRD discovery package |
| `/Users/k.sathvik/Downloads/desktop-erp-specification-v0.3.zip` | 144,708 | Historical Desktop ERP spec v0.3 |
| `/Users/k.sathvik/Downloads/desktop-erp-specification-v0.3-with-addendum-0.4.zip` | 192,706 | Historical Desktop ERP spec v0.3 + addendum 0.4 |
| `/Users/k.sathvik/Downloads/chatgpt-upload-pack.zip` | 45,664 | Historical ChatGPT upload pack |
| `/Users/k.sathvik/Downloads/iSolutions-Critic-B1-Design.zip` | 443,507 | Historical B1 design critic archive |
| `/Users/k.sathvik/Downloads/iSolutions-Critic-B1-Design (1).zip` | 443,507 | Duplicate download of B1 design critic archive |
| `/Users/k.sathvik/Downloads/iSolutions-V1-Claude-Developer-Pack.zip` | 215,882 | Original Claude Developer Pack ZIP |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_SHARED_AI_PLATFORM_AND_CROSS_PRODUCT_FEATURE_SPECIFICATION_v1.md` | 32,272 | Canonical Shared AI Platform target-state spec v1.0 |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_v3_6_AI_CREDITS_REVENUE_AND_SUBSCRIPTION_BUSINESS_MODEL.md` | 18,409 | v3.6 AI Credits & Commercial Model (byte-identical to Supplement copy) |
| `/Users/k.sathvik/Downloads/ISOLUTIONSAI_Desktop_ERP_GUIDED_LEARNING_HANDOFF.md` | 12,746 | Desktop ERP guided learning handoff |
| `/Users/k.sathvik/Downloads/V1-ARCHITECTURE-LOCK-PACK-17DEC.md` | 46,277 | 17 Dec architecture lock pack (also in `reference/`) |
| `/Users/k.sathvik/Downloads/V1-FINAL-DECISION-PACKAGE-17DEC.md` | 61,233 | 17 Dec final decision package (also in `reference/`) |
| `/Users/k.sathvik/Downloads/DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md` | 22,264 | Draft Desktop ERP integration contract v1 |
| `/Users/k.sathvik/Downloads/HANDOFF-LITE.md` | 14,628 | Historical 16 Dec handoff |
| `/Users/k.sathvik/Downloads/RESUME-STATE.md` | 5,304 | Historical 16 Dec resume state |
| `/Users/k.sathvik/Downloads/06-ai-features-evaluation.md` | 50,254 | Historical 16 Dec AI features evaluation |
| `/Users/k.sathvik/Downloads/07-feature-readiness-gate.md` | 17,742 | Historical 16 Dec feature readiness gate |
| `/Users/k.sathvik/Downloads/10-notion-intake-and-v1-narrowing.md` | 15,252 | Historical 16 Dec Notion intake & V1 narrowing |
| `/Users/k.sathvik/Downloads/CHATGPT-CRITIC-MENTOR-PROMPT.md` | 16,078 | Critic mentor prompt |
| `/Users/k.sathvik/Downloads/CHATGPT-CRITIC-MENTOR-PROMPT (1).md` | 20,784 | Critic mentor prompt (updated copy) |
| `/Users/k.sathvik/Downloads/Building a Full-Stack Scalable Product Using Only Free AI Tools.md` | 7,462 | Reference guide |

- **Missing / Unverifiable Sources (Explicitly Reported):**
  - `ISOLUTIONSAI_Mobile_App_Production_Specification_v2.zip`: **NOT PRESENT** on disk in `/Users/k.sathvik/Downloads/` or `/Users/k.sathvik/Desktop/ERP must docs /` (`UNVERIFIABLE FROM AVAILABLE SOURCES` beyond what is preserved in `reference/` and `docs/`).
  - `~/Documents/erp-handoff-private/` (`HANDOFF-PRIVATE.md`): **NOT ACCESSED** (private folder outside approved workspace/Desktop spec paths).

---

## 2. Governing Source Hierarchy & Mobile App PRD Identification

| Rank | Governing Authority | Decision Status | Role in Conflict Resolution |
|---:|---|---|---|
| **1** | **Owner Explicit Decisions & Verbatim Policies:** `docs/DECISIONS.md` (#01–#73), PR #59 (#74, #75, #77), 21 Dec Owner Decisions (`OD-01`–`OD-20` in `docs/reconciliation/OWNER-DECISIONS-AND-CONFLICT-MATRIX.md`), Mama's 21 Dec rules (`OD-08`, `PC-02`), and `AGENTS.md` verbatim Shared Ecosystem & Global AI Credits blocks. | `OWNER APPROVED` / `OWNER-DIRECTED` | Binding. Overrides any conflicting older spec, template, or discovery recommendation. |
| **2** | **v3.6 Supplement Owner Directions:** `ISOLUTIONSAI_V3_6_SUPPLEMENT/` (`V3_6_SUPPLEMENT_MANIFEST.md`, `AI_CREDITS_REVENUE_AND_SUBSCRIPTION_BUSINESS_MODEL.md`, `FEATURE_STATUS_REGISTER.csv` `OWNER-DIRECTION` rows). | `OWNER-DIRECTED` | Binding ecosystem boundaries (4 independent apps, Web Reporting inside Web ERP, shared commercial control plane), except where superseded by Rank 1 (e.g., `OD-04` converts "15 tasks" into "15 credits, 1 completed task = 1 credit"). |
| **3** | **Authoritative Mobile App PRD & Concrete Repo Specs:** Root `PRD.md` (`7,180 B`) + `docs/AUTH-ARCHITECTURE.md` + `docs/DESIGN-SYSTEM.md` + `docs/MOBILE-ENGINEERING.md` + `docs/NFR-SLO.md` + `docs/AI-HARNESS.md` + `docs/DOMAIN-REPORTING.md` + `docs/reconciliation/*`. | `OWNER APPROVED` (repo baseline) / `PROPOSED — PENDING APPROVAL` (`docs/reconciliation/*`) | **Identification Note:** The v3.6 Mobile pack's `PRD.md` (`1,059 B`) and `supporting/*.md` (`~50` words each) are generic templates (`G-11` / `C-13`). The concrete Mobile App V1 PRD is root `PRD.md` + repo architecture docs, updated by `OD-01`–`OD-20`. |
| **4** | **v3.6 Governance & Engineering Standards:** `AI_AGENT_ENGINEERING_CONTRACT.md` (§16 teaching gate), `SECURITY_AUDIT_STANDARD.md`, `ux/PREMIUM_UX_STATES_AND_MOTION_SPEC.md`. | `OWNER-DIRECTED` (process) | Supersedes `V3_5_MANDATORY_AGENT_BOOTSTRAP.md` (which omits §16). Adapted to Expo/RN + Django/FastAPI. |
| **5** | **v3.6 Baseline / Proposals & AI Strategy Draft 2:** `AI-V1-STRATEGY-v2.md` (direction approved per `OD-20`), `ISOLUTIONSAI_SHARED_AI_PLATFORM_AND_CROSS_PRODUCT_FEATURE_SPECIFICATION_v1.md`. | `PROPOSED — PENDING APPROVAL` | Target architecture and evaluation rules; exact feature metrics/templates require Category D sign-off before live launch. |
| **6** | **Unresolved Owner / Cross-Team Questions:** `OPEN_OWNER_DECISIONS_REGISTER.md` (Category D). | `UNRESOLVED` / `RESEARCH REQUIRED` | Never assumed or hardcoded; isolated per dependent capability. |

---

## 3. Unified Specification Evolution Matrix (v3.6 → Post-v3.6 → Live Repo Baseline)
*(Decision Status and Change Type are strictly separated in dedicated columns.)*

| Topic / Spec Artifact | Decision Status | Change Type | Evolution Summary & Governing Source |
|---|---|---|---|
| **Mobile App PRD (`PRD.md` repo vs `Mobile_App_v3_6/PRD.md`)** | `OWNER APPROVED` | `CLARIFIED` | Root `PRD.md` (`7,180 B`) + repo `docs/*` supersede the generic 15-line v3.6 Mobile `PRD.md` template (`1,059 B`) and ~70 empty `supporting/*.md` templates (`G-11`/`C-13`). |
| **Mobile AI V1 Scope (`OD-20` vs `FEATURE_STATUS_REGISTER.csv`, `MD-01`, `OD-03`)** | `OWNER-DIRECTED` (direction; templates/targets `PROPOSED — PENDING APPROVAL`) | `SUPERSEDED` (replaces `OD-03`/`MD-01`) & `ADDED` | `OD-03` withdrawn 21 Dec. AI (`ASK`, `EXPLAIN`, `CAPTURE`) + 3 non-AI free helpers (`REMEMBER`, `WATCH`, `AUTOMATE`) are **IN V1** across all 4 apps (`AI-V1-STRATEGY-v2.md`). `T20` alone is contract-only (`OD-16`). |
| **Global AI Credits (`OD-04`, `OD-12`–`OD-15` vs `DECISIONS #08`, `BILLING.md`, `AI_CREDITS...v3_6`)** | `OWNER APPROVED` | `MODIFIED` & `SUPERSEDED` | **15 one-time lifetime free credits** per central customer account across all 4 apps (`W-3`, V1 `1 account = 1 tenant`). **1 completed usable task = 1 credit**. Replaces 20-credit/weighted (`1/2/3`) text in `#08`/`BILLING.md` and "15 tasks" wording in v3.6 Commercial. |
| **Shared AI Platform Spec (`SHARED_AI_PLATFORM...v1.md` & `docs/AI-HARNESS.md`)** | `PROPOSED — PENDING APPROVAL` | `CLARIFIED` | Target shared gateway, 5-check order, deterministic tools, zero raw SQL, LangGraph deferred unless justified (`H-30`). |
| **Central Shared Platform & Repo Arrangement (`OD-01`, `OD-02`, `OD-11`, `OD-18`)** | `OWNER APPROVED` | `CLARIFIED` | Transitional co-location in `isolutions-textile-erp`; Mobile does NOT own shared platform; Web ERP gets its own Next.js repo (`apps/web/` never scaffolded); `connector/` belongs to Desktop ERP. |
| **Data Authority (`OD-05`, `ADR-PROPOSAL-DATA-AUTHORITY.md` vs `DECISIONS #04`)** | `OWNER-DIRECTED` (impl `NOT YET IMPLEMENTED`) | `ADDED` | One authoritative writer per company per deployment (`desktop_local`, `desktop_connected`, `cloud`). Mobile remains read-only + staged drafts + Excel export (`#04`). |
| **17 Dec Lock Docs (`V1-ARCHITECTURE-LOCK-PACK`, `V1-FINAL-DECISION-PACKAGE`, `DESKTOP-ERP-INTEGRATION-CONTRACT-V1`)** | `OWNER APPROVED` (partially `SUPERSEDED`) | `MODIFIED` | Core auth/tenancy/contract rules preserved (`AUTH-ARCHITECTURE.md` ADR-37, ADR-61), while AI/credit/Supabase-dev rules are updated by `#74` (Supabase Mumbai for dev only) and `OD-01`–`OD-20`. |
| **Mobile Discovery v1 & v2 (`docs/mobile-discovery*`)** | `IMPLEMENTED — NEEDS VERIFICATION` (audit evidence) | `CONFLICTING` (resolved by `OD-20`) | Accurately inventories `3c0c64f` & MR1 `336e0f5` (`03` & `11`), while `MD-01` deferral recommendation is `SUPERSEDED` by `OD-20`. |
| **BI Charts (`PC-02` / `T18-CHART-PROPOSAL.md`)** | `OWNER APPROVED` (formulas `UNRESOLVED`) | `ADDED` | 5 approved charts (Sales trend, Receivables ageing, Stock by quality, Fabric pending at dyeing/job houses, Agent-wise sales). Deterministic totals only. |
| **Exports & Printing (`OD-06`–`OD-08`, `OD-17`, `T15-EXPORTS-R2-PLAN.md`)** | `OWNER APPROVED` (R2 purchase `UNRESOLVED`) | `ADDED` / `CLARIFIED` | Visible columns only, snapshot parity, A4 user-chosen printer, private R2 (7-day retention, 5-min signed links, formula-injection escaping, in-app Exports list, no push). |
| **Shared Communication Platform (`OD-19`, `SHARED-COMMUNICATION-PLATFORM-PROPOSAL.md`)** | `PROPOSED — PENDING APPROVAL` | `ADDED` | Central official WhatsApp Cloud API + Email; separate from AI credits & invoice posting; Mobile keeps `F09` manual share without provider SDKs. |
| **Mobile UI/UX & OS Parity (`DECISIONS #58`, `#71`, `#72`, `DESIGN-SYSTEM.md`)** | `OWNER APPROVED` | `UNCHANGED` / `CLARIFIED` | Dedicated UI/UX workstream post-integration (`#72`); Android gates first then iOS (`#71`); 80% shared tokens + 20% `PlatformAdapter` (`#58`). |
| **Missing v2 Spec (`ISOLUTIONSAI_Mobile_App_Production_Specification_v2.zip`)** | `UNRESOLVED` | `UNVERIFIABLE FROM AVAILABLE SOURCES` | Archive absent on disk in Downloads and Desktop. |

---

## 4. Current Mobile App Implementation Status (Baseline `336e0f5`)

- **Android & iOS Shared Codebase (`apps/mobile/`):** Expo SDK 58 / RN 0.88.2 / TS 5.9.3 strict.
- **`VERIFIED IMPLEMENTATION` (on synthetic data, mocked HTTP in unit tests):** Login/logout/logout-all (`textContentType` & `keyboardDismissMode` wired), single-flight refresh & 15-min idle `AUTH_SESSION_EXPIRED` handling, SecureStore tokens, Company->Branch->Outlet->FY cascade + epoch recheck, No-Access screen, Theme switcher, Haptics, MR1 Reports UI (catalogue, search, filter rows, virtualized grid, group tree/drill, open tabs, favourites, recents — 364/364 Jest tests pass).
- **`IMPLEMENTED — NEEDS VERIFICATION`:** Android DG1 release gate passed partially on Vivo V60E (D5/D6 re-run, D9 200% font@320dp, D12 10-cycle memory, TalkBack, airplane mode remain `NOT RUN`). `deviceLabel` omitted on `app/index.tsx` login call. `getReportsTransportMode()` defaults to `live` in release builds before M3 backend PRs merge. `packages/contracts/openapi/v1.json` on `336e0f5` is stale relative to PRs `#76` and `#77`.
- **`NOT YET IMPLEMENTED`:** iOS EAS profiles & iOS device/simulator verification; `safeAreaBottomClearance` & hardware-back / `edgeSwipeBack` across screens; `apiClient.ts` caller `AbortSignal` composition; redacted diagnostic logger; app-switcher solid privacy mask; screen error boundaries; offline/network resilience & session-scoped cache purge; `T18` 5 charts UI; `T15` Exports list, A4 print UI & `BUG-T09-2` fix; Mobile AI V1 (`ASK`, `EXPLAIN`, `CAPTURE`, `REMEMBER`, `WATCH`, `AUTOMATE`); device-sessions list/revoke UI; production UI/UX workstream (`#72`); real ERP login/data (`T12`).
