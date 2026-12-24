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
| `apps/mobile/__tests__/chartFrame.test.ts` | MODIFIED — 4 new control char tests |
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

## Gaps closed (Rule 2)

### GAP-KF4-01 — MEDIUM: title accepts control characters

**Tests:**
- `returns ok:false when title contains a newline character`
- `returns ok:false when title contains a carriage return`

### GAP-KF4-02 — MEDIUM: data point label accepts control characters

**Tests:**
- `returns ok:false when a data point label contains a newline character`
- `returns ok:false when a data point label contains a carriage return`

**BEFORE (4 tests added, no fix):**
```
FAIL __tests__/chartFrame.test.ts
  ✕ returns ok:false when title contains a newline character (2 ms)
  ✕ returns ok:false when title contains a carriage return
  ✕ returns ok:false when a data point label contains a newline character
  ✕ returns ok:false when a data point label contains a carriage return (1 ms)
Tests: 4 failed, 33 passed, 37 total
```

**AFTER (control char checks added):**
```
PASS __tests__/chartFrame.test.ts
Tests: 37 passed, 37 total
Time: 1.115 s
```

---

## Original K6 gaps — proof statement

5 gaps from K6 were marked CLOSED. Same situation as K4: code and tests
written together, no pre-existing bad code to test against.

| Gap | Test name | Current result |
|---|---|---|
| GAP-01: sample data for LOADING/ERROR/OFFLINE | `returns ok:true with sample data for LOADING/ERROR/OFFLINE` | PASS |
| GAP-02: Infinity/NaN in data | `returns ok:false when a data point has non-finite/NaN value` | PASS |
| GAP-03: null data for READY | `returns ok:false when data is null for READY` | PASS |
| GAP-04: unsupported type string | `returns ok:false when type is unsupported string` | PASS |
| GAP-05: SAMPLE_DATA_LABEL constant | `SAMPLE_DATA_LABEL constant is defined` | PASS |

---

## Command output — Node 24.22.3

```
bun run lint     → Exit 0
bun run typecheck → Exit 0
bun run test -- chartFrame --ci → 37 passed, 0 failed, 1.115 s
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
  GAP-KF4-01 MEDIUM: title control chars — 2 tests, BEFORE 4 failed / AFTER 37 passed
  GAP-KF4-02 MEDIUM: label control chars — 2 tests, BEFORE 4 failed / AFTER 37 passed
  GAP-01–05 original K6: test names confirmed in table above
COMMAND OUTPUT:
  lint → Exit 0 | typecheck → Exit 0 | 37/37 passed, 1.115 s
NOT CHECKED: full suite, real device
RISKS: none
STATUS: READY FOR REVIEW
```
