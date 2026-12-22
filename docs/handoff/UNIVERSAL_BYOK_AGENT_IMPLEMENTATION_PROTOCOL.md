# Universal BYOK Agent Implementation Protocol

**Rule of the system:** Claude writes the engineering assignment once. Any compatible bring-your-own-key coding agent executes it. Claude independently reviews the result. Mama controls acceptance.

- **Date:** 22 Dec 2026. Policy and roles: [MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md](./MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md).
- **Shared source of truth:** repository files, the task packet, Git commits and test output. Nothing depends on any model's memory, any IDE's internal command or another agent's chat.
- **How to use:** (1) Claude produces a *task packet* (§3). (2) Save it as a file in the worktree, or paste it whole into the agent. (3) The agent follows the *agent prompt* (§4) and returns a *handoff* (§5). (4) Paste the handoff and run `git diff` for Claude (§6).

## 1. Tool compatibility (from public documentation; none of these tools is installed on this Mac yet)

| Tool | Local Ollama | Custom OpenAI-compatible URL and key | Notes | Status |
|---|---|---|---|---|
| **OpenCode** | Yes, via an OpenAI-compatible provider ([Ollama guide](https://docs.ollama.com/integrations/opencode)) | Yes, `baseURL` can be set for any provider ([providers](https://opencode.ai/docs/en/providers/)) | Terminal agent. Public reports of tool-call or file-write trouble with some local models: test with a trivial edit first. Behind a reverse proxy, streaming can hang ([issue](https://github.com/anomalyco/opencode/issues/39357)). | Recommended primary |
| **Kiro** | Not verified | Not verified | Spec-driven IDE; provider support unknown. Verify in its settings before relying on it. | Unverified |
| **Hero** | Not verified | Not verified | Could not identify this tool from public sources under that name; confirm which product you mean. | Unverified |
| **cmux** | n/a (terminal workspace) | n/a | Runs other agents in panes. Adds nothing for one writer. | Optional |
| **9router** | n/a (gateway) | Fronts cloud providers | Past critical flaw fixed in 0.4.60 ([VulnCheck](https://www.vulncheck.com/advisories/9router-before-remote-code-execution-via-default-password)); installed version unknown. | Not yet |
| Other agents (Aider, Continue, Cline, and similar) | Most do | Most do | Not checked individually. If it takes a base URL, a key and a model name, the packet works unchanged. | Unverified |

**Cost classes (never mix them up):**

| Class | Example | Cost | Limit |
|---|---|---|---|
| Local inference | Ollama on this Mac | No model API charge (your electricity and time) | RAM and speed only |
| Free-tier cloud | A provider's free plan | No charge | Rate and daily caps, set by the provider and changeable. **Never called unlimited.** |
| Paid BYOK | Your own paid API key | Per token | Your budget. Needs your approval first (GD-08). |
| Subscription-only agent feature | A vendor's built-in agent | Plan fee | Usually not usable with your own keys. |

## 2. Provider configuration examples (no real keys; use environment variables)

**Ollama, local (OpenCode `~/.config/opencode/opencode.json`):**

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "ollama": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Ollama (local)",
      "options": { "baseURL": "http://localhost:11434/v1" },
      "models": { "qwen2.5-coder:3b-instruct-q4_K_M": { "name": "Qwen2.5-Coder 3B" } }
    }
  }
}
```

Start Ollama with a small context and one model: `OLLAMA_CONTEXT_LENGTH=8192 OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_NUM_PARALLEL=1 ollama serve`. Confirm those variable names with `ollama serve --help` or the docs for your installed version.

**Any OpenAI-compatible cloud API (same shape, key from the environment):**

```json
{
  "provider": {
    "mycloud": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "My approved provider",
      "options": { "baseURL": "https://<provider-host>/v1", "apiKey": "{env:MYCLOUD_API_KEY}" },
      "models": { "<model-id-from-provider>": { "name": "<label>" } }
    }
  }
}
```

Set the key in your shell profile or the tool's secret store (`export MYCLOUD_API_KEY=...`). Never put the key in the packet, the repo or a commit. Check the exact `{env:...}` syntax against your OpenCode version.

## 3. Task packet template (Claude fills this; copy the whole block)

```text
# TASK PACKET
1. TASK ID / TITLE:        <MOB-xx — short title>
2. BUSINESS OBJECTIVE:     <one or two sentences, plain language>
3. AUTHORITATIVE REFS:     <file paths of requirements/decisions to read, e.g. docs/handoff/GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md §3>
4. REPOSITORY AND SCOPE:   repo <name>; product <Mobile>; you may edit ONLY: <exact file list or folders>
5. BRANCH / BASE COMMIT:   create worktree + branch task/<ID>-<slug> from base <SHA>
6. FILES TO INSPECT FIRST: <paths>
7. REQUIRED IMPLEMENTATION: <numbered, concrete steps>
8. EXPLICIT EXCLUSIONS:    <what not to touch or decide>
9. ARCHITECTURE/SECURITY CONSTRAINTS: <rules that must hold>
10. ACCEPTANCE CRITERIA:   <testable statements>
11. REQUIRED TESTS:        <test file(s), what each proves, one negative case at least>
12. COMMANDS TO RUN:       <exact commands, run from <dir>, with Node version>
13. GIT RESTRICTIONS:      commit locally only; do not push, merge, amend, force, or touch other branches; stay inside the allowed files
14. EVIDENCE TO RETURN:    the handoff in the template (section 5), the output of `git diff <base>..HEAD --stat`, and the commit SHA
15. HANDOFF:               write docs/handoff/evidence/<ID>.md using the template; then stop and wait for review
```

## 4. Universal implementation-agent prompt (paste with the packet; works in any agent)

```text
You are an implementation engineer on a production ERP codebase. A senior reviewer will inspect your work independently. You are not allowed to approve your own work.

