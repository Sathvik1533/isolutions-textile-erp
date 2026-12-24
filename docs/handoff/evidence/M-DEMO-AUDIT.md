# M-DEMO-AUDIT Evidence — End-to-End Report Flow Audit

**Milestone:** M-DEMO-AUDIT
**Branch:** kiro/M-DEMO-AUDIT
**Base:** a3cd11d (origin/agent/antigravity-implementation)
**Date:** 25 Dec 2026
**Node:** v24.22.3

---

## Goal

One vertical slice that runs in Expo Go: from the report list to a report result, with sample data only, where every failure path is covered.

**In scope:** report list, report detail screen, result grid/group views, chart frame for sample data, C3a states integration, sample-data banner.

**Out of scope:** login, org setup, sharing (waits for K1 merge), live backend, native packages, database, network calls.

---

## A. Happy path — step by step

### Step 1: Report list loads
**File:** `apps/mobile/app/(tabs)/reports.tsx`
**Function:** `ReportsTabScreen` component
**Flow:**
1. Screen mounts
2. `loadCatalogue()` called
3. `reportsApi.getCatalogue()` fetches the catalogue (mock mode)
4. State set to `{ kind: 'ready', groups, favourites, recents }`
5. `SectionList` renders: Favourites section, Recents section, then Groups

### Step 2: User taps a report
**File:** `apps/mobile/app/(tabs)/reports.tsx`
**Function:** `handleReportPress(id, name, version, group_id)`
**Flow:**
1. `reportTabsStore.openReportTab()` called
2. Navigate to `/reports/[id]` with the report ID

### Step 3: Report detail screen loads
**File:** `apps/mobile/app/reports/[id].tsx`
**Function:** `ReportDetailScreen` component
**Flow:**
1. Screen mounts, extract `id` from route params
2. `loadManifest()` called
3. `reportsApi.getManifest(reportId)` fetches manifest (mock mode)
4. State set to `{ kind: 'ready', manifest }`
5. Filters panel renders with `initFilterValues(parameters)`

### Step 4: User taps Search
**File:** `apps/mobile/app/reports/[id].tsx`
**Function:** `handleSearch()`
**Flow:**
1. Validate filters (`validateCustomDateRange` for date ranges)
2. Normalize filters with `normalizeSearchFilters()`
3. Create `searchSeq` from `reportSearchSeqStore.nextSearchSeq()`
4. Set state: `beginSearch(state, searchSeq, normalizedFilters)`
5. Call `reportsApi.search(reportId, searchSeq, filters)`
6. On success: `applySearchSuccess(state, snapshot)`
7. Result rows render in `ReportResultsHeaderSection` + `ReportGridView`

### Step 5: User toggles Group view
**File:** `apps/mobile/app/reports/[id].tsx`
**Function:** `handleGroupViewToggle()`
**Flow:**
1. If groupBy empty, do nothing
2. `reportTabsStore.setTabDrillState(reportId, tabIndex, drillState)` with `groupsView: true`
3. `ReportGroupTreeView` renders
4. Load first level: `reportsApi.getSnapshotGroups(snapshotId, [])`
5. Render tree items; user can expand to drill down

### Step 6: User opens chart
**File:** `apps/mobile/app/reports/[id].tsx` (hypothetical chart button) + K6 `buildChartFrame`
**Function:** From K6 `src/charts/chartFrame.ts`
**Flow:**
1. Extract first N rows from search result
2. Map to `{ label, value }[]`
3. Call `buildChartFrame('BAR', title, 'READY', dataPoints)` from K6
4. If no data, state is 'LOADING' or 'ERROR' → chart shows sample data
5. Chart frame rendered with `isSampleData` flag and `SAMPLE_DATA_LABEL`

### Step 7: User goes back
**File:** `apps/mobile/app/reports/[id].tsx`
**Function:** `router.back()`
**Flow:**
1. Navigate back to `/reports`
2. Report list state remains (open tabs bar shows the opened tab)

