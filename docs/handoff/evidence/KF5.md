# KF5 Evidence — K7 Proof and Honest Limits

**Task:** KF5
**Branch:** kiro/KF5-k7-proof
**Base:** bb4e174 (origin/kiro/K7-favourites)
**Node:** v24.22.3

---

## Problem

1. `addFavourite` accepted control characters in reportId and title.
2. K7 evidence marked 6 gaps CLOSED without before/after test proof.
3. Evidence did not clearly state that favourites are in-memory only
   and lost on app restart.

---

## Files changed

| File | Action |
|---|---|
| `apps/mobile/src/offline/favourites.ts` | MODIFIED — control char check in reportId + title |
| `apps/mobile/__tests__/favourites.test.ts` | MODIFIED — 2 control char tests added |
| `docs/handoff/evidence/K7.md` | carried from K7 (unchanged) |
| `docs/handoff/evidence/KF5.md` | CREATED — this file |

---

## Rule 1 — file scope

```
git diff --name-only $(git merge-base HEAD origin/agent/antigravity-implementation) HEAD

apps/mobile/__tests__/favourites.test.ts
apps/mobile/src/offline/favourites.ts
docs/handoff/evidence/K7.md
docs/handoff/evidence/KF5.md
```

Allowed: favourites.ts, favourites.test.ts, KF5.md. K7.md carried, unchanged.

---

## Important: in-memory only — data lost on restart

Favourites and preferences are stored in module-level variables only.
They are not written to any database, file, or storage API.
When the app is killed and restarted, all favourites and preferences
reset to their defaults. This is intentional at this stage.
Persistent storage is S1 (Claude task, gated on G-D13).

The folder is named `offline/` to reflect its architectural position
(local, offline-capable layer, no network calls). The name does not
imply persistence. Renaming is a separate owner decision.

---

## Fix applied

In reportId validation:
```
if (/[\u0000-\u001F\u007F-\u009F]/.test(reportId)) {
  return { ok: false, error: 'reportId contains invalid characters' };
}
```

In title validation:
```
if (/[\u0000-\u001F\u007F-\u009F]/.test(title)) {
  return { ok: false, error: 'title contains invalid characters' };
}
```

---

## Gaps closed (Rule 2 — before and after proof)

### GAP-KF5-01/02 — MEDIUM: reportId and title accept control characters

Tests added in KF5:
- `returns ok:false when reportId contains a newline character`
- `returns ok:false when title contains a newline character`

**BEFORE — original K7 source (commit 500e198), all 38 tests run:**
```
FAIL __tests__/favourites.test.ts
    ✓ adds a favourite and retrieves it (13 ms)
    ✓ idempotent add — adding same reportId twice does not duplicate (3 ms)
    ✓ removes a favourite (1 ms)
    ✓ idempotent remove — removing non-existent item returns ok:true
    ✓ clearFavourites empties the list (1 ms)
    ✓ getFavourites returns a copy — mutations do not affect store
    ✓ trims reportId and title on add (1 ms)
    ✓ addedAt is an ISO timestamp string
    ✓ returns default preferences initially (1 ms)
    ✓ updates defaultChartType (1 ms)
    ✓ updates showSampleDataLabels
    ✓ updates pageSize to valid value
    ✓ partial update leaves other preferences unchanged
    ✓ resetPreferences restores defaults (1 ms)
    ✓ getPreferences returns a copy — mutations do not affect store
    ✓ returns ok:false when reportId is null (7 ms)
    ✓ returns ok:false when reportId is empty (1 ms)
    ✓ returns ok:false when reportId is a number
    ✓ returns ok:false when title is empty
    ✓ returns ok:false when reportId exceeds MAX_REPORT_ID_LENGTH
    ✕ returns ok:false when reportId contains a newline character (1 ms)
    ✕ returns ok:false when title contains a newline character
    ✓ returns ok:false when favourites limit is reached (1 ms)
    ✓ returns ok:false when update is null
    ✓ returns ok:false when update is an array (1 ms)
    ✓ returns ok:false when pageSize is invalid
    ✓ returns ok:false when showSampleDataLabels is not boolean
    ✓ valid page sizes are accepted (1 ms)
    ✓ scenario: manager pins a frequently used report
    ✓ scenario: manager signs out — favourites and preferences are cleared
    ✓ scenario: manager tries to pin more than MAX_FAVOURITES reports (1 ms)
    ✓ source does not use "fetch("
    ✓ source does not use "axios" (1 ms)
    ✓ source does not use "AsyncStorage"
    ✓ source does not use "expo-secure-store"
    ✓ source does not use "localStorage"
    ✓ source does not use "WatermelonDB"
    ✓ source exports documented public API (1 ms)
Tests:       2 failed, 36 passed, 38 total
Time:        0.785 s, estimated 6 s
```

**AFTER — KF5 fixed source, all 38 tests run:**
```
PASS __tests__/favourites.test.ts
Tests:       38 passed, 38 total
Time:        0.674 s, estimated 1 s
```

---

## Original K7 gaps — NO DEFECT REPRODUCED (regression check)

Running all tests against commit 500e198 above shows the original K7 gap tests
all passed on old code:

| Gap | Test name | BEFORE result | AFTER result | Status |
|---|---|---|---|---|
| GAP-01: runtime type check | `returns ok:false when reportId is a number` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-02: idempotent add | `idempotent add — same reportId twice does not duplicate` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-03: clearFavourites | `clearFavourites empties the list` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-04: favourites limit | `returns ok:false when favourites limit is reached` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-05: pageSize validation | `returns ok:false when pageSize is invalid` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-06: mutation safety | `getFavourites returns a copy — mutations do not affect store` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |

**Conclusion:** GAP-01 through GAP-06 passed on the original code and pass
after KF5. No defects were found — these are regression checks confirming
the original implementation was correct.

---

## Command output — Node 24.22.3 (fixed code)

```
bun run lint     → Exit 0
bun run typecheck → Exit 0
bun run test -- favourites --ci → 38 passed, 0 failed, 0.674 s
```

---

## Not checked
- Full test suite
- Persistent storage — intentionally deferred to S1

## Risks
- Data lost on app restart: documented above and in source as SHORTCUT.

---

```
TASK: KF5
BRANCH: kiro/KF5-k7-proof
BASE: bb4e174
FILES CHANGED:
  apps/mobile/__tests__/favourites.test.ts
  apps/mobile/src/offline/favourites.ts
  docs/handoff/evidence/K7.md  (carried)
  docs/handoff/evidence/KF5.md (new)
GAPS CLOSED:
  GAP-KF5-01/02 MEDIUM: reportId and title control chars
    Tests: "reportId contains newline", "title contains newline"
    BEFORE (commit 500e198): 2 failed, 36 passed, 38 total
    AFTER (KF5 fix):         0 failed, 38 passed, 38 total
  GAP-01–06 original K7: NO DEFECT REPRODUCED — all passed on old code
COMMAND OUTPUT:
  lint → Exit 0 | typecheck → Exit 0 | 38/38 passed, 0.674 s
NOT CHECKED: full suite, persistent storage (S1 gated)
RISKS: in-memory only — data lost on restart (intentional, documented)
STATUS: READY FOR REVIEW
```
