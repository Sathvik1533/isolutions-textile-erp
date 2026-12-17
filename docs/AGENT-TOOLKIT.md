# Agent toolkit — plugins, skills and their alternatives

Verified on 2026-12-17 with `claude plugin list` on Claude Code 2.1.123 (all rows below show enabled; ECC's hook-off setting still needs confirming in a new session). "Verified" means installed and enabled in the listing. Each tool's behaviour in a real task is **NOT YET EXERCISED** until it's first used.
Rule: install only approved tools, prefer native plugins for general workflows, and use custom skills only for project-specific gaps. Re-verify after any update: `claude plugin list`.

## 1. Installed and verified
| Tool | Version | Scope | Source | Publisher / licence | Hooks / MCP | Responsibility | Commands |
|---|---|---|---|---|---|---|---|
| egm (Elephant-Goldfish Model) | 0.2.0 | user | github.com/google/elephant-goldfish-model | Google / Apache-2.0 | none / none | Critical design reviews and documentation drift detection | `egm-review`, `egm-review-loop`, `egm-drift-report`, `egm-lite`, `egm-brainstorm`, `egm-draft`, `egm-resolve`, `egm-bootstrap` |
| frontend-design | 1.1.1 | user | anthropics/claude-plugins-official | Anthropic | none / none | Visual direction for web UI (combined with `/premium-frontend`) | `frontend-design` skill |
| context7 | 1.0.4 | user | upstash/context7 marketplace | Upstash | none / remote MCP `mcp.context7.com` | Up-to-date library docs | Context7 MCP tools |
| learning-output-style | 1.0.1 | **project** (`.claude/settings.json`) | anthropics/claude-plugins-official | Anthropic | SessionStart (static text, ~3.5 KB) / none | Interactive learning mode in this repo only | automatic |
| pr-review-toolkit | 1.0.1 | user | anthropics/claude-plugins-official | Anthropic | none / none | PR review with specialised agents (code, tests, silent failures, types, comments) | `/review-pr` |
| claude-code-setup | 1.0.1 | user | anthropics/claude-plugins-official | Anthropic | none / none | Recommends Claude Code automations for a repo | `claude-automation-recommender` skill |
| understand-anything | 2.10.6 | **project** | github.com/KnowifyLab/Understand-Anything | KnowifyLab / MIT | PostToolUse(Bash) + SessionStart (graph staleness, daily GitHub release check) / none | Interactive code knowledge graph for onboarding and learning | `/understand` family (see plugin README) |
| feature-dev | 1.0.1 | user | anthropics/claude-plugins-official | Anthropic | none / none | Guided feature build: explore → design → implement → review | `/feature-dev` |
| commit-commands | 1.0.1 | user | anthropics/claude-plugins-official | Anthropic | none / none | Commit, push and PR helpers (we still ask before committing/pushing) | `/commit`, `/commit-push-pr`, `/clean_gone` |
| plugin-dev | 0.1.2 | user | anthropics/claude-plugins-official | Anthropic | none / none | Build our own plugins/skills/hooks | `/plugin-dev:*` skills |
| security-guidance | 2.0.27 | **project** | anthropics/claude-plugins-official | Anthropic (Apache-2.0) | 9 hooks: pattern warnings on edits, LLM diff review when a turn ends, deeper review on `git commit` / MCP none | Catches injection, hardcoded secrets, IDOR, auth bypass in generated code | automatic |
| playwright | unknown | **project** | claude-plugins-official (Microsoft) | Microsoft | none / MCP via `npx @playwright/mcp@latest` (unpinned) | Web browser testing (web app only; Maestro for mobile) | Playwright MCP tools |
| ponytail | 5.4.0 | **project** | github.com/DietrichGebert/ponytail | Dietrich Gebert / MIT | SessionStart, SubagentStart, UserPromptSubmit (local Node scripts, no network; writes a local task ledger in `~/.config/ponytail`) / none | "Lazy senior dev" mode: simplest solution, stdlib first, no unrequested abstractions | `/ponytail`, `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`, `/ponytail-gain`, `/ponytail-task-to-pr`, `/ponytail-help` |
| ecc | 2.2.3 | **project**, **hooks disabled** | github.com/affaan-m/ECC | affaan-m / MIT | 28 hooks available; turned off with `pluginConfigs.ecc@ecc.options.hooks_enabled=false` in `~/.claude/settings.json` (backup: `settings.json.bak-pre-ecc-hooks`) / none | Large library of skills, commands and agents (328 / 99 / 72) | namespaced `ecc:*` commands; browse with `/plugin` |
| claude-mem | 17.13.0 | **project** | github.com/thedotmack/claude-mem | thedotmack / Apache-2.0 | 11 hooks (session start/end, every prompt, tool use, stop) / local worker on localhost | Supplementary session memory: captures tool activity, compresses it with Claude Haiku (your sign-in), injects relevant context next session. Data in `~/.claude-mem` (SQLite). **Telemetry disabled** (`~/.claude-mem/telemetry.json`), cloud sync off, deliverable copies off | memory search tools; web viewer via `npx claude-mem status` port |
| graphify (CLI + skill) | 0.9.110 | user (uv tool `graphifyy`) | github.com/Graphify-Labs/graphify (PyPI) | Graphify Labs / Apache-2.0 | optional git hooks (not installed) / optional MCP (not configured) | Codebase relationship graph; code parsed locally with tree-sitter (no LLM); docs semantic pass uses the session model | `/graphify`, `graphify query`, `graphify path`, `graphify explain`, `graphify update .` |
| rederive (skill) | local copy at 7f43edc (Oct 25; upstream f8f4629) | user skill symlink | github.com/EricJujianZou/rederive | MIT | none | Socratic re-derivation of design decisions | `/rederive` |

Already present and relevant: `superpowers` (systematic-debugging, TDD, verification), `code-simplifier`, built-in `/security-review`, the existing `/code-review` skill, `graphify`, and the Playwright MCP server.

## 2. Custom personal skills (`~/.claude/skills`, project-independent)
| Skill | Why it is custom (gap not covered natively) |
|---|---|
| `/engineering-mentor` | Cumulative learning workflow + LEARNING.md record |
| `/explain-code` | File-level explanation tied to the end-to-end flow + learning log |
| `/trace-data-flow` | Cross-service flow tracing + DATA-FLOWS.md |
| `/production-patterns` | Failure-first pattern selection + PRODUCTION-PATTERNS.md |
| `/ai-feature-review` | AI guardrails, evals, cost, provenance for our AI harness |
| `/model-advisor` | Model tier and effort selection across Claude and Codex |
| `/production-check` | Project gates/NFR evidence table (also covers performance review) |
| `/session-handoff`, `/resume-development` | Claude–Codex continuity through the repo |
| `/premium-frontend` | Mobile-first RN/Expo + web rules, states, quality gates |
| `/mobile-preview` | Start/reuse Expo preview, device connectivity, failure diagnosis, honest visual verification |

## 3. Requested workflows mapped to native tools (no duplicate custom skill)
| Requested | Use instead | Why |
|---|---|---|
| /code-review | `/review-pr` (pr-review-toolkit) or the existing `/code-review` skill | Native multi-agent review already exists |
| /implement-feature | `superpowers` brainstorming → writing-plans → TDD now; `feature-dev` after Phase B | Avoid three overlapping feature workflows |
| /debug-issue | `superpowers:systematic-debugging` | Already installed, same method |
| /security-review | built-in `/security-review`; `security-guidance` only after the Phase C review | Built-in command; custom skill would shadow it |
| /architecture-review | `egm-review` / `egm-review-loop` | Approved EGM role: critical design reviews |
| /performance-review | `/production-check` (measure-first section) | Same evidence discipline |
Portable versions of all of these, for Codex or humans: [ENGINEERING-WORKFLOWS.md](ENGINEERING-WORKFLOWS.md).

## 4. Installed on request, with cautions
| Tool | Caution |
|---|---|
| security-guidance | Sends diffs to Anthropic models through your own Claude sign-in at the end of each turn and on commits (extra tokens, same vendor, no third party). Project scope only. |
| playwright | Overlaps with the Playwright MCP already configured: two browser tools may appear. Runs unpinned `npx @playwright/mcp@latest`. Remove with `claude plugin uninstall playwright@claude-plugins-official --scope project` if confusing. |
| ponytail | Pushes the agent toward minimal code on every prompt. Good against over-engineering; keep in mind our rules still require tests, all UI states and security checks. If it ever fights a project rule, the project rule wins. |
| ecc | Hooks are **off**; verify in a new session with `/hooks` that no `ecc` hooks are listed. If they appear, remove with `claude plugin uninstall ecc@ecc --scope project`. Large skill list adds description tokens: prefer using a handful of its skills. |
| context7 (official) | Not installed: duplicates the Upstash one already enabled. |

## 5. Installation procedures used (official routes only)
```bash
claude plugin marketplace update claude-plugins-official
claude plugin install learning-output-style@claude-plugins-official --scope project
claude plugin install pr-review-toolkit@claude-plugins-official
claude plugin install claude-code-setup@claude-plugins-official
claude plugin install feature-dev@claude-plugins-official
claude plugin install commit-commands@claude-plugins-official
claude plugin install plugin-dev@claude-plugins-official
claude plugin install security-guidance@claude-plugins-official --scope project
claude plugin install playwright@claude-plugins-official --scope project
claude plugin marketplace add DietrichGebert/ponytail
claude plugin install ponytail@ponytail --scope project
claude plugin marketplace add affaan-m/ECC
claude plugin install ecc@ecc --scope project
claude plugin marketplace add KnowifyLab/Understand-Anything
claude plugin install understand-anything@understand-anything --scope project
claude plugin list   # verification
```
Not used: `curl … | bash`, `npx … setup` third-party installers. Hook scripts of ponytail, understand-anything, ECC and security-guidance were read before install.

## 5b. Overlaps resolved (use the first, ignore the rest)
| Job | Use | Ignore (duplicates) |
|---|---|---|
| Session start / end | `/resume-development`, `/session-handoff` | `ecc:resume-session`, `ecc:save-session`, `ecc:checkpoint`, gsd pause/resume, `checkpoint` skill |
| Code review | `/review-pr` | `ecc:code-review`, `ecc:review-pr`, existing `/code-review` (fine for quick spec checks) |
| Feature workflow | `/feature-dev` | `ecc:feature-dev`, `ecc:orch-add-feature` |
| Model choice | `/model-advisor` | `ecc:model-route` |
| Session memory | Claude-Mem | `ecc:ck`, `ecc:unified-memory`, `ecc:continuous-learning-v2` |
| Code map | graphify (or understand-anything for the visual dashboard/tours) | `ecc:update-codemaps` |
Claude-Mem's own skills (`make-plan`, `do`, `smart-explore`) can be hidden with `CLAUDE_MEM_SKILLS_DISABLED` in `~/.claude-mem/settings.json` if they crowd the list.

## Ponytail policy
Ponytail levels as the plugin actually defines them (5.4.0, `/ponytail-help`): **Lite** builds what was asked and names a smaller option in one line; **Full** (default, auto-on each session in this repo) makes the smallest complete change and names what was skipped and the risk; **Ultra** also questions the request and pushes back before building. Off: `/ponytail off` or "normal mode".

| Task type | Level | Why |
|---|---|---|
| Routine feature work (screens, CRUD on approved contracts, tests, docs) | **Full** | Smallest complete change |
| Architecture, auth/RBAC/tenant isolation, sync/outbox, billing ledger, transactions, migrations, AI guardrails, other critical work | **Lite** | Build exactly what the design requires; it may only *suggest* smaller options |
| Bounded simplification/refactor with tests that prove behaviour is unchanged | **Ultra** | Challenges scope; keep the test suite as the proof (Ultra is pushback, not a "delete more" switch) |
| Deep investigation, debugging walkthroughs, mentoring (`/engineering-mentor`, `/explain-code`, `/trace-data-flow`) | **Off** | Explanations need depth; ponytail also shortens replies |
Set the level at session start (`/resume-development` step 6). Project rules always beat ponytail (AGENTS.md "Implementation efficiency").

**Reviews (no overlap):** routine change → `/ponytail-review` once before commit; critical (Lite-level) change → `/review-pr` once before merge. security-guidance runs automatically either way. Don't stack `/ponytail-review` + `/review-pr` + `ecc:code-review` on the same diff.

**Debt:** `/ponytail-debt` harvests `shortcut:` markers; copy the result into [TECH-DEBT.md](TECH-DEBT.md) at each milestone end.

**Measurement:** `/ponytail-gain` shows ponytail's published benchmark, not our numbers. Our evidence comes from the per-task row in PROGRESS.md (tokens/cost from `/claude-mem:agent-cost-report` or the ponytail band ledger, review findings, rework), compared across milestones.

## 6. Which tool, when (the productivity playbook)
| Moment | Use | Why |
|---|---|---|
| Open a session | `/resume-development` (reads git + HANDOFF; graph/memory only when useful) | Rebuild context from git + HANDOFF, not memory |
| New to a part of the code | `/understand` once, then `/understand-chat`, `/understand-explain`, `/understand-dashboard` | Graph answers "where is X" cheaply |
| Understand a design decision (learning) | `/engineering-mentor`, `/explain-code`, `/trace-data-flow`; `/rederive` to test yourself | Builds your ownership of the code |
| Pick model/effort | `/model-advisor` | Don't pay Opus prices for a rename |
| Plan a big task | superpowers brainstorming → writing-plans | Plan before code |
| Build a feature | `/feature-dev` (or superpowers TDD) at the ponytail level from the policy above | Small, tested slice |
| Library API question | context7 | Current docs, not memory |
| Web UI | `/premium-frontend` + `frontend-design`; Playwright for browser checks; Maestro for mobile | |
| A bug | `superpowers:systematic-debugging` | Root cause first |
| Before commit | routine: `/ponytail-review`; security-guidance automatic; `/commit` | One review only |
| Before PR | critical changes: `/review-pr`; all: `/production-check` for touched gates | |
| Big design / doc drift | `egm-review`, `egm-drift-report` (milestone ends only) | |
| Risky resilience code | `/production-patterns`; AI code: `/ai-feature-review` | |
| Stopping | `/session-handoff` (tests → docs → graph refresh if structural → commit → checkpoint) | Codex can continue |
Honest note on "10x": tools remove waste (rework, wrong context, big reviews); they do not replace measuring. Track real numbers in docs/PROGRESS.md (time per task, defects found in review) and drop any tool that does not pay back its tokens.

## 7. Usage guidelines
- Start of session: AGENTS.md protocol → `/resume-development`. End: `/session-handoff`.
- Before significant work: `/model-advisor`. Critical design: `egm-review`. Docs vs code drift: `egm-drift-report` at each milestone end.
- Before every PR: `/review-pr`, then `/production-check` for the touched gates.
- Learning: `/engineering-mentor` while building, `/explain-code` / `/trace-data-flow` / `/rederive` to study.
- Context budget: invoke heavy tools (understand-anything graph build, EGM review loop, review-pr agents) on demand only.

## 8. Security and privacy
- Plugins run with your local user permissions; hooks execute code on your machine. Read hooks before enabling (done for everything installed above).
- No customer data, secrets or production credentials in prompts, graphs or reviews. Synthetic fixtures only.
- claude-mem sends captured tool activity to Claude Haiku for compression under your own sign-in (same vendor). Wrap sensitive text in `<private>…</private>` — it is stripped before storage. Do not paste customer data or secrets into sessions at all.
- Remote calls: context7 (library-name queries), understand-anything (GitHub release check only; disable with `UA_NO_UPDATE_CHECK=1`). Any tool that sends code to an extra model (security-guidance) needs explicit approval first.
- The GitHub MCP token is currently invalid (ADR-22); `gh` CLI is used instead.

## 9. Resource overhead (estimates, not measured)
| Tool | Per-session cost |
|---|---|
| learning-output-style | ~800 tokens of instructions every session (this repo only) |
| security-guidance | Extra model review at the end of each turn and on commit (tokens + a few seconds) |
| ponytail | Short instruction block each session/prompt/subagent (small) |
| ecc | Skill/command descriptions only (hooks off); large list |
| claude-mem | A Haiku compression call per captured tool batch (your subscription) + a local worker process; context injected at session start (bounded) |
| understand-anything | Two small node scripts at session start and after each Bash call; the graph build is a multi-agent run (high tokens) only when invoked |
| pr-review-toolkit, EGM | Zero until invoked; review runs are multi-agent (high tokens) |
| custom skills | Only the descriptions sit in context; the body loads on use |

## 10. Alternatives for Codex
Codex has none of these Claude plugins. It follows [AGENTS.md](../AGENTS.md) and [ENGINEERING-WORKFLOWS.md](ENGINEERING-WORKFLOWS.md) (sections 1–16 cover every workflow above). Understand-Anything and ECC publish Codex installers. Review them like any third-party installer before running.

## 11. Known limitations
- Plugins installed this session take effect from the **next** Claude Code session.
- The local rederive copy is behind upstream and has untracked `bin/` files, so it was not auto-updated.
- An older Understand-Anything clone exists at `~/.understand-anything` (remote `Egonex-AI/…`). It is not used by the plugin and can be removed after you confirm.
