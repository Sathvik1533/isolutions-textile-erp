# PR Review Findings and Merge Strategy

- **Date:** 22 Dec 2026. **Reviewer:** Claude. **Method:** read the actual PR diffs, file lists, code and contracts on GitHub; trial merges with `git merge-tree` (read-only, exit codes checked); field-by-field comparison of Mobile types against the contract. PR descriptions were used only as a starting point.
- **Status:** `PROPOSED`. **Nothing was merged, retargeted or edited on GitHub by this document.** Replaces the earlier merge-plan draft (single source of truth).
- **Owner direction applied:** do not merge everything together; do not merge another author's work only because it is marked Ready; do not merge #77 until its contract conflict is resolved.

## 1. Findings per PR

| PR | Verdict | Evidence | Limits of that evidence |
|---|---|---|---|
| **#70** Mobile report list and search (MR1) | **Recommend merge** | Changes only `apps/mobile/` (17 files); no `services/` or contract files. All 8 CI checks pass. Its 22 report types match the corrected contract (#76) **field for field**, no differences either way. All 10 report API paths the app uses exist in the backend routes. Trial merge with #66 and with #76: clean. | Field **names** only: nested types, required-ness and enum values were not compared. Mocks only; no live run. Its own test counts (282) are older than the current 532. |
| **#73** Mobile grid, tree, tabs (MR1, stacked on #70) | Recommend after #70, **lower confidence** | CI green; its code is the base of the Mobile branch (532 tests pass on top of it). | I did not review its code line by line in this pass. |
| **#75** Mobile discovery docs | **Recommend**, after publishing the local commit | Remote branch is an ancestor of local commit `2a85f46`, so a push is a fast-forward that overwrites nothing. Local commit adds 10 files and updates `HANDOFF.md`; result is 33 files vs `main`. `V3_6_RECONCILIATION_AUDIT.md`, `AGENTS.md`, `CLAUDE.md` are byte-identical to the Mobile-branch copies. Local commit vs `main`: clean. | Content is proposals and notes, not code. The owner still reads and approves. |
| **#59** Decisions 74, 75, 77 | **Recommend merge** | The diff adds exactly three rows to `docs/DECISIONS.md`: **#74** (Supabase for development only; says it replaces the "no Supabase" part of #44 and #50; production stays Azure), **#75** (Claude builds T13a while Codex is paused; "Approved (Sathvik, 19 Dec 2026)"), **#77** (Claude builds M3 in `services/core`; "Approved (Sathvik, 20 Dec 2026)"). The **title is right**; the PR **body omits #77**, a text gap only. Consistent with the register on `main` (ends at #73) and with project rule `CLAUDE.md` (Azure primary, Supabase alternative). | There is **no decision #76** anywhere on any remote branch: a numbering gap to ask the owner about. The name "decision 77" also collides with PR #77 (credits), which is confusing but harmless. |
| **#74** T14 sync alerts | **Defer** | Touches only `connector/` and `services/ai-sync/` (17 files, one ai-sync migration). Nothing in Mobile. Stacked on #72, which is stacked on #65, #64, #61, #60: five unmerged PRs. Trial merge with #76 and #77: clean. | Not needed for Mobile M3 to M5: Mobile reads reports from the cloud database, and the synthetic seed is enough until real sync exists. |
| **#77** AI credit wallet | **Do not merge yet** | Conflicts with **every** reports PR (even #66) in `services/core/core/settings.py`, `tenancy.py`, `urls.py`, `pyproject.toml`. Wallet shape is the approved whole-credit model `{credits, reserved, available}`; Mobile's client parses exactly this. | The conflicts are additive, but `tenancy.py` holds tenant-isolation settings and needs a security read. |

## 2. #77: reservation expiry, analysed (15 minutes is a placeholder)

**What the code does:** `DEFAULT_TTL = 15 minutes`; `reserve` holds credits; `commit` charges once; `release` refunds; `release_expired` frees holds past their expiry; a held reservation **can still be committed until a sweep releases it**; commit after release is a conflict. Every write takes a per-tenant advisory lock for its transaction. **Nothing calls `release_expired` yet**, there is **no lazy expiry**, and `trial` exists as a grant kind but **no code issues the one-time 15 free credits** or checks eligibility.

| Scenario | Is 15 minutes safe? | Risk |
|---|---|---|
| Normal task (NFR N15: 8 to 15 s) | Yes, far above p99 | None |
| Slow task (provider retries, queue backlog) | Only if the sweep has not run | After the sweep releases the hold, the late `commit` conflicts: result delivered with no charge, or an error, and the credits were free for another task meanwhile (spend above balance) |
| Worker crash or abandoned task | Credits stay held up to 15 minutes | Acceptable, but with no sweep running they would stay held **forever** |
| Retry of the same task | Safe if the retry reuses the same `task_id` | A new id would double-hold |
| Concurrency | Per-tenant advisory lock is correct | Keep the lock short; never hold it across a model call |

