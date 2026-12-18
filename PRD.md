# Product requirements — iSolutions Textile ERP V1
Status: V1 design baseline requested by Sathvik, detailed release acceptance pending. 17 Dec 2026.
## Vision
A trusted, mobile-first textile operations and reporting companion for desktop ERP clients, supporting owners, accountants, supervisors, warehouse staff and authorized administrators. Deliver fast verified reports, secure live permissions and daily work automation; not an unbounded full ERP rewrite.
Success measures: report parity, successful sync and recovery, time-to-find reports, task time saved in Smart Entry, correction rates, AI cost/credit, trial conversion and renewal. Baselines measured in pilot, not promises.
## Core user journey
Login username/password → authorized company/branch/outlet/financial year (auto-select unique options) → shell/home → report library/favorites/recents → filters → mandatory Search → summary and grid → drill-down, export/share or contextual AI → logout. Same user may use multiple devices; current device logout only; password change/inactivation global revocation. 15-minute inactivity logout without warning.
## Feature portfolio (classes are organizational, not paywalls unless stated)
| ID | Class | Scope and acceptance |
|---|---|---|
| AUTH (unnumbered) | Essential | ERP credential verifier, JWT/session/permissions, company selector; invalid/no access/idle/revocation tested. Tokens and sessions are owned by the FastAPI auth service; Django verifies and authorizes ([AUTH-ARCHITECTURE](docs/AUTH-ARCHITECTURE.md), ADR-37) |
| F03 | Essential | Dynamic group/report manifests; authorized new definitions appear without app release; parity with desktop |
| F04 | Essential | Live permission/config updates, affected tab closure, workspace reselect, global revoke |
| F05 | Essential/advanced | Manual Search, filters, live result search, full dynamic grids, sorting/grouping/freezing/pagination/virtual scrolling; nested actual piece JSON and on-demand drill |
| F06 | Essential | Professional Excel/PDF/Print, authorized column/row selection, dynamic layout and paper defaults |
| Mobile printing (unnumbered) | Premium | Device-appropriate printing and approved printer models tested; no unverified printer compatibility claim |
| F07 | Essential | User/company favorites and last 10 recents, individual grid prefs, cross-device sync |
| F08 | Essential | Provider health, client admin monitoring permission gated, permanent audit history |
| F09 | Unique | WhatsApp/email manual and central modes, company-level settings and dynamic permissions; approval before send |
| F10 | Premium | Communication settings audit, independent outputs and permissions, snapshot rules |
| F11 | Premium/advanced | Deterministic summary cards, charts, comparison, dynamic group/drill and business metrics validated against source |
| F12 | AI premium | Exactly three common experiences below; trial, tenant credits; all deterministic paths remain available |
## AI experiences (one API across four clients)
AI-01 Speak to ERP: natural language/voice report discovery, filter presets, read-only queries; user confirms Search parameters. AI-02 Business Intelligence Assistant: evidence-backed explanation, comparisons, stock/outstanding context, charts, dynamic quality/design/colour/other configured grouping. AI-03 Smart Entry & Work Automation: voice/photo/manual 11-field structured entry; verified master matching, preview, correction, approval, versioned spreadsheet export; reminders/statements drafts with approved actions. No direct ERP posting. Desktop-only exception/reconciliation assistant candidate; second help/training candidate; neither expands common three, desktop implementation conditional on explicit scope signoff.
## Domain
Inward: Grey Purchase Inward, Finish Purchase Inward, Rec From Dyeing, Rec From Job, Cut-pack Detail, Opening Inward. Outward: Issue To Dyeing, Issue To Job, Cut-pack Issue Detail, Stock Adjustment. Dispatch: Grey Sales Detail, Finish Sales Detail, Piece Sales Detail. Sales: Grey Sales Bill, Finish Sales Bill, Piece Sales Bill. These are examples/catalogue seeds; actual names, IDs and SQL from Mama. Dynamic configuration, never hard-code report catalogue. Read docs/DOMAIN-REPORTING.md and all applicable confirmed Notion sections.
## Product nature: a metadata-driven dynamic reporting platform (Mama, 18 Dec 2026, DECISIONS #63)
V1 is a reusable, metadata-driven Dynamic Report Engine, not a collection of hardcoded textile reporting screens. Any synthetic textile schema used during development is a provisional data source for testing that engine, never the final Desktop ERP schema.
- Company, branch, outlet, financial year, report groups, report definitions, filters, columns, permissions, grouping, sorting, pagination, summaries, detail views and output capabilities stay dynamic and permission-controlled.
- Adding a supported report configuration needs no new React Native screen, React component or application release.
- Reports run only against approved, registered data sources with parameterized queries and server-side authorization. Dynamic reporting never means unrestricted SQL from mobile, web or AI.
- The versioned report manifest, live permissions, tenant isolation (ADR-61) and cross-platform synchronization requirements are preserved. The future Desktop ERP schema integrates through versioned mappings and stable API contracts.
- The real Desktop ERP schema, representative data and integration requirements arrive after the Desktop ERP billing implementation is complete; mobile development continues on provisional synthetic data meanwhile.

## Mobile-first UX
Four proposed tabs Home, Reports, AI Studio, More. Shared modules, lazy screens and contextual AI actions. Preserve approved desktop/web table structure later while mobile uses responsive rendering, not literal desktop layout. Mobile table schema/layout fixtures TEMP; desktop/web definitions canonical after supplied and mapped. See docs/UX-DESIGN.md.
## Scope boundaries
No unrestricted ERP writes, automatic SQL dialect conversion, full DB download, autonomous payment/transaction, sharding/Kubernetes, self-hosted LLM GPU, blanket unlimited AI, or new paid infrastructure without signoff. Scope depth follows confirmed Notion requirements, not earlier rough feature counts. Domain setup is required; purchase conditional. Existing desktop is being developed, integration designed alongside mock mobile work.


## Production mobile release requirements (V1 mandatory)
Supported real Android/iOS device and OS matrix, accessibility, offline/reconnect/error/permission states, release builds, secure cache, CI/CD, automated tests, measured load/security/AI evaluations, backups and recovery, operational monitoring and privacy/store compliance are functional release dependencies, not future nice-to-haves. Acceptance mapped to NFR-SLO and RELEASE-CHECKLIST. Primary brand I solutions.Aiii; isolutionsaiii.com primary corporate domain; isolutionsaiii.in redirect-only, no mobile APIs on .in. Pilot capacity measured; 99.9% is not guaranteed under budget. Actual desktop/web physical tables remain temporary/mapped later.
