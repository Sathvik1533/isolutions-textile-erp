# Milestone Package (single entry point for Kiro, ChatGPT and the owner)

- **Date:** 22 Dec 2026. **Owner:** Sathvik. **Reviewer:** Claude, after its weekly reset (about 3 days).
- **Purpose:** one place that lists every milestone, its gate, its owner, and the research that runs while we wait. The detail lives in the linked files; this file does not copy them.
- **Source of truth:** Git. A gate opens only by a commit to this file. A chat message does not open a gate.

## 1. Files that hold the detail

| File | What it holds |
|---|---|
| [KIRO_START.md](./KIRO_START.md) | Kiro's start page: read Git first, the reading order, the current task (K1), Git rules and the report block |
| [KIRO_MILESTONE_QUEUE.md](./KIRO_MILESTONE_QUEUE.md) | Frontend tasks K1 to K9, and the Claude-only list C1 to C8 |
| [KIRO_MILESTONE_PACKETS.md](./KIRO_MILESTONE_PACKETS.md) | Backend, sync and AI packets B1, S1, A1, A2 with their gates and tests |
| [MOBILE_BACKEND_CONTRACT_PROPOSALS.md](./MOBILE_BACKEND_CONTRACT_PROPOSALS.md) | The contract proposals (not approved until D7) |
| [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) | Decisions D1 to D11, with status |

## 2. Gates (only the owner closes a gate, by commit)

| Gate | Opens when | Unlocks | Status |
|---|---|---|---|
| G-D7 | Owner approves the full contract set (sessions, AI results and errors, uploads, exports, sync) | B1, A1, A3 | CLOSED |
| G-D13 | Owner picks WatermelonDB or expo-sqlite | S1, C4 | CLOSED |
| G-WALLET | PR #77 rebased on the reports stack; `tenancy.py` reviewed | A2 | CLOSED |
| G-SUPA | Supabase development project connected, checked read-only | L1 | CLOSED |
| G-MERGE | Owner says yes to a specific PR, by name | Each merge | CLOSED |

## 3. Every milestone

### Frontend (Kiro, no gate except where noted)

| ID | Milestone | Gate | Owner of work |
|---|---|---|---|
| K1 | Share options logic | none | Kiro |
| K2 | Export job states and polling | none | Kiro |
| K3 | AI question check | none | Kiro |
| K4 | Feedback validation | none | Kiro |
| K5 | Share panel (after K1) | K1 merged | Kiro |
| K6 | Chart frame with sample numbers only | none | Kiro |
| K7 | Favourites and preferences, in memory | none | Kiro |
| K8 | Edge-case test hardening | K1 to K7 | Kiro |
| K9 | Evidence documents | K1 to K8 | Kiro |

### Backend, sync and AI (Kiro implements; Claude reviews before merge)

| ID | Milestone | Gate | Owner of work |
|---|---|---|---|
| B1 | Device sessions (auth service) | G-D7 | Kiro, reviewed by Claude |
| S1 | Offline outbox for favourites and preferences | G-D13 | Kiro, reviewed by Claude |
| S2 | Backend favourites and preferences endpoints | G-D7, D4 | Kiro, reviewed by Claude |
| A1 | AI task client (phone, mock transport first) | G-D7 | Kiro, reviewed by Claude |
| A2 | AI gateway stub with credit reserve and commit | G-WALLET | Kiro, reviewed by Claude |
| A3 | CAPTURE upload and draft review | G-D7, D5 | Kiro, reviewed by Claude |
| L1 | Live round trip to Supabase | G-SUPA, D4 | Kiro with Claude |

### Claude-only (not for Kiro)

| ID | Milestone | Why |
|---|---|---|
| C1 | Sessions contract review | Security decision |
| C2 | Live credit and AI clients on the real wallet | Money |
| C3 | Export client and storage | Storage cost and privacy |
| C4 | Sync design and the real outbox | Data movement |
| C5 | Backend integration (INT-1) | Needs merged backend |
| C6 | Privacy screen (CR-04) | Needs a package and a real device |
| C7 | Capture review pipeline | Needs D7 fields |
| C8 | Final review of every Kiro task | Claude's job |

## 4. Research while we wait (ChatGPT and Kiro; no code changes)

Each research task writes one file in `docs/research/`. Every claim needs a link to the source and the date it was read. Anything not verified is marked **unverified**.

| ID | Research question | Owner | Output |
|---|---|---|---|
| R1 | Kiro's current terms: data use for training, multiple accounts, third-party tools | ChatGPT | `docs/research/R1-kiro-terms.md` |
| R2 | WatermelonDB and expo-sqlite on Expo SDK 58: native build needs, plugin status, maintenance | Kiro | `docs/research/R2-offline-db.md` |
| R3 | Device-session patterns in auth services (revoke, list, epoch) used by similar systems | ChatGPT | `docs/research/R3-sessions.md` |
| R4 | Credit reservation and idempotency patterns (holds, expiry, retries) | Kiro | `docs/research/R4-credit-holds.md` |
| R5 | Supabase row-level security: how to test it, and how to confirm it is on | ChatGPT | `docs/research/R5-supabase-rls.md` |
| R6 | Sync conflict rules for simple preference data (last write wins vs versions) | ChatGPT | `docs/research/R6-sync-conflicts.md` |
| R7 | Expo SDK 58 packages to approve (expo-print, expo-sharing, expo-screen-capture): versions and native setup | Kiro | `docs/research/R7-expo-packages.md` |

## 5. How a milestone moves

1. The owner closes a gate by commit, or says yes to a named item.
2. Kiro works one task on its own branch, following its packet.
3. Kiro's report goes to ChatGPT, which checks it against the packet.
4. ChatGPT sends the report and diff to the owner.
5. Claude reviews the security-sensitive items after reset.
6. The owner says yes to each merge, one PR at a time.

## 6. Limits

- Kiro's free credits may run out before the milestones do. Watch the count.
- Research is not approval. A research note never closes a gate.
- No merges, pushes or secrets through any of these steps.
