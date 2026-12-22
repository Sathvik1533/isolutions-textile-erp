# Local Model Benchmark Plan (PROPOSED; nothing downloaded, nothing measured yet)

- **Date:** 22 Dec 2026. **Owner:** agree this plan before any model is downloaded.
- **Status:** `PROPOSED`. Every "measured" cell below is empty on purpose. Numbers are filled only from commands run on this Mac.

## 1. Machine and storage, verified today

| Item | Verified value | Consequence |
|---|---|---|
| Chip and RAM | Apple M1, 8-core CPU, 8 GB unified | RAM is the limit for model size |
| Memory state now | **31% free, swap 9.3 GB used of 10 GB** (Docker Desktop and browser open) | The Mac is already swapping. **Any benchmark now is invalid.** Close apps first. |
| External drive | `LinkSol_001`, USB, 1 TB, **239 GB free**, **filesystem ExFAT** (the owner's note said NTFS) | Models are fine on ExFAT. Git worktrees, Node modules and Docker data are **not** suitable on ExFAT. |
| Folders | `/Volumes/LinkSol_001/ISOLUTIONSAI/{Projects,Git-Backups,Ollama-Models,Agent-Workspaces,Documentation}` present | Ready for models and backups |
| Symlinks and permissions | Probe passed (symlink created, mode 700 applied) | Works, but ExFAT has no journaling and weaker Unix semantics |
| Ollama | Not installed | Install only after this plan is agreed |
| Drive type | Solid-state status not reported by macOS | Treat as an HDD until proven otherwise; model loading will be slower |

**Decision needed (D12):** keep the ExFAT drive for models and backups only, with worktrees on the internal disk (about 11 GB free, tight), **or** reformat it to APFS. Reformatting erases the drive, so copy anything on it first. My recommendation is APFS for the Projects and Agent-Workspaces folders, and ExFAT untouched for Ollama-Models and backups if you want to keep the current files.

## 2. Candidate models (to be decided by the benchmark, not by popularity)

| Role | Model tag (to verify on ollama.com) | Why it is a candidate | Tool-calling evidence so far |
|---|---|---|---|
| **Recommended first** | `qwen2.5:3b-instruct` (general) and `qwen2.5-coder:3b-instruct` (coding); benchmark both on the same tasks | Qwen 2.5 is listed as tool-capable by third-party docs; the coder variant is code-tuned | Tool support for the general 3B is supported by third-party docs; **unconfirmed** for the coder tag |
| Alternative 1 | `llama3.2:3b-instruct` | Tool-capable per third-party docs; a common baseline | Supported per third-party docs; verify the `tools` tag |
| Alternative 2 | `qwen2.5-coder:1.5b-instruct` | Smaller, faster on 8 GB; weaker at multi-file edits | **Unconfirmed** |
| Not recommended for OpenCode tool use | `gemma3` (any size) | A secondary source reports the "does not support tools" error for gemma3 | Likely unsupported; verify before any use |

Licences to check before download: Qwen 2.5 and Qwen 2.5 Coder use Apache-2.0 for most sizes (verify the exact tag); Llama 3.2 uses the Llama community licence (verify the attribution and use-limit terms); Gemma uses Google's own terms. Confirm each on the model page.

## 3. Measurement protocol (run in this order, one model at a time)

1. **Baseline:** close Docker Desktop, the browser and other heavy apps. Record `memory_pressure`, `sysctl vm.swapusage`. Proceed only if free memory is at least 60% and swap is not growing.
2. **Load and footprint:** `ollama run <model> "say hi"` with `OLLAMA_MODELS` on the external drive. Record load time (seconds), `ollama ps` size, and memory and swap after load.
3. **Speed:** `ollama run <model> --verbose` on a fixed 200-word code-explanation prompt. Record tokens per second (prompt and eval rates).
4. **Tool calling:** a fixed set of 5 prompts through OpenCode (or the Ollama tools API): call a named function with correct arguments; choose between two tools; refuse a tool that is not listed; return structured JSON; call no tool when none is needed. Record pass counts.
5. **Repository edit:** in a scratch repo (not the project), add a function and a test; run the test; record whether the file really changed (`git diff --stat`).
6. **Context:** feed 4K, then 8K tokens of code; record whether answers stay correct and whether memory pressure turns yellow.
7. **Stop rule:** stop if memory pressure is red, swap grows by more than 1 GB, or the machine freezes for more than 10 seconds.

## 4. Results (empty until measured)

| Model | Disk size | RAM after load | Load time | Tokens/s | Tool calls passed (of 5) | Repo edit | Notes |
|---|---|---|---|---|---|---|---|
| qwen2.5-coder 3B | not measured | not measured | not measured | not measured | not measured | not measured | |
| qwen2.5 3B | not measured | not measured | not measured | not measured | not measured | not measured | |
| llama3.2 3B | not measured | not measured | not measured | not measured | not measured | not measured | |

## 5. Safe configuration and rollback

- **Before installing:** stop Docker Desktop; close the browser; confirm the drive is mounted and writable with a probe file.
- **Point Ollama at the drive:** `launchctl setenv OLLAMA_MODELS /Volumes/LinkSol_001/ISOLUTIONSAI/Ollama-Models`, then restart Ollama. Keep `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_CONTEXT_LENGTH=4096`. Confirm each name with the installed version.
- **Never** unplug the drive while Ollama is running: quit Ollama first, or a model file may be left half-written.
- **Rollback:** `ollama rm <model>` for each test model; `launchctl unsetenv OLLAMA_MODELS`; quit Ollama; uninstall the app. The drive's other folders are not touched.

## 6. Agent rules that follow from this

- One local model, one agent, one worktree at a time. Worktrees live on the **internal** disk or on APFS, never on ExFAT.
- The benchmark does not authorise agent work; agents start only after the benchmark result is reviewed.

## 7. What is needed from you

1. Close the heavy apps and tell me when memory is green, so I can run the baseline.
2. Decide **D12** (drive format and worktree location).
3. Approve installing Ollama and downloading **one** model: the recommended first (`qwen2.5-coder:3b-instruct` or `qwen2.5:3b-instruct`, the benchmark picks between them after step 3 above).