Follow these steps in order. Stop and report instead of guessing if any step fails.

1. Read docs/handoff/AGENT_ROLE_BRIEFING.md (section 1), AGENTS.md, CLAUDE.md and docs/handoff/SHARED_ENGINEERING_CONTROL.md (sections 1, 3 and 13). Read the files the packet lists.
2. Run `git status` and `git branch --show-current`. If there are changes you did not make, stop and report.
3. Create the worktree and branch named in the packet from the base commit. Work only there.
4. Use Node 24 for the Mobile app (`node -v` must print v24.x). If not, switch (`nvm use 24`) before running anything.
5. Implement the smallest correct change that meets the acceptance criteria. Edit only files in the allowed list. If you need another file, stop and report.
6. Do not add dependencies. Do not change configuration, lockfiles, CI, contracts or other products. Do not invent business rules, prices, formulas or API shapes. If a requirement is missing or unclear, stop and list the question.
7. Never read or print secrets. Never place keys, tokens or customer data in any file.
8. Write the tests the packet requires. Include at least one test that fails if your logic is broken (try breaking it once to prove it, then restore).
9. Run the packet's commands. Report the exact output lines (pass counts, failures). Do not summarize failures away. Do not skip, disable or loosen any existing test.
10. Commit locally with a message "type(scope): what and why". Do not push.
11. Write the handoff file from the template with true results only: failed or skipped checks must be listed. Write "NOT RUN" for anything you did not run.
12. Stop. Do not mark anything VERIFIED. Wait for review.
```

## 5. Implementation handoff template (the agent fills it; Claude reads it last)

```text
# HANDOFF <TASK ID>
Model and tool (name, version, quantization, context):
Branch / base SHA / commit SHA:
Files changed (from `git diff --stat`):
Decisions I made and why:
Commands run and exact results (pass/fail counts, Node version):
Tests added (name, what each proves, negative case):
Failed, skipped or NOT RUN checks:
Known limitations and remaining risks:
Questions for the owner:
I did not: push, merge, add dependencies, touch files outside the list, change other tests.   [yes / no + detail]
```

## 6. Claude review procedure and prompt (paste to Claude with the handoff and `git diff`)

```text
Review task <ID> as an independent principal engineer. Do not trust the handoff.
Inputs: the task packet, the handoff, the branch name and base SHA.
1. Diff the branch against the base. Flag any file outside the allowed list.
2. Read every changed line. Check requirement fit, architecture, security and tenant isolation, data integrity, error handling, performance, accessibility, maintainability.
3. Re-run lint, typecheck and the full test suite on Node 24, warm and with --no-cache. Compare with the handoff.
4. Break the new logic once (mutation check) and confirm a test fails.
5. Look for: new dependencies, loosened or disabled tests, raised timeouts, any/ts-ignore, secrets, unrelated edits, invented rules.
6. Output: verdict (APPROVED / APPROVED WITH CONDITIONS / CHANGES REQUIRED / BLOCKED), findings by severity with exact fixes, evidence, and the status to record.
```

## 7. Optional preliminary reviewer prompt (a different model from the implementer)

```text
You are reviewing a diff you did not write. Read the packet and the diff only. List concrete defects, missing tests and scope violations, each with file and line. Do not edit any file. Do not say "looks good" without listing what you checked.
```

## 8. Test and validation prompt (for a model asked only to add or fix tests)

```text
Add tests for <function/screen> as specified. Rules: test behaviour, not implementation details; include one failing-path test; do not weaken or delete existing tests; do not mock the code under test; after writing, break the code under test in one place and confirm at least one new test fails, then restore it. Report exact counts.
```

## 9. First task packet, filled in: MOB-A1

```text
# TASK PACKET
1. TASK ID / TITLE:        MOB-A1 — Accessibility guard: 320 dp width and 200% text
2. BUSINESS OBJECTIVE:     Mobile screens must stay usable on a small phone and when the user raises system text to 200%. Add automatic checks so a later change cannot silently break this.
3. AUTHORITATIVE REFS:     docs/handoff/MOBILE_V1_IMPLEMENTATION_COMPLETION_REPORT.md (M5 row), apps/mobile/src/theme/platform.ts, apps/mobile/__tests__/safety.test.ts (style to copy)
4. REPOSITORY AND SCOPE:   Mobile app. You may create ONLY apps/mobile/__tests__/a11yTextScale.test.tsx and docs/handoff/evidence/MOB-A1.md. You may NOT edit any other file in this task.
5. BRANCH / BASE COMMIT:   worktree + branch task/MOB-A1-a11y-guard from the current head of agent/antigravity-implementation (Claude gives the SHA when assigning)
6. FILES TO INSPECT FIRST: apps/mobile/src/theme/platform.ts (maxFontMultiplier), apps/mobile/__tests__/safety.test.ts, apps/mobile/__tests__/creditWallet.test.tsx (how screens are rendered with ThemeProvider), app/ and src/components/
7. REQUIRED IMPLEMENTATION:
   a. Static guard: scan every .ts/.tsx under apps/mobile/app and apps/mobile/src. Fail if any file contains allowFontScaling={false}.
   b. Static guard: every maxFontSizeMultiplier value must be platformAdapter.maxFontMultiplier (no hard-coded numbers). Read the adapter value and assert it is at least 2 for both platforms. If it is below 2, do NOT change it: report it.
   c. Static guard: fail on any style `width:` literal of 300 or more in app/ and src/components/ (src/theme/platform.ts is excluded).
   d. Render check: mock useWindowDimensions to width 320, height 640, fontScale 2. Render the CreditBalanceCard and the AI tab in mock reports mode and assert the main text and the retry/state controls are present.
