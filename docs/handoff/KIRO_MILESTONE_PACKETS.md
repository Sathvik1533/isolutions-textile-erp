# Kiro Milestone Packets (backend, sync and AI)

- **Date:** 22 Dec 2026. **Status:** `PLANNED`. Each packet has a **gate**. Kiro does not start a packet until its gate is marked `OPEN` by the owner in this file (a commit, not a chat message).
- **Who:** Kiro implements. ChatGPT guides the owner and checks Kiro's report against the packet. Claude reviews every packet marked **security-sensitive** before the owner merges it. Nothing merges to `main` without the owner's explicit go-ahead.
- **Source of truth:** Git. Contract proposals are in docs/handoff/MOBILE_BACKEND_CONTRACT_PROPOSALS.md. They are **proposals**, not approved contracts, until the owner approves D7.

## Gate status (update by commit)

| Gate | Meaning | Status |
|---|---|---|
| G-D7 | Owner approves the complete contract set (sessions, AI results and errors, uploads, exports, sync) | `CLOSED` |
| G-D13 | Owner picks the local database for offline data (WatermelonDB or expo-sqlite) | `CLOSED` |
| G-WALLET | PR #77 rebased on the reports stack and `tenancy.py` reviewed | `CLOSED` |
| G-SUPA | Supabase development project connected and verified read-only | `CLOSED` |

## Rules for every packet

1. Branch from `origin/agent/antigravity-implementation` as `task/<ID>-<slug>`. Commit locally. Never push, never merge.
2. Edit only the listed files. Anything else: stop and report.
3. Every packet is **security-sensitive** unless marked otherwise. It needs negative tests: another user, another tenant, expired or revoked session, bad input, repeated request.
4. Never invent an endpoint, field, error code or rule that is not in the approved contract. If it is missing, stop and ask.
5. Report with the block at the end. Never write "verified", "approved" or "done".

## B1: Device sessions (auth service) — security-sensitive

- **Gate:** G-D7 (sessions contract).
- **Files:** `services/auth/authsvc/app.py`, `services/auth/authsvc/store.py`, new `services/auth/tests/test_sessions_api.py`.
- **Build:** `GET /api/v1/auth/sessions` (the caller's own sessions only) and `DELETE /api/v1/auth/sessions/{session_id}` (own session only; 404 for anyone else's).
- **Negative tests:** another user's id returns 404; another tenant's id returns 404; revoked sessions are not listed; a deleted session's refresh token stops working; missing or expired token returns 401; repeated delete is safe.
- **Commands** (from `services/auth`): `poetry run ruff check .`, `poetry run ruff format --check .`, `poetry run mypy authsvc`, `poetry run pytest -q -W error::DeprecationWarning`, `poetry run pip-audit --strict`. Paste the real output. Write NOT RUN for any you cannot run.
- **Stop if:** the auth service has no way to verify the caller's token for these routes. Report it; do not invent one.

## S1: Offline outbox for favourites and preferences (mobile) — security-sensitive

- **Gate:** G-D13 (local database choice).
- **Files:** `apps/mobile/src/offline/outbox.ts` (new), `apps/mobile/src/offline/outbox.test.ts` (new). Storage adapter only behind an interface; no real database in this packet.
- **Build:** a queue of changes. Each change has a unique id (idempotency key). Sent in order. Retried with backoff on network failure only. Never retried on a 4xx answer. Cleared on sign-out.
- **Negative tests:** a duplicate change is sent once; a 401 stops the queue; a 403 never keeps retrying; a change from another user is never sent; a crash-and-restart keeps unsent changes (use the adapter fake).
- **Commands** (from `apps/mobile`): `bun run lint`, `bun run typecheck`, `bun run test -- --ci --maxWorkers=2`, `bun run test -- --ci --no-cache --maxWorkers=2`. Paste the counts.

## A1: AI task client (mobile) — security-sensitive

- **Gate:** G-D7 (AI result and error fields).
- **Files:** `apps/mobile/src/ai/aiTaskClient.ts` (new), `apps/mobile/src/ai/aiTaskClient.test.ts` (new).
- **Build:** submit a task (ASK → `speak_to_erp`, EXPLAIN → `bi_assistant`, CAPTURE → `smart_entry`, per decision D1), with a single Idempotency-Key per attempt; poll status; map `AI_CREDITS_INSUFFICIENT` to a clear state; never show an answer the server did not confirm.
- **Negative tests:** a repeated submit reuses the same key; a 402 shows the "not enough credits" state; an offline submit is not sent; an unknown status is treated as failed.
- **Note:** calls go to a mock transport until the backend exists. Label the result "tested against mock".

## A2: AI gateway stub (core) with credit reserve and commit — security-sensitive

- **Gate:** G-WALLET.
- **Files:** `services/core/core/billing/` and the AI task route, only in the rebased branch of PR #77. Mock provider only.
- **Build:** create a task (reserves credits), poll it, commit on success, release on failure or expiry. Idempotent on the key.
- **Negative tests:** 20 parallel reservations against 20 credits give exactly the right number of successes; a retried submit makes one charge; another tenant's task id returns 404; expired holds are released.
- **Commands:** as for services/core: `poetry run ruff check .`, `poetry run ruff format --check .`, `poetry run mypy core`, `poetry run pytest -q`, `poetry run pip-audit --strict`.
- **Stop if:** the rebase changes tenancy rules. Report and wait.

## Not yet packets (gated by decisions still open)

- **S2:** backend favourites and preferences endpoints — needs the reports stack merged (D4).
- **A3:** CAPTURE upload and draft flow — needs upload contract (D7) and storage (D5).
- **L1:** live round trip to Supabase — needs G-SUPA.

## Report block (Kiro, at the end of every packet)

```
TASK: <ID> | BRANCH: task/<ID>-<slug> | BASE: <sha> | COMMIT: <sha>
FILES CHANGED: <git diff --stat>
COMMANDS AND EXACT OUTPUT: <paste>
NEGATIVE TESTS (name, what it proves): <list>
NOT RUN: <list or none>
STOPPED BECAUSE: <none, or the gate or question>
QUESTIONS FOR THE OWNER: <list or none>
```