---

## B. Gap list — beyond the happy path

Each category below is CHECKED even if it has no gap.

### Category 1: Empty and first-time data

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-01** | HIGH | No reports in catalogue | Backend returns `{ groups: [] }` | Show empty state: "No reports available. Contact your administrator." | `catalogue returns empty groups array` |
| **GAP-02** | MEDIUM | No favourites or recents | `favourites: []`, `recents: []` | Hide sections or show empty message | `catalogue omits favourites and recents` |
| **GAP-03** | MEDIUM | Search returns zero rows | `snapshot.total_rows === 0` | Show REPORT_COPY.EMPTY message | `search returns empty rows array` |
| **GAP-04** | MEDIUM | Group view on first level returns empty | `getSnapshotGroups` returns `{ items: [] }` | Show "No groups at this level" | `group expansion returns empty items` |

**Category 1 status:** 4 gaps identified.

---

### Category 2: Very large data

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-05** | MEDIUM | Report title exceeds MAX_TITLE_LENGTH | Manifest has 200-char title | Truncate at 100 chars with ellipsis in UI | `manifest with long title renders without crash` |
| **GAP-06** | MEDIUM | Column label exceeds reasonable length | Column label is 150 chars | Truncate column headers in grid | `grid with long column labels renders correctly` |
| **GAP-07** | LOW | Many groups (> MAX_GROUP_DIMENSIONS) | Manifest has 6+ group_by columns | Use first 3 only, or disable grouping | `group view with excessive dimensions handled` |
| **GAP-08** | LOW | Search returns maximum rows (10k+) | Pagination handles this naturally | No fix needed if page_size enforced | `pagination with large total_rows works` |

**Category 2 status:** 4 gaps identified (1 may be NO DEFECT REPRODUCED).

---

### Category 3: Bad or missing input from server

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-09** | CRITICAL | Manifest version is null/undefined | Backend bug or migration | Fail-closed: show error, do not open report | `manifest with null version returns error` |
| **GAP-10** | HIGH | Report ID contains control characters | Malformed data or injection attempt | Reject in URL decode, show error | `report ID with newline is rejected` |
| **GAP-11** | HIGH | Column ID contains control characters | Backend data corruption | Grid render fails → validate columns on load | `column with \\r in id handled gracefully` |
| **GAP-12** | HIGH | Snapshot ID is null when state is READY | Backend returns inconsistent response | Fail-closed: treat as ERROR state | `search success with null snapshot_id fails validation` |
| **GAP-13** | MEDIUM | Parameter default is wrong type | Manifest has `default: 123` for text param | Type-check and coerce or use null | `parameter with mismatched default type handled` |
| **GAP-14** | MEDIUM | Row ID is missing or duplicate | Backend pagination bug | Show error, do not render grid | `rows with duplicate id trigger error` |
| **GAP-15** | LOW | URL field without host (e.g. "https://") | If report output URL is validated | Use same URL validation as K2 downloadUrl | `URL with no host rejected` |

**Category 3 status:** 7 gaps identified.

---

### Category 4: Interrupted and repeated actions

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-16** | HIGH | Double tap Search button | User taps twice quickly | Disable button after first tap until response | `double search tap does not fire twice` |
| **GAP-17** | HIGH | Back during search in-flight | User navigates away mid-request | Cancel AbortController, do not update unmounted state | `navigate away during search cleans up` |
| **GAP-18** | MEDIUM | Retry during retry | User taps retry, then retry again | Disable retry button while in-flight | `retry button disabled during retry` |
| **GAP-19** | MEDIUM | App state change mid-request | App goes to background, then foreground | Do not auto-retry; let user retry manually | `app background/foreground does not duplicate requests` |

**Category 4 status:** 4 gaps identified.

---

