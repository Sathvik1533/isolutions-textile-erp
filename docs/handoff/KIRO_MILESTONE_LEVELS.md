# Kiro Milestone Levels (gates, milestones, task slices)

- **Who works from this:** Kiro (the implementer). It works at two levels (milestones and task slices). It reads gates but never closes them. ChatGPT guides the owner and Kiro; Claude reviews security-sensitive slices.
- **Read first:** `git log -3 --format='%h %s' origin/agent/antigravity-implementation`, then `docs/handoff/milestone.package.md`, then `docs/handoff/KIRO_MILESTONE_PACKETS.md`.
- **Source of truth:** Git. A gate changes only by a commit made by the owner.

## Level 1: Gates (owner only; Kiro reads and stops)

| Gate | Question for the owner | Unlocks |
|---|---|---|
| G-D13 | Offline database: WatermelonDB or expo-sqlite? | S1 |
| G-D7 | Approve the full contract set (sessions, AI results and errors, uploads, exports, sync) | B1, A1, A3, S2 |
| G-WALLET | Rebase PR #77 onto the reports stack; review `tenancy.py` | A2 |
| G-SUPA | Connect the Supabase development project (read-only first) | L1 |
| G-MERGE | Yes/no for one named PR | any merge |

Kiro's job at this level: read the gate state and stop if a gate is closed. Kiro never assumes a gate is open. The owner closes gates.

## Level 2: Milestones (grouped into three themes)

| Theme | Milestone | Gate | Done when |
|---|---|---|---|
| Frontend logic | K1 share options · K2 export states · K3 AI question check · K4 feedback check · K5 share panel · K6 chart frame · K7 favourites in memory · K8 edge-case tests · K9 evidence | none (K5 needs K1 merged; K8 needs K1 to K7) | All tests pass; report reviewed |
| Backend, sync, AI | B1 sessions · S1 outbox · S2 favourites endpoints · A1 AI client · A2 credit gateway · A3 capture draft · L1 live round trip | gate per item (see Level 1) | Reviewed by Claude; merged only by owner yes |
| Research | R1 Kiro terms · R2 offline DB · R3 sessions patterns · R4 credit holds · R5 Supabase RLS · R6 sync conflicts · R7 Expo packages | none | Note in `docs/research/` with sources and dates |

Kiro's job at this level: follow the order, and don't start K5 before K1 is merged. If a milestone depends on a closed gate, report it and stop.

## Level 3: Task slices (one Kiro session each; one report each)

Each slice is small enough for one session. A slice ends with a report block (see `docs/handoff/KIRO_MILESTONE_PACKETS.md`).

### Frontend (K tasks)
- **K1** — share options: one slice.
- **K2** — export states and polling: one slice.
- **K3** — AI question check: one slice.
- **K4** — feedback check: one slice.
- **K5** — share panel: one slice (after K1 merged).
- **K6** — chart frame with sample numbers: one slice.
- **K7** — favourites in memory: one slice.
- **K8** — edge-case tests for K1 to K7: one slice.
- **K9** — evidence files: one slice.

### Backend, sync and AI (gated)
- **B1 sessions** (G-D7): B1.1 read contract and list gaps (no code) · B1.2 list endpoint and tests · B1.3 sign-out-one-device endpoint and tests · B1.4 negative test suite (other user, other tenant, expired, revoked) · B1.5 lint, types, audit.
- **S1 outbox** (G-D13): S1.1 data model with in-memory adapter · S1.2 order and duplicate protection · S1.3 retry rules by response code · S1.4 user isolation and clear on sign-out · S1.5 restart test with adapter fake.
- **S2 favourites endpoints** (G-D7, reports stack merged): S2.1 contract check · S2.2 favourites endpoint and tests · S2.3 preferences endpoint with version · S2.4 negative tests.
- **A1 AI client** (G-D7): A1.1 submit with one key per attempt · A1.2 status polling · A1.3 error states (402, 403, offline) · A1.4 tests (mock transport).
- **A2 credit gateway** (G-WALLET): A2.1 reserve, commit, release logic · A2.2 idempotent submit · A2.3 parallel-request test · A2.4 expired-hold release · A2.5 negative tests.
- **A3 capture draft** (G-D7, D5): A3.1 upload contract check · A3.2 draft review state · A3.3 save only after owner confirms · A3.4 tests.
- **L1 live round trip** (G-SUPA, D4): L1.1 read-only connection check · L1.2 write one synthetic record · L1.3 read it back after restart · L1.4 row-level security negative tests.

Kiro's job at this level: do one slice per session, follow its slice order, and write one report per slice. If a slice touches a closed gate, stop and report.

## Stop rules (all levels)

- A closed gate stops every item under it. Say so; don't work around it.
- A slice that touches login, sessions, tenancy, wallet, money, migrations or real data is marked for Claude review before merge.
- Kiro never marks anything "done". Only the owner's review and Claude's review move a slice forward.
