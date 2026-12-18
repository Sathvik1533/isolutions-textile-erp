# Builder reports (one file per lane)

**Why:** two builders now work at the same time (Antigravity and Codex). If both wrote their report at the top of HANDOFF.md they would conflict on every merge. So each lane owns exactly one report file and nobody else edits it. Claude reads both, reviews, merges, and only then updates HANDOFF.md, PROGRESS.md and TECH-DEBT.md.

| Lane | Builder | Report file | Brief |
|---|---|---|---|
| A | Antigravity | [ANTIGRAVITY.md](ANTIGRAVITY.md) | docs/briefs/T04.md (then T05 to T08 briefs as Claude writes them) |
| B | Codex | [CODEX.md](CODEX.md) | docs/briefs/CODEX-LANE.md (CX1 to CX4) |

## Rules
1. Edit **only your own report file**. Never edit HANDOFF.md, PROGRESS.md, TECH-DEBT.md, LEARNING.md, DECISIONS.md or the other lane's report. Claude reconciles those after review.
2. One section per brief item, newest on top, under a heading `## <ID> <title> — <status>` where status is `WORKING`, `READY FOR REVIEW`, `BLOCKED` or `ACCEPTED` (only Claude writes `ACCEPTED`).
3. Update the section at every stopping point and always when your usage is running low. A stale report is a defect.
4. Keep each section under one page. Link to the PR, do not paste diffs.
5. Never write a secret, token, password, key or real client data in a report, in a PR or in a log you quote.

## Section template (copy it)
```markdown
## <ID> <title> — READY FOR REVIEW
- **Branch / PR:** feat/... , PR #n (DRAFT), head SHA <full sha>
- **Model and tool:** <name>
- **Estimate vs actual:** estimated <x> (CI wait <y>); actual <x'> (CI wait <y'>)
- **Files changed:** <paths only, from git diff --stat origin/main...HEAD>
- **Re-run these (Claude will):** <exact commands, one per line>

| Acceptance row (copied from the brief) | Result | Evidence |
|---|---|---|
| ... | PASS / FAIL / NOT RUN | CI amd64 run link, or "development evidence only" + command + output summary |

- **Real-world tests added** (brief section 5) and the **failing control** that proves each one can fail: ...
- **NOT verified (and why):** ...
- **Production-gap notes** (anything you saw that is not covered by the brief): ...
- **Questions for Claude (blocking):** ... or "none"
- **R2 / spend / real data:** "none needed" or the trigger line you used
```

## What Claude does with a report
Follows docs/briefs/REVIEW-CHECKLIST.md: integrity of the head SHA, re-run of the light checks, CI, security read, real-world probes, negative evidence, verdict (ACCEPT, ACCEPT WITH FIXES, REJECT), merge under DECISIONS #49, then updates the shared docs and marks the section `ACCEPTED`.