**Recommended policy (engineering; numbers are placeholders that T20 benchmarks should set):**
1. **TTL is a safety net, not a timeout.** Make it per task kind and read from configuration, never hard-coded: TTL about three times the task's hard deadline (for example a 5 minute deadline gives 15 minutes).
2. **Heartbeat:** an `extend(task_id)` call keeps a hold alive while a worker is running, with a maximum total lifetime. The sweep never releases a hold whose task is still running.
3. **Sweep every minute** (beat) **and lazy release** at the start of `reserve` and `balance` inside the tenant lock, so a dead scheduler cannot strand credits.
4. **Late commit:** if a task finishes after its hold was released, `commit` re-reserves atomically within a grace window. If the balance is gone, the outcome is a business rule (decision D11).
5. **Retries** reuse the `task_id`; the client `Idempotency-Key` maps to it (see the contract proposals). The ledger's unique `(tenant, kind, reference)` already makes a duplicate charge impossible.
6. **Tests required:** expiry boundary (just before and after), commit racing the sweep (deterministic, barrier-based), heartbeat extension, late commit with and without balance, retry with the same id, lazy release.

**Owner decision D11 (new):** when a task completes after its hold expired and the balance is no longer enough, which outcome do you want: (a) deliver the result and record a one-credit shortfall for reconciliation, (b) refuse to deliver, or (c) allow at most one credit of overdraft per task. I recommend (a) with a visible audit entry, because the project rule is "one completed usable task equals one credit" and silently dropping a finished result hurts trust.

**Shared wallet across four products:** wallet code exists only in `services/core` (the ledger), the contract, and Mobile's read-only client; there is no wallet code in any other product in this repository. In V1 one customer account equals one tenant (OD-14), and the ledger lives in each tenant's own database (ADR-61), so one wallet per account is authoritative as long as Desktop, Web and the Website spend only through the core API. **Not yet true in code:** the one-time 15 free credits (a `trial` grant) and the eligibility check across products (OD-12) are not implemented in this slice; the Website's public visitor budget is separate and is not in this ledger.

## 3. Dependency graph

```text
main
 ├─ #59 decisions 74/75/77 (docs/DECISIONS.md)         independent
 ├─ #75 mobile discovery docs (+ local 2a85f46)        independent; 33 files after push
 ├─ #70 MR1 report screens ── #73 MR1 grid/tree/tabs   Mobile only
 ├─ #66 T07 ─ #67 T08 ─ #68 T09 ─ #69 T10 ─ #71 T11 ─ #76 contract fix   (each based on the previous)
 ├─ #77 T19 credits   CONFLICTS with #66..#76 in 4 core files
 ├─ #60 T13a ─ #61 ─ #64 ─ #65 ─ #72 ─ #74            sync/connector/alerts, not Mobile
 ├─ #57 ─ #58 auth schema rename, Supabase dev DB       not Mobile
 ├─ #62, #42, #29                                       not Mobile
 └─ #78 Mobile CI draft (this work)                     never merge
Mobile branch agent/antigravity-implementation is cut from #73's head; vs main: clean.
```

| PR | Base | Head | Depends on | Touches | Needed for Mobile M3 to M5 |
|---|---|---|---|---|---|
| #59 | main | docs/decision-74-supabase | none | DECISIONS.md (+3) | No (records decisions) |
| #75 | main | docs/mobile-discovery-and-handoff | none | docs, HANDOFF, AGENTS, CLAUDE | No |
| #70 | main | feat/MR1-mobile-reports | none | apps/mobile | Yes (already in the branch) |
| #73 | feat/MR1-mobile-reports | feat/MR1-t09-t11-grid-tree-tabs | #70 | apps/mobile | Yes |
| #66 to #71 | main, then each previous | feat/T07 to feat/T11 | previous PR | services/core reports app, contract | **Yes for live reports** |
| #76 | feat/T11-report-favourites | chore/M3-report-contract | #71 | openapi, temp_dtos, contracts.py | **Yes** |
| #77 | main | feat/T19-credit-ledger | none, but conflicts with #66 to #76 | services/core billing, tenancy, contract wallet | Yes for the live balance |
| #72, #74 | feat/T14-control-commands; feat/T13-scheduled-sync | feat/T13-scheduled-sync; feat/T14-alerts-version | #65 chain; #72 | ai-sync, connector | No |

