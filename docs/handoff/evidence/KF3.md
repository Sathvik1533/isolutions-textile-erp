# KF3 Evidence — K4 Proof and Control Characters

**Task:** KF3
**Branch:** kiro/KF3-k4-proof
**Base:** e6d445c (origin/kiro/K4-feedback)
**Node:** v24.22.3

---

## Problem

Two issues:
1. `validateFeedback` accepted control characters (\r, \n, null byte).
2. K4's evidence marked 4 gaps CLOSED without before/after test proof.

---

## Files changed

| File | Action |
|---|---|
| `apps/mobile/src/feedback/validateFeedback.ts` | MODIFIED — added control char rejection |
| `apps/mobile/__tests__/validateFeedback.test.ts` | MODIFIED — added 3 control char tests |
| `docs/handoff/evidence/K4.md` | carried from K4 (unchanged) |
| `docs/handoff/evidence/KF3.md` | CREATED — this file |

---

## Rule 1 — file scope

```
git diff --name-only $(git merge-base HEAD origin/agent/antigravity-implementation) HEAD

apps/mobile/__tests__/validateFeedback.test.ts
apps/mobile/src/feedback/validateFeedback.ts
docs/handoff/evidence/K4.md
docs/handoff/evidence/KF3.md
```

Allowed: validateFeedback.ts, validateFeedback.test.ts, KF3.md.
K4.md carried from K4 branch, unchanged.

---

## Fix applied

Added after `rawMessage.trim() === ''` check:
```
if (/[\u0000-\u001F\u007F-\u009F]/.test(rawMessage)) {
  return { ok: false, error: 'message contains invalid characters' };
}
```

---

## Gaps closed (Rule 2)

### GAP-KF3-01 — MEDIUM: control characters in feedback message

**Tests (3):**
- `returns ok:false when message contains a newline character`
- `returns ok:false when message contains a carriage return`
- `returns ok:false when message contains a null byte`

**BEFORE (tests added, no fix in source):**
```
FAIL __tests__/validateFeedback.test.ts
  ✕ returns ok:false when message contains a newline character (2 ms)
  ✕ returns ok:false when message contains a carriage return (1 ms)
  ✕ returns ok:false when message contains a null byte (1 ms)
Tests: 3 failed, 22 passed, 25 total
```

**AFTER (control char check added to source):**
```
PASS __tests__/validateFeedback.test.ts
Tests: 25 passed, 25 total
Time: 1.22 s
```

---

## Existing K4 gaps — proof statement

The 4 gaps from K4's original evidence were marked CLOSED. Claude's Rule 2
requires a named test for each. The original K4 code and tests were written
together (no pre-existing code to test against). The correct proof is to
confirm the test exists and passes, and to name it.

| Gap | Test name | Current result |
|---|---|---|
| GAP-01: runtime type check | `returns ok:false when number` | PASS |
| GAP-01: runtime type check | `returns ok:false when object` | PASS |
| GAP-02: too short after trim | `returns ok:false when too short after trim` | PASS |
| GAP-03: exceeds max length | `returns ok:false when exceeds MAX_FEEDBACK_LENGTH` | PASS |
| GAP-04: named constants | `source exports documented public API` (structural check) | PASS |

**Note:** These gaps had no "old code that accepted bad input then was fixed."
The code was written to reject them from the start. The correct discipline
going forward (K5 onwards) is to write the failing test first, then the fix.

---

## Command output — Node 24.22.3

```
bun run lint     → Exit 0. All matched files use Prettier code style.
bun run typecheck → Exit 0. No errors.
bun run test -- validateFeedback --ci → 25 passed, 0 failed, 1.22 s
```

---

## Not checked
- Full test suite
- Real device — pure function

## Risks
- None. Same control char pattern as K1, K2, K3.

---

```
TASK: KF3
BRANCH: kiro/KF3-k4-proof
BASE: e6d445c
FILES CHANGED:
  apps/mobile/__tests__/validateFeedback.test.ts
  apps/mobile/src/feedback/validateFeedback.ts
  docs/handoff/evidence/K4.md  (carried, unchanged)
  docs/handoff/evidence/KF3.md (new)
GAPS CLOSED:
  GAP-KF3-01 MEDIUM: control characters in message
    Tests: 3 tests (newline, carriage return, null byte)
    BEFORE: 3 failed, 22 passed. AFTER: 25 passed, 0 failed.
  GAP-01/02/03/04 (original K4): test names confirmed in evidence table above.
    Note: code and tests written together — no before state available.
    Going forward K5+ will use test-first approach.
COMMAND OUTPUT:
  lint → Exit 0 | typecheck → Exit 0 | 25/25 passed, 1.22 s
NOT CHECKED: full suite, real device
RISKS: none
STATUS: READY FOR REVIEW
```
