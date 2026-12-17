# V1 decisions and unresolved items
Design baseline locked for local development by user request. Current decisions supersede older reference proposals. No production signoff/purchase.
| ADR | Direction | Status |
|---|---|---|
| 01 | Hybrid SQL Server local authority, Azure PG managed read model/app data; desktop sync .NET worker with outbox/CT | Design locked; site tests required |
| 02 | Azure VM + Docker Compose, 5000 INR/month pilot target; local first; Supabase review at 20 clients | Design locked, quote pending |
| 03 | Django/DRF auth/reporting/billing; FastAPI AI/sync; Redis/Celery | Design locked, versions pending |
| 04 | Bidirectional by ownership; no direct ERP business writes; Smart Entry staging/Excel only | Design locked, future write contract disabled |
| 05 | TEMP business schema and UI tables; replace through actual desktop/web mapping/manifest/adapters | Mandatory user instruction |
| 06 | Dynamic report config, stable manual Search, nested JSON grouping/drill; deterministic totals | Design locked, Mama requirements preserved |
| 07 | Three core shared AI features, extra desktop exception assistant candidate | Core design locked; desktop exact scope pending |
| 08 | Shared tenant credits, 20 trial, weighted plans; prices provisional | Model approved direction, economics pending |
| 09 | Strict token/session revocation, 15-minute idle, backend permissions | Requirement locked; offline lease/verification unresolved |
| 10 | Standard portable PostgreSQL, no SQLGlot, no raw SQL by AI | Design locked |
| 11 | Primary isolutionsaiii.com; secondary isolutionsaiii.in redirect-only, Hostinger registrar, shared API on .com | User confirmed registration/strategy; DNS and hosting/email status pending |
| 12 | Progressive disclosure 4 tab mobile shell, proposed navy/teal | Proposed UX, Mama palette signoff pending |
## Open decisions — stop affected task, not independent local work
| ID | Owner | Due | Evidence/choice |
|---|---|---|---|
| O01 | Mama/desktop developer | before M4 | Actual source/web table definitions, stable keys, relationships, data mapping, SQL/INI and permissions; signed contract |
| O02 | Desktop developer | before real auth | Existing C# password verification, source version/edition and outage policy (strict default), source session/revocation events |
| O03 | Mama/Sathvik | before real auth | Offline authorization lease (30 min proposed strict default), cache policy and sync SLA |
| O04 | Mama/desktop dev | M3/M4 | Currency/units rounding, posted vs draft visibility, cancellations, golden reports |
| O05 | Mama | before M6 Smart Entry | Actual notebook/photo/11-field template, supported languages/units, approval roles and correction policy |
| O06 | Mama | before UI completion | Final palette/logo/typography, responsive layout/signoff, printer models and paper sizes |
| O07 | Sathvik | before M7 | Azure quote incl tax, free eligibility, capacity, backups/RPO/RTO; provider benchmark if considering alternatives |
| O08 | Mama/Sathvik | before billing | Final price, weights, expiry/top-ups/refunds, base fee/AMC, billing rules, cost limits, central communication budget |
| O09 | Mama | before desktop AI | Exact additional 1–2 desktop AI capabilities and capacity; no feature invention |
| O10 | Sathvik/Mama | before go-live | Domain redirect verification (registered domains confirmed), company account control/renewals, signing/store accounts, vendor privacy/legal, support/incident owner, launch date |
| O11 | Sathvik | M0 | Version pins/tool licences, team capacity, authoritative feature register IDs incl any missing F01/F02; existing F03–F12 names preserved |
| O12 | Mama | M3 | Remaining Notion pending UX (return to filters, delayed response safeguard); proposed discard stale responses |
No hidden backlog: older contract verification and open questions are retained in reference/ for relevant milestones. Convert them into tracked tests before integration; don't treat older self-hosted DB proposals as active. Any new decision requires dated ADR, rationale, impacted files and approval.


