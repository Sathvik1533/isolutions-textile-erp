# Mobile Screen Inventory

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. Labels: see [README](README.md).
> iOS/Android columns: "Code-compatible" means no platform-specific code blocks the screen; it is **not** device-verified. Android device evidence comes from DG1 on one Vivo V60E / Android 16 (docs/M2-CLOSEOUT.md). **No iOS device test has been run.**

| # | Screen | Route | Module | Purpose | UI status | Data source | API connectivity | Validation | Loading / empty / error | iOS | Android | Missing | Interaction pattern |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S1 | Login | `/` ([app/index.tsx](../../apps/mobile/app/index.tsx)) | Auth | Username + password sign-in, show/hide password, help link | Implemented and verified (tests; DG1 device pass) | Real | `POST /api/v1/auth/login` (FastAPI auth) | Required fields, server problem+json mapped (`mapAuthError`) | Yes / n.a. / yes (banner with support code) | Code-compatible, not device-tested | Device-tested (DG1) | Google sign-in (DECISIONS #53, near-term), password-reset route, logo (deferred #59) | Form, single primary action, haptic tick (#56) |
| S2 | Organization setup | `/org-setup` | Auth / tenant | Enter workspace code to identify the organization (DECISIONS #65) | **UI real, data mock** | `MockOrganizationResolver` ([mockOrgResolver.ts:14,33](../../apps/mobile/src/auth/orgSetup/mockOrgResolver.ts)) | **None**; resolver is local mock | Code format | Yes / n.a. / yes | Code-compatible | Code-compatible | Backend resolver endpoint; QR-based setup (proposed) | Single-field form |
| S3 | Context selection | `/context` ([app/context.tsx](../../apps/mobile/app/context.tsx)) | Org context | Company → Branch → Outlet → Financial Year, auto-select unique options | Implemented and verified | Real | `GET /api/v1/context/options`, `GET/PUT /api/v1/context` ([contextApi.ts:45,119,153](../../apps/mobile/src/context/contextApi.ts)) | Server validates selection; revoked context → 403 `CONTEXT_REVOKED` | Yes (skeleton) / yes / yes | Code-compatible | Device-tested (DG1) | Search inside long lists | Cascading pickers |
| S4 | No access | `/no-access` | Org context | Shown when the user has no authorized context | Implemented and verified (D5 retry fix #49) | Real (context status) | via context API | n.a. | Yes / n.a. / retry | Code-compatible | Device-tested | — | Message + Retry + Sign out |
| S5 | Tabs shell + context header | `(tabs)/_layout` | Shell | Auth/context gate, 4 tabs, `ContextHeaderBar` | Implemented and verified | Real | via context API; foreground re-check on AppState ([OrgContextProvider.tsx:62](../../apps/mobile/src/context/OrgContextProvider.tsx)) | n.a. | Skeleton / n.a. / error + Retry + Sign out | Code-compatible | Device-tested | Offline / sync indicator | Bottom tabs |
| S6 | Home | `(tabs)/index` | Dashboard | Shows signed-in profile and context; future KPIs | **Partially implemented** | Real (`/api/v1/me`, `apps/mobile/app/(tabs)/index.tsx:67`) | Yes | n.a. | Yes / yes / yes | Code-compatible | Device-tested | KPI cards, data freshness, quick actions (UX-DESIGN §3) | Scroll |
| S7 | Reports | `(tabs)/reports` | Reports | Report library, filters, Search, results | **UI-only placeholder**: static "No reports loaded" and "Report service unavailable" banners (`apps/mobile/app/(tabs)/reports.tsx:113-123`) | None | **None on main** (report APIs reported in open PRs T08–T11, not inspected) | — | Static states only | — | — | Entire dynamic report engine client: groups, favourites/recents, filters, Search, summary, grid, drill, outputs | — |
| S8 | AI Studio | `(tabs)/ai` | AI | Voice/text, BI assistant, Smart Entry | **UI-only placeholder**: "AI experiences not enabled" (`apps/mobile/app/(tabs)/ai.tsx:113-114`) | None | None | — | Static states only | — | — | Everything; scope conflict MD-01 | — |
| S9 | More | `(tabs)/more` | Settings | Organization, context status, change organization, switch context, sign out, sign out all devices | Implemented and verified | Real | `POST /api/v1/auth/logout`, `/logout-all` | n.a. | Busy states on sign-out | Code-compatible | Device-tested | Theme, language, notification and device-management settings; admin/billing (deferred, more.tsx:224-225) | List of actions |

## Classification summary

| Classification | Screens |
|---|---|
| Implemented and verified | S1 Login, S3 Context, S4 No access, S5 Shell, S9 More |
| Partially implemented | S6 Home |
| UI-only / mock | S2 Org setup (mock data), S7 Reports, S8 AI Studio |
| Planned / not implemented | Report runner, report result + drill, PDF viewer, notifications inbox, approvals, scanner, device/session list, settings detail |
| Blocked or broken | None found in code. S7 is blocked on report APIs reaching `main`; S2 is blocked on a backend resolver |
