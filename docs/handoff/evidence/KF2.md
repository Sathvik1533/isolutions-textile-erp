# KF2 Evidence — K3 Control Characters in AI Prompt (MEDIUM)

**Task:** KF2
**Branch:** kiro/KF2-k3-control-chars
**Base:** ec12545 (origin/kiro/K3-ai-prompt)
**Node:** v24.22.3

---

## Problem

`checkAiPrompt` accepted control characters (\r, \n, null byte) in the
prompt text. These can inject headers or corrupt AI gateway requests.

---

## Files changed

| File | Action |
|---|---|
| `apps/mobile/src/ai/aiPrompt.ts` | MODIFIED — added control char rejection |
| `apps/mobile/__tests__/aiPrompt.test.ts` | MODIFIED — added 3 new tests |
| `docs/handoff/evidence/K3.md` | carried from K3 branch (unchanged) |
| `docs/handoff/evidence/KF2.md` | CREATED — this file |

---

## Rule 1 — file scope

```
git diff --name-only $(git merge-base HEAD origin/agent/antigravity-implementation) HEAD

apps/mobile/__tests__/aiPrompt.test.ts
apps/mobile/src/ai/aiPrompt.ts
docs/handoff/evidence/K3.md
docs/handoff/evidence/KF2.md
```

Allowed: aiPrompt.ts, aiPrompt.test.ts, KF2.md. K3.md carried from K3, unchanged.

---

## Fix applied

Added after `rawPrompt.trim() === ''` check in `aiPrompt.ts`:
```
if (/[\u0000-\u001F\u007F-\u009F]/.test(rawPrompt)) {
  return { ok: false, error: 'prompt contains invalid characters' };
}
```

---

## Gaps closed (Rule 2 — before and after proof)

### GAP-KF2-01 — MEDIUM: prompt accepts control characters

**Tests:**
- `returns ok:false when prompt contains a newline character`
- `returns ok:false when prompt contains a carriage return`
- `returns ok:false when prompt contains a null byte`

**BEFORE (original commit a664a30 — no control char check):**
```
FAIL __tests__/aiPrompt.test.ts
  ✕ returns ok:false when prompt contains a newline character (2 ms)
  ✕ returns ok:false when prompt contains a carriage return (5 ms)
  ✕ returns ok:false when prompt contains a null byte (1 ms)
Tests: 3 failed, 36 passed, 39 total
```

**AFTER (commit ec12545 — control char check added):**
```
PASS __tests__/aiPrompt.test.ts
Tests: 39 passed, 39 total
Time: 0.818 s
```

---

## Command output — Node 24.22.3

```
bun run lint     → Exit 0. All matched files use Prettier code style.
bun run typecheck → Exit 0. No errors.
bun run test -- aiPrompt --ci → 39 passed, 0 failed, 0.818 s
```

---

## Not checked
- Full test suite
- Real device — pure function

## Risks
- None. Same pattern as K1 and K2.

---

```
TASK: KF2
BRANCH: kiro/KF2-k3-control-chars
BASE: ec12545
FILES CHANGED:
  apps/mobile/__tests__/aiPrompt.test.ts
  apps/mobile/src/ai/aiPrompt.ts
  docs/handoff/evidence/K3.md  (carried, unchanged)
  docs/handoff/evidence/KF2.md (new)
GAPS CLOSED:
  GAP-KF2-01 MEDIUM: control characters in prompt
    Tests: 3 tests (newline, carriage return, null byte)
    BEFORE: 3 failed, 36 passed. AFTER: 39 passed, 0 failed.
COMMAND OUTPUT:
  lint → Exit 0 | typecheck → Exit 0 | 39/39 passed, 0.818 s
NOT CHECKED: full suite, real device
RISKS: none
STATUS: READY FOR REVIEW
```
