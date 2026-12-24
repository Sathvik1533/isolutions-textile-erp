# KF4 Evidence — K6 Proof and Control Characters

**Task:** KF4
**Branch:** kiro/KF4-k6-proof
**Base:** acf26ab (origin/kiro/K6-charts)
**Node:** v24.22.3

---

## Problem

1. Chart titles and data point labels accepted control characters.
2. K6 evidence marked 5 gaps CLOSED without before/after test proof.

---

## Files changed

| File | Action |
|---|---|
| `apps/mobile/src/charts/chartFrame.ts` | MODIFIED — control char check in title + label |
| `apps/mobile/__tests__/chartFrame.test.ts` | MODIFIED — 4 control char tests added |
| `docs/handoff/evidence/K6.md` | carried from K6 (unchanged) |
| `docs/handoff/evidence/KF4.md` | CREATED — this file |

---

## Rule 1 — file scope

```
git diff --name-only $(git merge-base HEAD origin/agent/antigravity-implementation) HEAD

apps/mobile/__tests__/chartFrame.test.ts
apps/mobile/src/charts/chartFrame.ts
docs/handoff/evidence/K6.md
docs/handoff/evidence/KF4.md
```

Allowed: chartFrame.ts, chartFrame.test.ts, KF4.md. K6.md carried, unchanged.

---

## Fix applied

In title validation:
```
if (/[\u0000-\u001F\u007F-\u009F]/.test(title)) {
  return { ok: false, error: 'title contains invalid characters' };
}
```

In data point label validation:
```
if (/[\u0000-\u001F\u007F-\u009F]/.test(p['label'] as string)) {
  return { ok: false, error: `data[${i}].label contains invalid characters` };
}
```

---

## Gaps closed (Rule 2 — before and after proof)

### GAP-KF4-01/02 — MEDIUM: title and label accept control characters

Tests added in KF4:
- `returns ok:false when title contains a newline character`
- `returns ok:false when title contains a carriage return`
- `returns ok:false when a data point label contains a newline character`
- `returns ok:false when a data point label contains a carriage return`

**BEFORE — original K6 source (commit 53a81e6), all 37 tests run:**
```
FAIL __tests__/chartFrame.test.ts
    ✓ returns ok:true with sample data for LOADING (13 ms)
    ✓ returns ok:true with sample data and isSampleData true for EMPTY (3 ms)
    ✓ returns ok:true with sample data for ERROR (1 ms)
    ✓ returns ok:true with sample data for OFFLINE
    ✓ returns ok:true with real data and isSampleData false
    ✓ returns ok:false when data is null for READY
    ✓ returns ok:false when data is empty array for READY (1 ms)
    ✓ returns ok:true with real data and isSampleData false for STALE
    ✓ returns trimmed title
    ✓ returns ok:false when type is null (1 ms)
    ✓ returns ok:false when type is unsupported string
    ✓ returns ok:false when type is number (1 ms)
    ✓ returns ok:false when title is empty
    ✓ returns ok:false when title exceeds MAX_TITLE_LENGTH (1 ms)
    ✓ accepts title of exactly MAX_TITLE_LENGTH
    ✕ returns ok:false when title contains a newline character (6 ms)
    ✕ returns ok:false when title contains a carriage return
    ✓ returns ok:false when state is unsupported (1 ms)
    ✓ returns ok:false when state is null
    ✓ returns ok:false when data exceeds MAX_DATA_POINTS
    ✓ returns ok:false when a data point has non-finite value
    ✓ returns ok:false when a data point has NaN value
    ✓ returns ok:false when a data point label is empty
    ✓ returns ok:false when a data point label exceeds MAX_LABEL_LENGTH (1 ms)
    ✕ returns ok:false when a data point label contains a newline character
    ✕ returns ok:false when a data point label contains a carriage return (1 ms)
    ✓ returns ok:false when data is not an array
    ✓ scenario: manager opens chart screen while data is loading (1 ms)
    ✓ scenario: manager views chart when device is offline
    ✓ scenario: manager views chart with real loaded data
    ✓ scenario: developer passes Infinity from a miscalculated metric (1 ms)
    ✓ source does not call "fetch("
    ✓ source does not call "axios"
    ✓ source does not call "AsyncStorage" (1 ms)
    ✓ source does not call "expo-secure-store"
    ✓ SAMPLE_DATA_LABEL constant is defined
    ✓ source exports documented public API
Tests:       4 failed, 33 passed, 37 total
Time:        0.812 s, estimated 6 s
```

**AFTER — KF4 fixed source, all 37 tests run:**
```
PASS __tests__/chartFrame.test.ts
Tests:       37 passed, 37 total
Time:        0.694 s, estimated 1 s
```

---

## Original K6 gaps — NO DEFECT REPRODUCED (regression check)

Running all tests against commit 53a81e6 above shows the original K6 gap tests
all passed on old code:

| Gap | Test name | BEFORE result | AFTER result | Status |
|---|---|---|---|---|
| GAP-01: sample data for LOADING/ERROR/OFFLINE | `returns ok:true with sample data for LOADING` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-02: Infinity/NaN in data | `returns ok:false when a data point has non-finite value` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-03: null data for READY | `returns ok:false when data is null for READY` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-04: unsupported type string | `returns ok:false when type is unsupported string` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |
| GAP-05: SAMPLE_DATA_LABEL constant | `SAMPLE_DATA_LABEL constant is defined` | ✓ PASS | ✓ PASS | NO DEFECT REPRODUCED |

**Conclusion:** GAP-01 through GAP-05 passed on the original code and pass
after KF4. No defects were found — these are regression checks confirming
the original implementation was correct.

---

## Command output — Node 24.22.3 (fixed code)

```
bun run lint     → Exit 0
bun run typecheck → Exit 0
bun run test -- chartFrame --ci → 37 passed, 0 failed, 0.694 s
```

---

```
TASK: KF4
BRANCH: kiro/KF4-k6-proof
BASE: acf26ab
FILES CHANGED:
  apps/mobile/__tests__/chartFrame.test.ts
  apps/mobile/src/charts/chartFrame.ts
  docs/handoff/evidence/K6.md  (carried)
  docs/handoff/evidence/KF4.md (new)
GAPS CLOSED:
  GAP-KF4-01/02 MEDIUM: title and label control chars
    Tests: 4 tests (title newline, title CR, label newline, label CR)
    BEFORE (commit 53a81e6): 4 failed, 33 passed, 37 total
    AFTER (KF4 fix):         0 failed, 37 passed, 37 total
  GAP-01–05 original K6: NO DEFECT REPRODUCED — all passed on old code
COMMAND OUTPUT:
  lint → Exit 0 | typecheck → Exit 0 | 37/37 passed, 0.694 s
NOT CHECKED: full suite, real device
RISKS: none
STATUS: READY FOR REVIEW
```