## Revision 1.1 decisions
| ADR | Direction | Status |
|---|---|---|
| 13 | Mobile production NFR-SLO, CI/CD, device test, privacy/security, backup/alerts, signed release gates | Mandatory design; all results NOT RUN |
| 14 | GitHub Actions + EAS Build/Submit/Update, Jest/RNTL/Maestro, Azure Monitor/OpenTelemetry/Sentry, MASVS/ASVS and k6/Locust | Specific candidate tools, verify compatibility/fees M0 |
| 15 | I solutions.Aiii canonical .com and redirect-only separate .in; preserve DNS mail; Hostinger/MilesWeb VPS not confirmed | Confirmed domain strategy, operational task pending |
| 16 | 99.5% pilot candidate SLO; 99.9% GA objective only with capacity/HA review; proposed RPO/RTO | Requires stakeholder approval and measured evidence |
O13: Sathvik/Mama approve supported OS/device matrix, SLOs, recovery/retention and pilot workload before implementation sizing. O14: legal/store/billing and AI provider terms/data handling approval before release. O15: verify DNS redirect only after primary site HTTPS and approval; no transfer, no unnecessary nameserver changes. O16: quote extra CI/EAS/monitoring/backup and operational staffing; no claim 5k covers all. Archive older example domain decisions superseded.


