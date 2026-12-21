# Multi-Model Engineering Operating Policy

- **Date:** 22 Dec 2026. **Status:** in force for Mobile work on `agent/antigravity-implementation` from this date; proposed for the other products until the owner extends it.
- **Why:** premium coding agents are at their weekly limits. Development continues with local and free-tier models as implementation engineers. Review standards do **not** drop. Implementation details and prompts: [UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md](./UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md).
- **Supersedes:** the Pack's "one local Llama only" line (doc 08 §1, §6). Latest owner direction wins.

## 1. Facts about this Mac (checked 22 Dec 2026, not assumed)

| Item | Finding |
|---|---|
| Memory | 8 GiB (8,589,934,592 bytes) unified |
| Internal disk | 228 GiB, 95% used, about 11 GiB free |
| External SSD | **Not mounted** (only the internal volume appears). Do not pull models until it is connected. |
| Ollama, OpenCode, cmux, Kiro, Hero | **Not installed** (not found on PATH). Capabilities below are from public documentation, not from a running install. |
| 9router | A launcher script exists in `~/.local/bin`. Version **not verified**. Running it with `--version` started its installer and created `~/.9router/runtime` (a small folder; harmless, left in place). It was not left running. |
| Node for Mobile | Must be Node 24 (`engines >=24 <25`). The shell default is Node 20. Agents must switch first. |

## 2. Roles

| Role | Who | May | May not |
|---|---|---|---|
| Product owner | Mama | Approve requirements, money, providers, production, releases, merges | — |
| Principal engineer and reviewer | Claude | Inspect diffs, rerun tests, review architecture and security, write task packets, set status `REVIEWED` / `VERIFIED` (not for its own code) | Accept a model's report without checking |
| Implementation engineer | Local model or free-tier cloud model, run through any BYOK agent tool | Implement one bounded task on a task branch, write tests, run gates, commit locally, write the handoff | Push, merge, deploy, approve itself, change scope, add dependencies, touch secrets, decide business rules |
| Preliminary reviewer (optional) | A second model, different from the implementer | Read the diff and list problems | Edit the same branch |
| Git writer for a shared branch | **Exactly one** at a time, named in [SHARED_ENGINEERING_CONTROL.md](./SHARED_ENGINEERING_CONTROL.md) §13 | Push after review | — |

An implementation model's "done" is a claim, not evidence. Status moves only on evidence: PLANNED → IMPLEMENTING → IMPLEMENTED → REVIEW PENDING → REVIEWED → VERIFIED (plus CORRECTION REQUIRED).

## 3. What each kind of model may be given

| Task type | Local 3B model | Free-tier cloud model | Claude / owner only |
|---|---|---|---|
| Add tests for an existing pure function | Yes | Yes | |
| Layout and accessibility tests and small style fixes | Yes | Yes | |
| Documentation from verified code | Yes | Yes | |
| Small isolated UI component against an approved contract | Yes, with an exact packet | Yes | |
| Lint and type fixes in one file | Yes | Yes | |
| Multi-file features | No (too small a model) | With a tight packet | Review always |
| Auth, sessions, tenancy, cache scoping | No | No | **Claude / owner only** |
| Wallet, credits, money, tax, accounting formulas | No | No | **Claude / owner only** |
| Cross-product contracts and migrations | No | No | **Claude / owner only** |
| Secrets, provider activation, deployment | No | No | **Owner only** |

## 4. Model recommendation for this hardware

I cannot run a model here (Ollama is not installed), so these are documented figures to confirm with `ollama show` at setup time, not measurements.