8. EXPLICIT EXCLUSIONS:    No layout fixes, no edits to source files, no dependencies, no snapshot tests, no claim that this proves real on-device layout.
9. CONSTRAINTS:            Node 24. Jest cannot measure real layout; say so in the test file header comment.
10. ACCEPTANCE:            New test file passes; the full suite passes; breaking one rule (for example adding allowFontScaling={false} to a scratch copy of one component, then removing it) makes the guard fail.
11. REQUIRED TESTS:        4 groups above; at least one negative case proving the scanner can fail (feed the scanner a string containing the forbidden pattern).
12. COMMANDS:              cd apps/mobile && node -v && bun run lint && bun run typecheck && bun run test -- --ci --maxWorkers=2 && bun run test -- --ci --no-cache --maxWorkers=2
13. GIT:                   commit locally on the task branch; no push
14. EVIDENCE:              handoff file docs/handoff/evidence/MOB-A1.md plus git diff --stat and the SHA
15. HANDOFF:               stop and wait for review
```

If the 3B model cannot finish the scanner in two attempts, report it; Claude then finishes it. Do not let the model "fix" source files to make its own test pass.

## 10. Session handoff template (end of any session, any agent)

```text
# SESSION HANDOFF — <date> — <agent/model>
Branch and head SHA (pushed? yes/no):
Task IDs touched and status word for each:
Commands last run and results:
Uncommitted changes (list) — never leave work only in a chat:
Blockers and owner questions:
Next single step:
Who is the Git writer now:
```

Save it as the next numbered file in `docs/handoff/evidence/` and update the control file §13.

## 11. Claude resumption procedure

1. Read [SHARED_ENGINEERING_CONTROL.md](./SHARED_ENGINEERING_CONTROL.md), the newest session handoff and each pending task handoff.
2. `git fetch`, then compare every task branch to its base. Do not trust the handoff's SHA; check it.
3. Review in this order: security-sensitive tasks first, then others (policy §9).
4. Record verdicts in [CLAUDE_REVIEW_FINDINGS.md](./CLAUDE_REVIEW_FINDINGS.md) and the control file. Only then does the Git writer merge and push.
5. Anything Claude wrote itself stays `FIXED`, never `VERIFIED`, until another reviewer confirms.

## 12. First-day setup checklist (about 90 minutes, mostly downloads)

| # | Step | Check | Done |
|---|---|---|---|
| 1 | Connect the external SSD; confirm it appears under `/Volumes` | `ls /Volumes` shows it | |
| 2 | Free internal disk space if needed (11 GiB free now) | `df -h /` | |
| 3 | Install Ollama; set `OLLAMA_MODELS` to a folder on the SSD; quit and restart Ollama | `ollama list` works | |
| 4 | `ollama pull qwen2.5-coder:3b-instruct-q4_K_M`; then `ollama show` and note the digest | about 1.9 GB downloaded | |
| 5 | Quick smoke test: `ollama run` a one-line question; watch memory pressure stays green | Activity Monitor | |
| 6 | Install OpenCode; create the config from §2 | `opencode` starts and lists the model | |
| 7 | Trivial edit test in a scratch folder (not the repo): ask it to create a file | File really appears | |
| 8 | Install Node 24 (`nvm use 24`) and `bun`; confirm `node -v` | v24.x | |
| 9 | Create the worktree and branch for MOB-A1 from the SHA Claude gives you | `git worktree list` | |
| 10 | Paste the §4 prompt plus the §9 packet into OpenCode | Agent starts by reading AGENTS.md | |
| 11 | When it stops, give Claude the handoff and `git diff <base>..HEAD` | | |
| 12 | Do not install 9router, cmux or any gateway today | | |
