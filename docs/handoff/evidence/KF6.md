# KF6 Evidence — K8 Correct the Count and Mark the Dependency

**Task:** KF6
**Branch:** kiro/KF6-k8-evidence
**Base:** 9c0feaa (origin/kiro/K8-hardening)
**Node:** v24.22.3

---

## Problem

1. K8 evidence stated 22/22 tests. The real count is 270/270 (all modules).
2. Evidence did not state that K8 cannot merge as a standalone task.

---

## Files changed

| File | Action |
|---|---|
| `docs/handoff/evidence/K8.md` | UPDATED — corrected count, merge constraint added |
| `docs/handoff/evidence/KF6.md` | CREATED — this file |

The 13 source/test files are carried from the K8 branch. KF6 did not modify them.

---

## Rule 1 — file scope

The diff includes all 13 source files from K8 (they are part of the branch,
not changed by KF6) plus the two evidence files KF6 created/updated.
KF6's own changes: K8.md update + KF6.md creation only.

---

## Correction made

**Original K8.md stated:** 22/22 tests passed.

**Corrected:** 22 is the count for `hardening.test.ts` only.
Full run across all 7 modules on this branch:

```
bun run test -- "exportJob|aiPrompt|validateFeedback|chartFrame|favourites|shareOptions|hardening" --ci

Test Suites: 7 passed, 7 total
Tests:       270 passed, 270 total
Time:        8.264 s
Node:        v24.22.3
```

**Merge constraint added:** K8 carries K1–K7 source files and cannot merge
standalone. It must merge only after K1–K7 are merged, and only
`hardening.test.ts` is the new addition.

---

```
TASK: KF6
BRANCH: kiro/KF6-k8-evidence
BASE: 9c0feaa
FILES CHANGED: docs/handoff/evidence/K8.md (updated), docs/handoff/evidence/KF6.md (new)
GAPS CLOSED:
  Wrong test count corrected: 22 → 270 (full branch), 22 (K8's own tests)
  Merge constraint documented: K8 must not merge standalone
COMMAND OUTPUT:
  270/270 tests across 7 modules, 8.264 s, Node 24.22.3
NOT CHECKED: nothing further
RISKS: none — evidence-only change
STATUS: READY FOR REVIEW
```