## M0 engineering-foundation decisions (17 Dec 2026, Sathvik)
| ADR | Direction | Status |
|---|---|---|
| 17 | Repo + CI foundation pulled into M0 (previously T01/T28 in M1) by Sathvik's M0 instruction. Separate `.git` at project root — the parent home-folder repo must never be used or pushed. GitHub repo `Sathvik1533/isolutions-textile-erp`. Visibility: Sathvik chose **public** so `main` protection works on the free plan; final confirmation pending after content-exposure review (pricing, costs, Notion requirements). | Approved direction; visibility confirmation pending |
| 18 | Engineering-mentor and related skills are **personal, project-independent** Claude skills (`~/.claude/skills`), superseding the earlier project-level `.claude/skills/engineering-mentor` request. Portable equivalent for Codex: [ENGINEERING-WORKFLOWS.md](ENGINEERING-WORKFLOWS.md) + AGENTS.md. Revised the same day after the plugin inventory: only project-specific gaps are custom skills (10); review, feature, debug, security, architecture and performance workflows use native plugins/built-ins (see [AGENT-TOOLKIT.md](AGENT-TOOLKIT.md)), so the earlier `/review-code` and `/security-audit` renames are not needed. | Approved |
| 19 | Teaching language: simple plain English (latest instruction supersedes the earlier Hinglish teaching preference). Business questions to Mama stay concise Hinglish. | Approved |
| 20 | WhatsApp media/communication extension (demo/tutorial videos, authorized media, existing PDF/Excel sharing) — see [adr/0020-whatsapp-media-extension.md](adr/0020-whatsapp-media-extension.md). Belongs to M5 (F09/F10). Not implemented in M0. | **Proposed** — needs Mama approval + cost review |
| 21 | Frontend: Premium Frontend Upgrade Toolkit is a reference/tool directory, not an install list. Mobile: RN/Expo native components only; web: Tailwind + shadcn/ui + Lucide + Motion where justified. Minimum compatible toolchain chosen per milestone. | Approved direction; versions pinned at scaffold |
| 22 | GitHub MCP token fails (`Bad credentials`); GitHub operations use the authenticated `gh` CLI until the MCP token is renewed. | Recorded limitation |
| 23 | CI checks for apps/services are path-filtered and **skip** (never fake-pass) until the code exists. Deploy workflow exists but is double-gated (`DEPLOY_ENABLED` variable + protected environment) and contains no deploy steps. | Approved |
| 24 | Agent toolkit installed on Sathvik's explicit instruction, official marketplace routes only, hook scripts read first: user scope — learning/review/setup/feature-dev/commit-commands/plugin-dev; project scope (this repo only) — learning-output-style, understand-anything, security-guidance, playwright, ponytail, ecc. ECC hooks disabled (`hooks_enabled=false`). Duplicate official context7 skipped. Cautions and usage playbook: [AGENT-TOOLKIT.md](AGENT-TOOLKIT.md). | Approved |
| 25 | API: REST primary (DRF + FastAPI, `/api/v1`). Selective WebSocket only for live permission changes, deactivation, session revocation and operational status, with reconnect backoff, heartbeat, per-tenant connection limits, authenticated handshake and event reconciliation; polling fallback evaluated first for simpler cases. Server permission checks remain authoritative; events only trigger refresh. GraphQL deferred until a demonstrated need. No extra infrastructure for sophistication. | Approved direction; implement with T06/F04 (M2) |
| 26 | Session discipline: one bounded task per session; start/end workflows = extended `/resume-development` and `/session-handoff` (Codex: ENGINEERING-WORKFLOWS §13–14). Memory aids: Claude-Mem 17.13.0 (project scope, local SQLite in `~/.claude-mem`, telemetry disabled before first run, no cloud sync), graphify 0.9.110 (local tree-sitter for code; `.graphifyignore` excludes secrets/backups), EGM for design reviews and drift. All three are supplementary; GitHub/source/decisions/tests are authoritative. | Approved |
| 27 | Domains unchanged (ADR-11/15, DOMAIN-DNS.md): isolutionsaiii.com primary; .in redirect-only; proposed erp./api./staging.isolutionsaiii.com. Local development now; staging only when remote integration/acceptance testing needs it; production domains after release gates. Verify registrar/DNS/hosting before any record change; never remove mail records or switch nameservers unnecessarily; no purchases without approval. | Reconfirmed |
| 28 | Efficiency policy: minimum sufficient implementation; ponytail Full for routine work, Lite for critical work, Ultra only for test-guarded simplification, Off for deep explanation/mentoring; project rules override ponytail; one risk-matched review per change; deliberate shortcuts marked `shortcut:` and tracked in TECH-DEBT.md, reviewed per milestone; per-task measurement of tokens, defects and rework. | Approved |
| 29 | S0/T00.2 version-pin proposal revision 2 ([VERSION-PINS.md](VERSION-PINS.md)): Python 3.13, Node 24 LTS (tooling only), PostgreSQL 17, Expo SDK 58 via `expo install`. O11 stays **open until Sathvik approves D1–D8**. | D1–D7 approved 17 Dec 2026 (D6 pending Mama, non-blocking); D8 awaiting confirmation |
| 30 | **Poetry replaces uv** for Python projects: `pyproject.toml` + `poetry.lock`, independent environment per service (Django, FastAPI), in-project `.venv`, system Python untouched, no shared Python imports between services. CI updated (`python.yml`). Poetry 2.5.1 pinned. Supersedes the uv mention in earlier drafts. | Approved (Sathvik) |
| 31 | **Django 6.1.4 recommended** after the compatibility spike (tests/spikes/django-compat): 12/12 (now 14/14 after review) on 6.1.4 and 5.2.20, also with deprecation warnings as errors. Declared support (simplejwt: Django ≤5.2) is recorded separately from local verification. Adoption requires Sathvik's explicit acceptance of risks R1–R5. Fallback Django 5.2 LTS; future Django 6.2 LTS. | Approved 17 Dec 2026 (Sathvik): R1–R5 accepted with mitigations; 5.2 LTS verified fallback |
| 32 | Django/FastAPI separation preserved: Django owns authentication, authorization, reporting, billing and authoritative business rules; FastAPI owns approved AI, asynchronous and specialized sync workloads. Integration only via versioned authenticated HTTP contracts, background jobs and defined database/migration ownership (ADR-03, SERVICE-INTEGRATION.md). | Reconfirmed |
| 33 | Node.js is development/build tooling for Expo/Metro/web/tests, not an ERP backend. React Native, Expo, React and TypeScript remain the mobile stack (Expo SDK 58, Expo-managed package versions). | Reconfirmed |
| 34 | PostgreSQL 17 baseline retained. Valkey 9.2 **conditionally approved**: final only when the T01 Celery check passes (task, retry/backoff, ETA, acknowledgement, worker recovery, broker restart, duplicate-processing safety). | Conditional |
| 35 | Naming model clarified in [STAGES.md](../STAGES.md#execution-model-and-naming-revision-12): Stage = Milestone ladder; Feature (AUTH, F03–F12, AI-01..03); Task (T00–T36); Session (`<TaskID>.<n>`); PR (task ID in branch/title). Existing feature and task IDs preserved; chat labels S0–S10 retired. | Approved (Sathvik) |
| 36 | Live mobile preview workflow (`/mobile-preview` + MOBILE-ENGINEERING "Live preview"): Expo Go first, development build when native code requires it, one long-lived Metro pane, LAN API URL for physical devices, synthetic data only, no emulator installs/tunnels/paid builds without approval, visual verification only after inspecting the render. Implemented in T03. | Approved (Sathvik) |
