# Mobile Architecture Audit

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. Labels: see [README](README.md).

## 1. Folder structure (Existing)

```
apps/mobile/
  app/                      Expo Router routes (screens)
    _layout.tsx             Provider tree + root Stack
    index.tsx               Login (782 lines)
    org-setup.tsx           Workspace code entry
    context.tsx             Company → Branch → Outlet → Financial Year selection
    no-access.tsx           No authorized context
    (tabs)/_layout.tsx      Auth + context gate, 4 bottom tabs, context header
    (tabs)/index.tsx        Home
    (tabs)/reports.tsx      Reports (placeholder)
    (tabs)/ai.tsx           AI Studio (placeholder)
    (tabs)/more.tsx         More / settings / sign out
  src/auth/                 apiClient, sessionManager, tokenStorage, AuthContext, orgSetup/*
  src/context/              contextApi, contextManager (952 lines), OrgContextProvider, types
  src/components/           Button, TextField, StateBanner, SkeletonGate, ContextHeaderBar
  src/theme/                ThemeContext, platform.ts (OS adapter, DECISIONS #58), haptics
  plugins/                  withDeviceGateNetworkSecurity.js (gate-only Android network rule)
  __tests__/                11 Jest suites
```

**Pattern:** a light *layered-by-concern* structure: routes → React context providers → service modules (`apiClient`, `sessionManager`, `contextManager`) → `fetch`. It is not yet feature-sliced.

## 2. Assessment by concern

| Concern | Existing | Status | Assessment |
|---|---|---|---|
| Navigation | Root `Stack` with `index`, `org-setup`, `context`, `no-access`, `(tabs)` ([app/_layout.tsx:16-27](../../apps/mobile/app/_layout.tsx)); tab gate redirects on auth and context status (`apps/mobile/app/(tabs)/_layout.tsx:38-82`) | Implemented and verified (tests) | Good: guard logic sits in one layout. Later needs a nested `reports/[reportId]` stack and deep links |
| State management | React Context: `ThemeProvider` → `AuthProvider` → `OrgSetupProvider` → `OrgContextProvider` (_layout.tsx:32-43) | Implemented | Fine for session and context. **No remote-state cache.** TanStack Query is planned (MOBILE-ENGINEERING.md:3) but not installed. Report data needs it (paging, staleness, cancellation) |
| API service layer | `apiClient.ts` (base URL validation, timeout via AbortController, problem+json parsing, Retry-After), `sessionManager.authorizedFetch` (bearer + single-flight refresh + retry once on 401) | Implemented and verified | Solid, reusable base for all future endpoints |
| Repository / data access | None beyond `contextApi.ts` | Missing | Needed when reports, favourites, recents and cache arrive |
| Design system | `@isolutions/design-tokens` package + `ThemeContext` + 5 components; palette locked for login (DECISIONS #57, #60) | Partially implemented | Tokens shared and reusable by web. Component set is minimal (no list, grid, card, sheet, chip, date-range) |
| Forms / validation | Hand-written in login and org setup (`TextField`) | Partially | Enough for now. Filter forms will need a schema-driven form renderer, because report filters come from the manifest (PRD F03) |
| Error handling | Typed `ApiError` with `retryable`, `retryAfterSeconds`, `requestId` support code shown in `StateBanner` | Implemented and verified | Good, consistent with problem+json backend |
| Logging | No client logger, no crash reporter | Missing | Sentry is a candidate (DECISIONS #14), not installed |
| Platform differences | One typed module `src/theme/platform.ts` (DECISIONS #58) | Implemented and verified | Good pattern; extend it for printing, sharing and scanner differences |
| Dependency injection | Constructor parameters with defaults (e.g. `createOrgSetupService(resolver = new MockOrganizationResolver())`, [orgSetupService.ts:21](../../apps/mobile/src/auth/orgSetup/orgSetupService.ts)) | Implemented | Lightweight and testable; keep it |
| Separation UI / logic / data | Business rules are on the server; the client holds session and context state only | Good | Matches the "no mobile business logic" rule (MOBILE-ENGINEERING.md:3) |

## 3. Can this architecture support long-term ERP development?

**Yes, with four additions (all Proposed, none approved):**

1. **Remote-state layer** (TanStack Query, already the planned choice) for report runs, paging, favourites, recents and stale-while-revalidate.
2. **Feature folders** (`src/features/reports`, `src/features/outputs`, `src/features/notifications`) once there are more than ~3 features, so that `src/auth` and `src/context` stay the platform core.
3. **Manifest-driven rendering**: one generic Report screen that renders filters, summary cards, the grid and drill-down from the server's versioned report manifest. This is mandatory under DECISIONS #63: no new screen per report.
4. **Local persistence module** (expo-sqlite, encrypted design per MOBILE-ENGINEERING.md:3), behind one interface so the offline policy can change without touching screens.

## 4. Architectural limitations (findings)

| ID | Limitation | Impact |
|---|---|---|
| AR-1 | No remote-state cache or cancellation framework | Reports would re-fetch on every focus; stale results after context switch are possible unless built carefully |
| AR-2 | `contextManager.ts` is 952 lines in one module | Works and is well tested; split it when adding features, to keep reviews small |
| AR-3 | Organization resolver supports only `source: 'mock'` ([types.ts:18](../../apps/mobile/src/auth/orgSetup/types.ts)) | Real tenant discovery cannot work until a backend resolver endpoint exists |
| AR-4 | No feature flags on the client | Risky integrations (printing, AI, scanning) need remote flags per CLAUDE.md ("use feature flags for risky integrations") |
| AR-5 | Portrait-only shell | Wide report grids and tablets need a decision (MD-09) |