### Category 5: Stale or cancelled responses

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-20** | CRITICAL | Old search response overwrites new one | User changes filters, search 1 slow, search 2 fast | Use `search_seq` to reject stale responses | `stale search response ignored` |
| **GAP-21** | HIGH | Snapshot expires while user is viewing | `expires_at` passes, user still on grid | Poll or check expiry, show STALE_SNAPSHOT message | `expired snapshot detected and user warned` |
| **GAP-22** | MEDIUM | Group expansion response arrives after collapse | User expands, then collapses before response | Track expansion state, ignore stale group data | `collapsed group does not re-expand from stale response` |

**Category 5 status:** 3 gaps identified.

---

### Category 6: Errors that are not network errors

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-23** | CRITICAL | 403 permission denied | User loses access mid-session | Show error: "You no longer have access to this report." | `403 response shows permission error` |
| **GAP-24** | CRITICAL | 401 expired session | Token expires | Redirect to login (handled by auth layer) | `401 response triggers session refresh or login redirect` |
| **GAP-25** | HIGH | 500 server error with message | Backend returns error with detail | Show user-safe message + support code, log full error | `500 error shows safe message, logs detail` |
| **GAP-26** | MEDIUM | 429 rate limit | User retries too fast | Show "Too many requests. Wait a moment." | `429 response shows rate limit message` |
| **GAP-27** | MEDIUM | TENANT_UNAVAILABLE or TENANT_BUSY | Service overload | Show specific message, suggest retry later | `tenant unavailable shows specific error` |

**Category 6 status:** 5 gaps identified.

---

### Category 7: Accessibility

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-28** | HIGH | Search button has no accessible label | Screen reader cannot announce button | Add `accessibilityLabel="Search"` | `search button has accessible label` |
| **GAP-29** | HIGH | Error state has no screen-reader announcement | User on VoiceOver sees error but not told | Use `accessibilityLiveRegion="polite"` on error banner | `error banner announces to screen reader` |
| **GAP-30** | MEDIUM | Sample data banner has insufficient contrast | Yellow banner on white fails WCAG AA | Use approved palette when O06 is closed, or use black text | `sample data banner contrast meets WCAG 2.2 AA (DEFERRED until O06)` |
| **GAP-31** | MEDIUM | Touch targets < 44pt | Filter dropdown or chart buttons too small | Ensure all interactive elements ≥ 44pt | `all buttons meet 44pt minimum` |
| **GAP-32** | LOW | Large text scaling breaks layout | User has text size > 200% | Test with large text, adjust layout | `layout works at 200% text scale (device test DEFERRED)` |

**Category 7 status:** 5 gaps identified (2 DEFERRED).

---

### Category 8: Privacy

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-33** | CRITICAL | Report row data written to console.log | Developer forgot to remove debug log | Audit all console.log in report components, remove any that log rows | `no console.log with row data in production code` |
| **GAP-34** | CRITICAL | Personal data in error message shown to user | Error includes row content or user name | Scrub error messages: show code + requestId only | `error messages do not contain report data` |
| **GAP-35** | HIGH | Snapshot ID or filters logged | Logging for diagnostics includes snapshot_id with filters | Log snapshot_id only, redact filter values | `snapshot_id logged without filter values` |

**Category 8 status:** 3 gaps identified.

---

### Category 9: Sample-data honesty

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-36** | CRITICAL | Chart shows sample data without label | User sees synthetic numbers, thinks they are real | Always show "Sample data" banner when `isSampleData: true` | `chart with sample data shows label` |
| **GAP-37** | HIGH | Sample data banner is dismissible | User closes banner, then forgets data is not real | Make banner persistent and non-dismissible | `sample data banner cannot be dismissed` |
| **GAP-38** | MEDIUM | Sample data values look realistic | Numbers like 65, 20, 10 could be real percentages | Prefix with "~" or add "Example:" in label | `sample data clearly marked as synthetic` |

**Category 9 status:** 3 gaps identified.

