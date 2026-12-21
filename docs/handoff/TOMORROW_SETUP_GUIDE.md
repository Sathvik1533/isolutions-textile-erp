# Setup Guide: Seagate SSD, Docker, Ollama, OpenCode, Live Backend

- **Written:** 22 Dec 2026 for the owner's session on 23 Dec. **Estimated total:** about 2.5 to 3 hours, most of it downloads and copying (project rule: time estimates before a task). Install commands are from memory of public docs; check each against the tool's own page before running.
- **Golden rule for an 8 GB Mac:** the SSD stores things; **RAM is the limit**. Never run the three modes below at the same time.

## 0. Facts about this Mac (measured 22 Dec 2026)

| Item | Value | Why it matters |
|---|---|---|
| RAM | 8 GiB | Everything below competes for it |
| Memory state | About 32% free; swap 8.1 GB used of 9.2 GB | The Mac is already swapping with Docker Desktop and Chrome open |
| Docker | Docker Desktop 28.5.1; its VM has about 4.1 GB of the RAM | Half your RAM is reserved for Docker while it runs |
| Docker data | About 19 GB in the internal disk's Docker folder | This is why only about 11 GB of the internal disk is free |
| Internal disk | 228 GB, about 11 GB free | Too small for models, Xcode or a backend |
| Seagate SSD | Not connected on 22 Dec | Everything below assumes it is connected |
| Node | Default is v25.8.1; Mobile needs v24 | Switch with `nvm use 24` |
| Ollama, OpenCode, cmux, Xcode | Not installed | Steps 4, 5 |

## 1. The three modes (the key to not slowing the Mac)

| Mode | What runs | What must be OFF | Use it for |
|---|---|---|---|
| **A: Coding** | Ollama with the 3B model, OpenCode, editor | Docker stack, simulators, Chrome tabs | Frontend tasks and tests (MOB-A1 and so on) |
| **B: Live backend** | Docker stack (auth, core, database), simulator or Jest | Ollama (`ollama stop`), the 7B model | Live integration tests (INT-1) |
| **C: Hard task on the 7B** | Ollama with the 7B model, OpenCode | Docker, simulators, Jest, browser | One hard task at a time |

Check the mode with `bash docs/handoff/tools/agent_env_check.sh` (read-only). It prints free memory, swap, heavy apps, and says whether a 3B or 7B run is OK right now. The thresholds are rules of thumb, not measurements.

## 2. Steps in order

**Step 1: Connect and prepare the Seagate (15 min).**
1. Plug it in directly (no hub). In Disk Utility, View > Show All Devices; check "Format" and whether it says SSD or a spinning disk. A spinning hard disk is too slow for this work.
2. Format must be **APFS** (not exFAT or NTFS: Git, Node and Docker need symlinks and permissions). If it is not APFS, Erase it: name `Seagate`, Format APFS, Scheme GUID. **Erase wipes the drive: copy anything you want first.**
3. Check the real name: `ls /Volumes`. Below I assume `/Volumes/Seagate`; change it if different.
4. `mkdir -p /Volumes/Seagate/{OllamaModels,Repositories,ISAI-worktrees,DockerData,EngineeringEvidence,Backups}`

**Step 2: Free the Mac and see the Docker data (5 min).** Quit Chrome and Docker Desktop's apps you do not need. Run `docker system df` (read-only) to see how much images, containers and volumes use. **Do not run `docker system prune` or delete volumes**; the project keeps volumes.

**Step 3: Move Docker's data to the SSD (20 to 40 min; copying about 19 GB).** Docker Desktop, Settings, Resources, Advanced, "Disk image location": choose `/Volumes/Seagate/DockerData` (confirm the exact name in your version). Docker restarts and moves its disk image. When it is done, `df -h /` should show about 30 GB free on the internal disk. While you are there set Resources, Memory to about 3 GB (default is 4.1 GB); the repo's stack caps each container (database 384 MB, proxy 48 MB). Keep the SSD connected whenever Docker runs, or Docker will not start.
- **Honest limit:** this fixes the disk, not the RAM. A lighter Docker engine on Mac (for example Colima or OrbStack) may use less memory; I have not measured either here, so treat it as an option to try later, not a fix.

