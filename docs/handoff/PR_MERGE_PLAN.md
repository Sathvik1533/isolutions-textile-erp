# Open PR Merge Plan (proposal for the owner; nothing here has been merged)

- **Date:** 22 Dec 2026. **Status:** `PROPOSED`. No PR was merged, changed or retargeted by this document. The owner said "make the git clean by merging all of them". Merging into a public `main` is hard to undo, so this plan lists exactly what would be merged, in which order, and what needs a decision. The literal `git clean` command was **not** run (it deletes untracked files, such as your draft proposal).
- **Live facts (read from GitHub 22 Dec):** `main` requires 3 status checks, 0 reviews, and admins are not enforced. The repository allows merge commits, squash and rebase; "delete branch on merge" is off. Every PR below except #42 and #78 passes all its checks.

## Phases

| Phase | PRs, in order | Kind | State now | Note |
|---|---|---|---|---|
| **1. Docs** | #75, #59, #29 | Docs | #75 ready, #59 ready (behind `main`), #29 draft (behind) | #75 needs the local commit pushed first (not pushed yet; needs your "push"). #59 and #29 need "update branch" and may need to be marked ready. |
| **2. Mobile app (MR1)** | #70, then #73 | Mobile | Both ready, clean | #73 is stacked on #70: after #70 merges, retarget #73 to `main`. |
| **3. Reports backend** | #66, #67, #68, #69, #71, #76 | Backend | All draft, clean, all checks pass | Each is stacked on the previous: merge one, retarget the next to `main`, wait for its 3 checks, repeat. Must be marked "ready" first. #76 fixes the contract. |
| **4. Credits** | #77 | Backend | Draft, clean **against today's main**; **conflicts after phase 3** | Merge phase 3 first, then the author rebases #77 (four additive conflicts: `settings.py`, `tenancy.py`, `urls.py`, `pyproject.toml`). `tenancy.py` holds tenant-isolation settings: Claude reviews that file before merge. |
| **5. Sync, connector, auth schema, CX6** (not Mobile) | #60, #61, #64, #65, #72, #74, #62; #57, #58; #42 | Backend | Mostly draft; #60 ready; #42 **conflicting** | Outside the Mobile task and not reviewed by me. Recommend leaving them to their owner lane (Codex) and merging only when you decide. |
| **Never** | #78 | Mobile CI draft | Draft; its audit check fails (`plist`, decision D10) | Exists only to run CI. Do not merge. |

## How to merge the stacks safely
- Use **merge commits** (not squash) for the stacked reports PRs. Squashing the bottom PR rewrites commits that the next PR is built on and breaks the stack.
- After each merge, retarget the next PR's base to `main` (`gh pr edit <n> --base main`), confirm its 3 required checks pass, then merge. The draft PRs must be marked ready first.
- Phase 2 and 3 do not overlap in files with each other. Phase 4 does overlap with phase 3.
- Do not delete branches yet (setting is off); the Mobile branch is cut from a phase 2 commit.

## Owner's condition (22 Dec): "only merge the PRs if they don't affect the main"

This has two readings and the message was cut off, so I did not merge anything:
- **Reading A (strict): docs-only.** Merge only PRs that change no code: #59 (decision records), #29 (review protocol), and #75 once pushed. Note that #59 records decisions 74, 75 and 77; I cannot tell whether you have approved them.
- **Reading B (safe for main): ready, passing all checks, no conflicts, not a draft.** On today's data that is #70 (Mobile reports, MR1), #75, #59 and #60 (the sync engine, a backend lane I have not reviewed). Drafts, #42 (conflicting), #77 (conflicts after phase 3) and #78 are skipped.
My default is Reading B limited to the Mobile-related PRs: **#70, #75 (after a push) and #59 if you confirm decisions 74, 75 and 77.** Anything touching shared backend services stays out unless you name it.

## What I need from the owner (one confirmation)
Reply with the exact phases to merge, for example: "merge phases 1 to 3 now, hold 4 and 5". Phase 1 also needs your "push" for the local PR #75 commit. I would merge phases 2 and 3 only (Mobile and reports), one PR at a time, and stop at any failing check.

## What it changes for the Mobile work
After phases 2 and 3: live reports against a real backend become possible, draft PR #78's diff shrinks, and the credits conflict (phase 4) is the next blocker for the live balance.
