# KF1 Evidence — K2 Download URL Fix (HIGH)

**Task:** KF1
**Branch:** kiro/KF1-k2-download-url
**Base:** c5c03a4 (origin/kiro/K2-export-job)
**Node:** v24.22.3

---

## Problem

`downloadUrl` in `exportJob.ts` accepted bare `https://` (no host) and
control characters. Same gap Claude found in K1 — not carried forward to K2.

---

## Files changed

| File | Action |
|---|---|
| `apps/mobile/src/exports/exportJob.ts` | MODIFIED — added control char + host validation |
| `apps/mobile/__tests__/exportJob.test.ts` | MODIFIED — added 4 new tests |
| `docs/handoff/evidence/KF1.md` | CREATED — this file |
| `docs/handoff/evidence/K2.md` | carried from K2 branch (unchanged by KF1) |

---

## Rule 1 — file scope

```
git diff --name-only $(git merge-base HEAD origin/agent/antigravity-implementation) HEAD

apps/mobile/__tests__/exportJob.test.ts
apps/mobile/src/exports/exportJob.ts
docs/handoff/evidence/K2.md
docs/handoff/evidence/KF1.md
```

Allowed files: exportJob.ts, exportJob.test.ts, KF1.md. K2.md was already
on the branch from the original K2 commits — KF1 made no changes to it.

---

## Fix applied

Added to the `downloadUrl` validation block in `exportJob.ts`:
1. Control character rejection: `/[\u0000-\u001F\u007F-\u009F]/`
2. Triple-slash guard: `afterScheme.startsWith('/')`
3. `new URL()` parse + `hostname.trim() === ''` check

Same pattern as `shareOptions.ts` K1 fix.

---

## Gaps closed (Rule 2 — before and after proof required)

### GAP-KF1-01 — HIGH: downloadUrl accepts https:// with no host

**Test name:** `returns ok:false when downloadUrl is https:// with no host`

**BEFORE (old code — simple startsWith check only):**
```
FAIL __tests__/exportJob.test.ts
  ✕ returns ok:false when downloadUrl is https:// with no host (2 ms)
  ✕ returns ok:false when downloadUrl is https:///evil.example/path — triple slash (1 ms)
  ✕ returns ok:false when downloadUrl contains a newline character
  ✕ returns ok:false when downloadUrl contains a carriage return
Tests: 4 failed, 52 passed, 56 total
```

**AFTER (fixed code):**
```
PASS __tests__/exportJob.test.ts
Tests: 56 passed, 56 total
Time: 0.798 s
```

All four new tests: CLOSED with the test names above.

---

## Command output — Node 24.22.3

```
bun run lint     → Exit 0. All matched files use Prettier code style.
bun run typecheck → Exit 0. No errors.
bun run test -- exportJob --ci → 56 passed, 0 failed, 0.798 s
```

---

## Not checked
- Full test suite
- Real device — pure function

## Risks
- None. Same proven pattern as K1.

---

```
TASK: KF1
BRANCH: kiro/KF1-k2-download-url
BASE: c5c03a4
FILES CHANGED:
  apps/mobile/__tests__/exportJob.test.ts
  apps/mobile/src/exports/exportJob.ts
  docs/handoff/evidence/K2.md  (carried from K2, unchanged by KF1)
  docs/handoff/evidence/KF1.md (new)
GAPS CLOSED:
  GAP-KF1-01 HIGH: downloadUrl accepts https:// with no host
    Tests: "returns ok:false when downloadUrl is https:// with no host"
           "returns ok:false when downloadUrl is https:///evil.example/path — triple slash"
           "returns ok:false when downloadUrl contains a newline character"
           "returns ok:false when downloadUrl contains a carriage return"
    BEFORE: 4 failed, 52 passed. AFTER: 56 passed, 0 failed.
COMMAND OUTPUT:
  lint     → Exit 0
  typecheck → Exit 0
  exportJob tests → 56/56 passed, 0.798 s
NOT CHECKED: full suite, real device
RISKS: none — same pattern as K1
STATUS: READY FOR REVIEW
```