**Step 4: Install Ollama and put models on the SSD (15 min plus download).**
1. Install Ollama (ollama.com/download, or Homebrew if you use it).
2. Point model storage at the SSD **before** pulling: `launchctl setenv OLLAMA_MODELS /Volumes/Seagate/OllamaModels`; quit and reopen the Ollama app. (If you run `ollama serve` in a terminal instead, put `OLLAMA_MODELS=/Volumes/Seagate/OllamaModels` in front of it.)
3. Limits: `launchctl setenv OLLAMA_MAX_LOADED_MODELS 1`, `OLLAMA_NUM_PARALLEL 1`, `OLLAMA_CONTEXT_LENGTH 4096`, `OLLAMA_KEEP_ALIVE 5m` (confirm these names with your Ollama version's docs), then restart Ollama.
4. `ollama pull qwen2.5-coder:3b-instruct-q4_K_M` (about 1.9 GB), then `ollama run qwen2.5-coder:3b-instruct-q4_K_M "say hi"` and `ollama ps` to see it loaded. Pull the 7B (about 4.7 GB) only when you need it.

**Step 5: Install OpenCode (10 min).** Install from opencode.ai (check the current install command there). Create `~/.config/opencode/opencode.json` from the example in [UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md](./UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md) section 2. Test with a trivial "create a file" request in an empty scratch folder first (some local models say they wrote a file that does not exist).

**Step 6: Tools and the repository on the SSD (20 min).**
1. `nvm install 24 && nvm use 24`; `bun --version`.
2. `git clone https://github.com/Sathvik1533/isolutions-textile-erp.git /Volumes/Seagate/Repositories/isai`, then `cd` into it and `git switch agent/antigravity-implementation`.
3. `cd apps/mobile && bun install --frozen-lockfile`.

**Step 7: Check before you start (2 min).** `bash docs/handoff/tools/agent_env_check.sh`. If it says "3B OK now: no", close Docker and Chrome, or restart the Mac.

**Step 8: The daily loop with one command per stage (Mode A).**
1. Create the task's worktree: `bash docs/handoff/tools/agent_start.sh MOB-A1 a11y-guard <BASE> /Volumes/Seagate/ISAI-worktrees` (BASE is the head commit I give you; `git log origin/agent/antigravity-implementation -1`). In the new folder run `cd apps/mobile && bun install --frozen-lockfile`.
2. Start OpenCode in that folder, paste [AGENT_PROMPT_SHORT.md](./AGENT_PROMPT_SHORT.md), and say "take task MOB-A1".
3. Wait for its MILESTONE UNDERSTANDING message. If it cannot name two real files, tell it to read again.
4. When it says it is finished: `bash docs/handoff/tools/agent_finish.sh <BASE> <allowed paths> --run-checks`. It prints the real branch, commit, files changed, Node version, lint, type check and test results, and the review-script result. The agent's report must match these facts.
5. Next task. End of day: `git bundle create /Volumes/Seagate/Backups/isai-$(date +%F).bundle --all` (agents never push, so task branches live only on this disk until I review them).

**Step 9: Live backend (Mode B), first time (30 to 45 min).** From the repository root, following `infra/README.md`:
1. Close Ollama's model: `ollama stop <model>`; run the env check.
2. `sh infra/compose/init-secrets.sh` once (creates private credentials in `infra/secrets/`; never commit them).
3. `export COMPOSE_FILE=infra/compose.yaml`; check: `docker compose -p isolutions --profile full config -q`.
4. Build **one image at a time**: `docker compose -p isolutions --profile full build core`, then `auth`, then `ai-sync` (project decision 45; check `memory_pressure` between builds).
5. Start: `docker compose -p isolutions --profile full up -d`; check `curl http://127.0.0.1:18000/readyz` (core), `:18001` (auth), `:18002` (ai-sync); measure with `docker stats --no-stream`. Only the `full` profile publishes these ports.
6. Stop when done: `docker compose -p isolutions --profile full down` (never add `-v`).

## 3. What "live integration" can cover, honestly

| Area | Today (this branch's backend) | After merging PRs | Needs |
|---|---|---|---|
| Login, refresh, logout (auth service) | Exists | n/a | Stack running |
| Company, branch, year context (core) | Exists | n/a | Stack running |
| Reports: catalogue, search, grid, group, drill | **Not in the backend yet** | Reports stack #66 to #71 and #76 (a trial merge onto the Mobile branch was clean) | A local, never-pushed integration branch, or the owner's merges (D4) |
| Credit balance | Not in the backend yet | PR #77, which **conflicts** with the reports stack in four `services/core` files (additive; `tenancy.py` needs review) | Rebase of #77 |
| AI tasks, exports, sessions, sending | Not built | Not in any open PR yet | D1, D2, D5, D7 and agent work (BE-1 to BE-3) |

**One open question for INT-1 (not yet answered):** the Mobile app uses a single backend address, but locally auth is on port 18001 and core on 18000. Finding out how one address should serve both is the first job of the integration task. I have not verified this.

**Reaching the backend from the app:** the iOS Simulator can use `127.0.0.1`; the Android emulator uses `10.0.2.2`; a real phone needs the Mac's network address and HTTPS, which is not set up yet. Start with a simulator or emulator.

## 4. Mode C (7B) checklist

1. Run the env check: it must say "7B OK now: yes". If not, quit apps or restart the Mac. 2. Docker stack down, no simulator, no Jest. 3. `ollama run qwen2.5-coder:7b-instruct-q4_K_M` with context 4096. 4. Watch Activity Monitor, Memory: pressure must stay green; yellow or red means stop and switch to the 3B. 5. After the task `ollama stop <model>` before running tests.

## 5. When the premium models are back

Run `/resume-development`. The top of `HANDOFF.md` on this branch points to the registry, and I review every `task/*` branch as described in [MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md](./MULTI_MODEL_ENGINEERING_OPERATING_POLICY.md) section 9. Paste each agent's final REPORT block if you can; Git wins any disagreement.

## 6. If something goes wrong

| Symptom | Likely cause | Do |
|---|---|---|
| Everything slow, fans loud | Swap (memory full) | Quit apps, `ollama stop`, `docker compose ... down`, restart the Mac |
| Docker will not start | SSD disconnected | Reconnect it, restart Docker Desktop |
| Model very slow | 7B on 8 GB | Switch to the 3B |
| Agent says "file written" but nothing changed | Local model tool bug | Make it run `git diff --stat`; retry in small steps |
| `node -v` shows v25 | Default Node | `nvm use 24` |