**API contract dependencies:** reports routes and shapes: #66 to #71, fixed by #76 (Mobile types already match). Wallet shape: #77 changes `BillingWallet` from INR amounts to whole credits. Both edit `packages/contracts/openapi/v1.json`; the file merged without conflict, the Python files conflict.
**Database dependencies:** #66 to #71 add `core.reports` migrations; #77 adds `core.billing` 0001 and 0002 (including forced row-level security); #74 adds one ai-sync migration (0007). Reports and billing are separate apps; both register tables in the tenant router in `tenancy.py` (the conflict).

## 4. Required merge order and checks

| Step | Merge | After the merge, run |
|---|---|---|
| 1 | **#59** | `python3 scripts/check_repo.py .`; decision register reads 74, 75, 77 |
| 2 | **#75** (after the push below) | `check_repo.py`; confirm audit hash `ed58bbdd…` unchanged |
| 3 | **#70**, then **#73** (retarget #73 to `main` after #70) | Mobile gates on `main`: lint, typecheck, Jest warm and `--no-cache`, audit (note: the `plist` audit failure already exists, D10) |
| 4 | **#66, #67, #68, #69, #71, #76**, one at a time, retargeting the next to `main` each time | core: `pytest -q`, `ruff check`, `ruff format --check`, `mypy`, `makemigrations --check`, RLS tests; after #76: Mobile suite plus a live smoke against the local stack |
| 5 | **#77 after its author rebases** onto the new `main` | same core gates plus the billing tests; Claude reviews `tenancy.py` and the wallet contract before merge |
| Deferred | #72, #74 and the rest of the sync, connector and auth-schema stacks | not part of this decision |

**Method:** merge commits, not squash, for stacked PRs (squashing the bottom PR breaks the next one). Draft PRs must be marked Ready by their author or the owner. PRs that show "behind" (#29, #57, #59, #60, #62) need "Update branch", which is not a conflict. **Needs correction or rebase:** #77 (conflicts); #42 (conflicts, unrelated). I merged nothing.

**#77 conflict correction plan (additive):** `settings.py` keep both apps (`core.reports`, `core.billing`) plus `django.contrib.postgres`; `urls.py` keep both route sets; `pyproject.toml` keep both mypy override groups; `tenancy.py` take the union of both hunks, then prove with tests that billing and reports tables both have forced row-level security.

## 5. Publishing the local #75 commit safely

Local commit `2a85f46` exists **only** in the owner's Developer Pack checkout and is **not pushed**. Nothing was lost: it is one commit ahead of the remote branch.
1. Back it up first: `git bundle create <backup folder>/devpack-2a85f46.bundle --all` (run in that checkout).
2. `git push origin docs/mobile-discovery-and-handoff` (a plain push, fast-forward). **Never use `--force`.** If it is rejected, stop and report.
3. Wait for the 5 checks on PR #75, then merge with a merge commit (owner or authorised writer).
4. Then, in the Mobile worktree: `git merge origin/main`. Only `HANDOFF.md` conflicts (the other copies are byte-identical): keep `main`'s version and re-add the Mobile resume blocks.
Pushing needs the owner's explicit "push".

## 6. 9Router decision

**Direct Ollama stays the primary local route** (and supported BYOK endpoints for cloud). 9Router is **not** in the critical workflow. It may be reconsidered only when **all** of these are verified and recorded:
1. The exact release to install is independently compared with the published security advisories (the repository lists many high-severity ones, including remote code execution, authentication bypass and SSRF; fix-version strings are inconsistent, so check each advisory page against the exact version).
2. Authentication is enabled, the default password is changed, `JWT_SECRET` is set, and it binds to localhost only.
3. Provider terms and API-key permissions are checked for each provider. **No premium subscription credential** (Claude, Codex, Copilot and similar) is routed through it without that provider's written permission.
4. Memory use is **measured** on the 8 GB M1 with the 3B model loaded; nothing about this has been measured yet.
5. Tool-output integrity: token compression ("RTK") is off, and request and response logging does not store secrets, so agents can still paste exact command output into their reports.
If it fails any gate, continue with direct Ollama and BYOK.

## 7. Decisions

**Confirmed (recorded in `docs/DECISIONS.md` or by the owner in this session):** #74 Supabase for development only; #75 and #77 builder arrangements; whole-credit wallet model and 15 one-time free tasks (OD-12 to OD-15); the local #75 commit was approved ("yes", 22 Dec).
**Outstanding:** D1 to D10 in [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md); **D11** (late completion after an expired hold, section 2); the owner's "push" for PR #75; which PRs to merge now (this document recommends #59, #75, #70, #73, then the reports stack, then #77 after rebase); the missing decision number #76.
