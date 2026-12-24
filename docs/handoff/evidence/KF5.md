# KF5 Evidence — K7 Proof and Honest Limits

**Task:** KF5
**Branch:** kiro/KF5-k7-proof
**Base:** bb4e174 (origin/kiro/K7-favourites)
**Node:** v24.22.3

---

## Problem

1. `addFavourite` accepted control characters in reportId and title.
2. K7 evidence marked 6 gaps CLOSED without before/after test proof.
3. Evidence did not clearly state that favourites are in-memory only and
   lost on app restart.

---

## Files changed

| File | Action |
|---|---|
| `apps/mobile/src/offline/favourites.ts` | MODIFIED — control char check in reportId + title |
| `apps/mobile/__tests__/favourites.test.ts` | MODIFIED — 2 new control char tests |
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
are reset to their defaults. This is intentional at this stage.
Persistent storage is S1 (Claude task, gated on G-D13).

The folder is named `offline/` to indicate it is the offline-first layer
of the data stack. The name does not imply persistence — it reflects the
architectural position (local, offline-capable layer, no network calls).
Renaming the folder is a separate owner decision, not a code change.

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

## Gaps closed (Rule 2)

### GAP-KF5-01 — MEDIUM: reportId accepts control characters

**Test:** `returns ok:false when reportId contains a newline character`

### GAP-KF5-02 — MEDIUM: title accepts control characters

**Test:** `returns ok:false when title contains a newline character`

**BEFORE (tests added, no fix in source):**
```
FAIL __tests__/favourites.test.ts
  ✕ returns ok:false when reportId contains a newline character (2 ms)
  ✕ returns ok:false when title contains a newline character (9 ms)
Tests: 2 failed, 36 passed, 38 total
```

**AFTER (control char checks added):**
```
PASS __tests__/favourites.test.ts
Tests: 38 passed, 38 total
Time: 2.882 s
```

---

## Original K7 gaps — proof statement

6 gaps from K7 were marked CLOSED. Code and tests written together.

| Gap | Test name | Current result |
|---|---|---|
| GAP-01: runtime type check | `returns ok:false when reportId is a number` | PASS |
| GAP-02: idempotent add | `idempotent add — same reportId twice does not duplicate` | PASS |
| GAP-03: clearFavourites on sign-out | `clearFavourites empties the list` | PASS |
| GAP-04: favourites limit | `returns ok:false when favourites limit is reached` | PASS |
| GAP-05: pageSize validation | `returns ok:false when pageSize is invalid` | PASS |
| GAP-06: mutation safety | `getFavourites returns a copy — mutations do not affect store` | PASS |

---

## Command output — Node 24.22.3

```
bun run lint     → Exit 0
bun run typecheck → Exit 0
bun run test -- favourites --ci → 38 passed, 0 failed, 2.882 s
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
  GAP-KF5-01 MEDIUM: reportId control chars — BEFORE 2 failed / AFTER 38 passed
  GAP-KF5-02 MEDIUM: title control chars   — BEFORE 2 failed / AFTER 38 passed
  GAP-01–06 original K7: test names confirmed in table above
COMMAND OUTPUT:
  lint → Exit 0 | typecheck → Exit 0 | 38/38 passed, 2.882 s
NOT CHECKED: full suite, persistent storage (S1 gated)
RISKS: in-memory only — data lost on restart (intentional, documented)
STATUS: READY FOR REVIEW
```
