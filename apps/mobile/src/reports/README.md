# Mobile Reports Module (`apps/mobile/src/reports`)

Deterministic reporting transport, state machines, open-tab workspace store, and modular endpoint mocks aligned to the `services/core` T07–T11 API contracts.

## Directory Layout

- `types.ts` — Shared TypeScript contracts for catalogue, shortcuts, manifests, options, search, snapshot paging (`page`), grouping (`group`), drilling (`drill`), grid preferences (`preferences`), and mock endpoints.
- `fixtures.ts` — Canonical 5-piece fixture (`FIVE_PIECE_ROWS`), `STOCK_PIECES_MANIFEST` (with `group_by: ['quality', 'design', 'colour', 'lot']` and `grid.features`), `DISPATCH_REGISTER_MANIFEST`, `DEFAULT_REPORT_CATALOGUE`, and `makeLargeGroupFixtureRows()` (`> INLINE_MAX`).
- `reportsApi.ts` — Single transport switch (`getReportsTransportMode` / `setReportsTransportMode`) and live HTTP client (`performLiveGet`, `performLiveJsonRequest`, `performLiveNoContent` for `204` responses, single-flight `401` refresh-and-retry, and `403 CONTEXT_*` reload).
- `searchState.ts` — Monotonic `search_seq` store, filter normalization/validation, pure search state machine, `resolveGridFeatures()`, and `REPORT_COPY`.
- `tabsWorkspace.ts` — Session-scoped, per-context open report tabs store (`reportTabsStore`, `buildWorkspaceContextKey`, `resetReportTabsStore`) that isolates tabs by `sid` + org context, clears all workspaces on logout/session change, and reconciles deleted/revoked tabs.
- `mockReportsTransport.ts` — Thin facade delegating to `src/reports/mock/*` and exposing test hooks (`setNextError`, `setPermissionEpoch`, `setOptionsTruncatedOverride`, `setRowsOverride`, `setManifestOverride`, `resetState`).
- `mock/` — Endpoint-family mock implementations:
  - `mock/state.ts` — Shared in-memory state (snapshots, favourites, recents, preferences, overrides) and `resetMockReportsState()`.
  - `mock/catalogueMock.ts` — `GET /api/v1/reports` (with `favourites` oldest-starred first and `recents` newest-opened first, max 10), `PUT`/`DELETE /api/v1/reports/{id}/favourite`, `POST /api/v1/reports/{id}/opened`.
  - `mock/manifestMock.ts` — `GET /api/v1/reports/{id}/manifest`, `POST /api/v1/reports/{id}/options`.
  - `mock/searchAndSnapshotMock.ts` — `POST /api/v1/reports/{id}/search`, `POST /api/v1/snapshots/{id}/page`, `POST /api/v1/snapshots/{id}/group`, `POST /api/v1/snapshots/{id}/drill` (exact centi-unit `bigint` arithmetic, `INLINE_MAX = 20`, unpadded base64url group keys, live row re-checks, and `409 STALE_SNAPSHOT` on expiry/context switch/manifest version bump).
  - `mock/preferencesMock.ts` — `GET`/`PATCH /api/v1/reports/{id}/preferences` (whole-part replacement matching `core/reports/grid.py`, independent per-part `null` resets, manifest evolution, and `grid.features` enforcement).

## Swapping from Mock to Real API (Once PRs #66–#71 Merge)

`reportsApi` is the **only** call site screens and components use, and it routes via a single switch in `reportsApi.ts` (`getReportsTransportMode()`):

1. **Environment flag** (checked first unless overridden in tests via `setReportsTransportMode`):
   - Set `EXPO_PUBLIC_REPORTS_MOCK=0` to force `'live'` mode against the real backend in dev/staging builds.
   - Set `EXPO_PUBLIC_REPORTS_MOCK=1` to force `'mock'` mode.
2. **Default behavior when `EXPO_PUBLIC_REPORTS_MOCK` is unset**:
   - `NODE_ENV === 'test'` -> `'live'` (so Jest suites hit mocked `fetch` unless explicitly set to `'mock'`).
   - Release builds (`__DEV__ === false`) -> always `'live'` (never falls back to mock).
   - Development (`__DEV__ === true`) or `EXPO_PUBLIC_DEVICE_GATE === '1'` -> `'mock'`.
3. Once backend PRs #66–#71 are merged into `main`, point `EXPO_PUBLIC_API_BASE_URL` at the live backend and set `EXPO_PUBLIC_REPORTS_MOCK=0` (or remove the dev mock default in `getReportsTransportMode()`). No UI or state module changes are required.
