# Kiro start here

Written for: Kiro (the implementer), with the owner Sathvik and ChatGPT (the guide). Claude reviews later, after its weekly reset.

## 1. Read Git first (every session, in this order)

```bash
git fetch origin
git checkout -B kiro/work origin/agent/antigravity-implementation
git log -1 --stat --format='%h %s'
```

The latest commit is the newest truth. Read what it changed before anything else. If it conflicts with this file, Git wins and you report the conflict.

## 2. Read the Kiro pack (in this order, no others)

1. `docs/handoff/milestone.package.md`: the entry point, gates and milestone table.
2. `docs/handoff/KIRO_MILESTONE_LEVELS.md`: the levels and stop rules.
3. `docs/handoff/KIRO_MILESTONE_QUEUE.md`: your queue. Start at K1.
4. `docs/handoff/KIRO_MILESTONE_PACKETS.md`: only when a packet is named (B1, S1, A1, A2). These are gated.

Do not read `HANDOFF.md`, `docs/handoff/SHARED_ENGINEERING_CONTROL.md` or the older `AGENT_ROLE_BRIEFING.md` / `AGENT_PROMPT_SHORT.md` for your task. They describe an older multi-agent setup and some lines are out of date for Kiro.

## 3. What you do now

- **Current work: K1 only.** Share options logic, from the queue: pure function, WhatsApp and email only, in `apps/mobile/src/share/shareOptions.ts` with its test. Fail closed on bad input. Test every combination.
- **No gate is needed for K1.** Gated work (B1, S1, A1, A2) does not start until the owner closes its gate by a commit to `milestone.package.md`. Until then, if a task says a gate is closed, stop and report.
- Do the queue in order: K1, K2, K3, K4, then K5 only after K1 is merged, then K6 to K9.

## 4. Git rules

- Branch per task: `kiro/<ID>-<slug>`, for example `kiro/K1-share-options`. Branch from the latest `origin/agent/antigravity-implementation`.
- Small commits, each one logical change. Commit messages in the form `type: description`.
- Push only your `kiro/*` branch. Never push to `main`. Never merge. Never force-push. Never rewrite history.
- Never change `docs/reconciliation/V3_6_RECONCILIATION_AUDIT.md`.
- Never add personal paths, email addresses, tokens or real data to any file.

## 4a. Rules added after Claude's K1 review (mandatory from K2 onwards)

These four rules were set by Claude after reviewing K1. They apply to every task from K2 onwards.

1. **Touched files must match the task exactly.**
   Kiro may only change the files named in its task packet.
   Every review starts with a file-list check against the base commit.
   If a file not listed in the task needs to change, stop and ask the owner first.

2. **Never touch protected files without owner approval.**
   `CLAUDE.md`, `AGENTS.md`, anything under `docs/agent-standards/`,
   and any other project-wide config file may not be changed on a task branch.
   Infrastructure changes go on a separate branch (`kiro/agent-standards-setup`)
   and need explicit owner approval before merge.

3. **No home-directory paths or external repo names in evidence files.**
   Evidence files at `docs/handoff/evidence/<ID>.md` must contain only
   repo-relative paths. No `~/.agents/`, no `~/.kiro/`, no references to
   external repos by name. These paths mean nothing to anyone else reviewing
   the repo and leak machine-specific information.

4. **A gap is CLOSED only when a named test proves it.**
   A gap in the evidence file may only be marked CLOSED when:
   - A test exists that failed before the fix was applied, and
   - That same test passes after the fix.
   The test name must be stated in the CLOSED entry.
   "Handled in code" without a test is OPEN, not CLOSED.

## 5. Done means

- Lint, typecheck and tests pass on Node 24 (`nvm use 24`), and you paste the actual command output.
- Write `docs/handoff/evidence/<ID>.md` on your branch: what changed, the exact commands run, their output, and anything not checked.
- Never write "verified", "approved" or "production ready" for your own work. Only the owner and Claude can move a task forward.

## 6. Stop and report when

- A gate in the pack is closed and the task needs it.
- A task needs a business rule, a price, a formula, or a chart definition. Those belong to the owner (D3). Do not invent them.
- A test fails and you cannot find the cause in one pass.
- The scope grows beyond the task's listed files.

## 7. Report block (end every task with this)

```text
TASK: <ID>  BRANCH: kiro/<ID>-<slug>  BASE: <commit hash>
CHANGED FILES: <list>
COMMANDS RUN AND OUTPUT: <paste>
NOT CHECKED: <list>
RISKS AND ASSUMPTIONS: <list>
STATUS: READY FOR REVIEW (or BLOCKED: <reason>)
```