| Slot | Model (Ollama tag) | Size on disk | Context | Fits 8 GiB? | Use |
|---|---|---|---|---|---|
| **Primary** | `qwen2.5-coder:3b-instruct-q4_K_M` | about 1.9 GB ([Ollama library](https://ollama.com/library/qwen2.5-coder:3b-instruct-q4_K_M)) | 32K stated; use 4K–8K on this Mac | Yes, with room for the IDE and tests | Tests, small fixes, docs |
| Secondary | `qwen2.5-coder:7b-instruct-q4_K_M` | about 4.7 GB ([Ollama library](https://ollama.com/library/qwen2.5-coder:7b-instruct-q4_K_M)) | 32K stated; keep 4K | **Marginal.** Only with the browser, Docker and emulators closed. Expect swapping if Jest or Metro runs at the same time. | One-off reviews, harder single-file edits |
| Pack's choice | `llama3.2:3b-instruct-q4_K_M` | about 2 GB (unverified here) | 128K stated by Meta; keep 4K | Yes | General explanation; fallback if Qwen misbehaves |
| Cloud (free tier) | Whatever your chosen provider offers | none | varies | n/a | Bigger tasks. **Not unlimited:** every free tier has rate and daily caps that change. Check the provider's current terms. |

Why Qwen2.5-Coder over the Pack's Llama 3.2: same size, trained specifically on code. Neither matches a premium model, and a 3B model will hallucinate APIs, which is why the review gate exists. Newer small coder models may exist; check the Ollama library on setup day before downloading, and record the exact tag and digest in the evidence.

## 5. Tool architecture (simplest thing that works)

```text
Mama (approves)
   │
Claude (writes task packet, reviews diff, runs tests)
   │  packet = a text file in the repo
   ▼
OpenCode (terminal agent)  ──►  Ollama (localhost only, one model loaded)
   │                              or a BYOK cloud endpoint (key in an environment variable)
   ▼
one git worktree + one task branch per task  →  local commit  →  handoff file
```

| Tool | Decision | Reason |
|---|---|---|
| **Ollama** | Use. Local inference. | No model API charge. Serves an OpenAI-compatible endpoint on `localhost:11434/v1`. |
| **OpenCode** | Use as the single agent interface. | Documented to work with Ollama and any OpenAI-compatible base URL ([Ollama's OpenCode guide](https://docs.ollama.com/integrations/opencode), [OpenCode providers](https://opencode.ai/docs/en/providers/)). Caveat from public reports: local models can have tool-call or file-write problems ([report](https://dev.to/jovan_chan_9500711396d4e6/opencode-ollama-in-2026-the-setup-that-works-and-the-file-write-bug-you-need-to-know-about-5bi8)). Test with a trivial edit first. |
| **cmux** | Optional. Skip on day one. | It is only a terminal workspace. One writer at a time means you do not need panes of agents. Not installed, not verified. |
| **9router** | **Do not use yet.** Gating checklist, all five gates, in [PR_MERGE_PLAN.md](./PR_MERGE_PLAN.md) section 6. | It adds a gateway with its own password, dashboard and logs. A critical remote-code-execution flaw (default password plus a localhost bypass, CVE-2026-63732) affected versions before 0.4.60 ([VulnCheck advisory](https://www.vulncheck.com/advisories/9router-before-remote-code-execution-via-default-password)). Your installed version is unknown. One local model needs no router. Revisit only after confirming a patched version, a changed password, and a set `JWT_SECRET`. |
| **Kiro, Hero** | Optional, later, as a second pair of eyes. | Not installed; capabilities and provider support unverified. They get the same packet, the same worktree rules and no push rights. |

## 6. Security rules for model providers

- The repository is **public**, so its source is not secret. What must never reach any model or cloud provider: `.env` files, tokens, keys, customer data, real ERP data, and the local-only reconciliation documents.
- Cloud providers: use only a provider you approved (GD-08). Free tiers may log or train on prompts; read the terms first.
- API keys go in environment variables or the tool's secret store. Never in a prompt, a packet, a commit or a config file in the repo.
- Local models cannot leak data to a provider, but the agent can still run commands. Run it only in the task worktree.

## 7. Git rules for agents

1. `git status` and `git branch --show-current` before anything. Stop if there are changes you did not make.
2. One task, one worktree, one branch named `task/<ID>-<slug>`, cut from the named base commit.
3. Agents commit **locally**. Agents do not push. The single Git writer pushes after review, after checking `gh repo view --json visibility`, a path and secret scan, and fast-forward only.
4. Never force-push, amend shared commits, push to `main`, bypass hooks or guards, or edit files outside the allowed list.
5. A file outside the allowed list that needs changing means: stop and report. Do not widen scope.

## 8. Memory and storage rules (8 GiB Mac)

1. One model loaded at a time (`OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1`). Confirm the variable names against the installed Ollama version.
2. Context 4K–8K. Raise only if memory pressure stays green.
3. Do **not** run together: Ollama 7B with Jest, Metro, Docker, Android Studio or Xcode. With the 3B model, run Jest with `--maxWorkers=2`.
4. Keep the Activity Monitor memory-pressure graph green. Yellow means stop the inference; red means close apps.
5. Models and worktrees live on the external SSD once it is connected. The internal disk has about 11 GiB free; one 7B model plus a `node_modules` tree would use most of it. SSD space does not add RAM.
6. Evidence and backups: commit handoffs to git; copy the model digest and the task evidence to the SSD folder `EngineeringEvidence`.

## 9. Review procedure (Claude, every time)

1. Read the task packet and the handoff. Do not read the agent's reasoning.
2. `git diff <base>..<branch> --stat`, then read every changed file. Check changed files against the allowed list.
3. Re-run lint, typecheck and tests on **Node 24**, warm and with `--no-cache`. Compare to the handoff numbers.
4. Mutation check on any new logic: break it and confirm a test fails.
5. Search the diff for: new dependencies, network calls, secrets, `any` casts, disabled tests, loosened assertions, changed timeouts, files outside scope.
6. Security and isolation read for anything touching sessions, cache, tenant, wallet or logging.
7. Verdict: `APPROVED`, `APPROVED WITH CONDITIONS`, `CHANGES REQUIRED` or `BLOCKED`, with each finding rated `HIGH` / `MEDIUM` / `LOW` and the exact fix. Then the Git writer merges to the shared branch. The owner accepts separately.

## 10. Queue and first task

The ordered queue is in [SHARED_ENGINEERING_CONTROL.md](./SHARED_ENGINEERING_CONTROL.md) §12. The first task given to a local model is `MOB-A1` (320 dp and 200% text layout tests). Its full packet is in the protocol file, §9.