---

### Category 10: Navigation

| ID | Severity | Description | How it happens | Fix | Test |
|---|---|---|---|---|---|
| **GAP-39** | MEDIUM | Back from detail loses list scroll position | User scrolls down, opens report, goes back → at top | Preserve scroll offset in reportTabsStore or router state | `back from detail preserves scroll (device test DEFERRED)` |
| **GAP-40** | MEDIUM | Deep link to missing report crashes | User follows old link, report no longer in catalogue | Show error: "Report not found" | `deep link to invalid report ID shows error` |
| **GAP-41** | LOW | Open tabs bar state not synced | User opens 3 reports, restarts app → tabs lost | Store open tabs in AsyncStorage (DEFERRED to S1) | `open tabs persist across restart (DEFERRED to S1)` |

**Category 10 status:** 3 gaps identified (2 DEFERRED).

---

## C. Gap summary

| Severity | Count |
|---|---|
| CRITICAL | 7 |
| HIGH | 10 |
| MEDIUM | 17 |
| LOW | 6 |
| **Total** | **40 gaps** |

**To fix in Phase 2:** All CRITICAL + HIGH = 17 gaps. MEDIUM gaps that are inside this slice = estimated 10 (7 are DEFERRED or out of scope).

**DEFERRED:** GAP-30 (palette approval O06), GAP-32 (device test), GAP-39 (device test), GAP-41 (AsyncStorage in S1).

---

## D. Test plan

All tests will be written in `apps/mobile/__tests__/reportFlow.test.ts` and `apps/mobile/__tests__/reportFlowAccessibility.test.tsx` (for accessibility tests that need rendering).

### Test categories

**Unit tests:**
- Filter validation (validateCustomDateRange, normalizeSearchFilters)
- Search sequence generation (reportSearchSeqStore)
- Chart frame building (buildChartFrame with various states)
- URL validation for report IDs

**Integration tests:**
- Catalogue load → report list render
- Manifest load → filter panel render
- Search flow → result grid render
- Group view toggle → group tree render

**Edge case tests:**
- Empty catalogue, empty search results, null fields
- Control characters in IDs, titles, labels
- Stale search responses (search_seq mismatch)
- Double tap, navigation during in-flight request
- Expired snapshot detection

**Real-world scenario tests:**
- End-to-end: list → detail → search → group → back
- Failure recovery: search error → retry → success
- Sample data flow: chart with no data → sample data shown with label

**Non-functional tests (NFR):**
- Accessibility: labels, contrast, touch targets
- Privacy: no row data in logs
- Performance: pagination handles large total_rows
- Sample-data honesty: banner presence, non-dismissible

**Automated:** All tests will run in Jest with `bun run test -- reportFlow`.

---

## Phase 1 complete — waiting for "go"

This audit document will be committed to the branch. No code changes yet.

**Files planned for Phase 2:**
- `apps/mobile/__tests__/reportFlow.test.ts` (new)
- `apps/mobile/__tests__/reportFlowAccessibility.test.tsx` (new)
- `apps/mobile/app/(tabs)/reports.tsx` (modify)
- `apps/mobile/app/reports/[id].tsx` (modify)
- `apps/mobile/src/components/ReportGridView.tsx` (modify — add control char validation)
- `apps/mobile/src/components/ReportGroupTreeView.tsx` (modify — handle empty states)
- `apps/mobile/src/components/StateBanner.tsx` (read to understand, may modify)
- `apps/mobile/src/reports/searchState.ts` (read C3a version, may integrate)
- `apps/mobile/src/charts/chartFrame.ts` (copy from K6, may modify)
- `docs/handoff/evidence/M-DEMO-AUDIT.md` (this file, will update in Phase 3)

**Estimated LOC to modify:** ~500-800 lines across 6-8 files.
**Estimated new test lines:** ~1200-1500 lines.

**Next step:** Await "go" to start Phase 2.
