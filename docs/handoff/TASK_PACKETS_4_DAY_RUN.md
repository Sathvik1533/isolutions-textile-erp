# Task Packets for the 4-Day Open-Source Run

Format and rules: [UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md](./UNIVERSAL_BYOK_AGENT_IMPLEMENTATION_PROTOCOL.md) §3 to §5. Give each agent the role briefing ([AGENT_ROLE_BRIEFING.md](./AGENT_ROLE_BRIEFING.md) §1) first, then one packet below. **Run them in order. One packet at a time. One agent, one worktree.** `<BASE>` is the head of `agent/antigravity-implementation` that Claude gives you when you start (run `git fetch` and read `git log origin/agent/antigravity-implementation -1`). All commands run from `apps/mobile` on Node 24.

Day plan (a 3B model is slow; expect each packet to take hours, and some to need a second attempt):

| Day | Packet | Expected effort | Stop condition |
|---|---|---|---|
| 1 | MOB-A1 (protocol §9) | Medium | Agent stuck twice: stop; Claude finishes it |
| 2 | MOB-A2 below | Medium | Same |
| 3 | MOB-A3 below | Medium-hard | Same. If the model cannot do it, skip to day 4; Claude takes it |
| 4 | MOB-B1 below, then the readiness evidence pass | Medium | Same |

Common to every packet (items 5, 12, 13, 14, 15 of the template): branch `task/<ID>-<slug>` from `<BASE>`; commands `node -v && bun run lint && bun run typecheck && bun run test -- --ci --maxWorkers=2 && bun run test -- --ci --no-cache --maxWorkers=2`; commit locally, no push; handoff in `docs/handoff/evidence/<ID>.md`; stop.

---

## MOB-A2: Report screen state coverage (tests only)

```text
1. TASK: MOB-A2 — Prove every report screen state is reachable and tested
2. OBJECTIVE: Users must always see a clear screen: loading, empty, error (with retry), offline notice, and stale/saved-copy notice. Add tests so none can silently disappear.
3. REFS: apps/mobile/app/(tabs)/reports.tsx, apps/mobile/app/reports/[id].tsx, apps/mobile/__tests__/reportsScreens.test.tsx and resilienceIntegration.test.tsx (copy their setup: fake login, mock fetch, ThemeProvider, `await render(...)`).
4. ALLOWED FILES: create apps/mobile/__tests__/reportStates.test.tsx and docs/handoff/evidence/MOB-A2.md ONLY. Do not edit any source file.
7. IMPLEMENT: tests for the Reports tab: (a) loading shows testID reports-list-skeleton; (b) empty catalogue shows reports-empty-state; (c) a 503 answer shows reports-error-state and its retry loads the list; (d) when the network is lost and a saved catalogue exists, the list shows and the offline-banner is present; (e) a 403 answer never shows the saved list.
8. EXCLUSIONS: no source edits; do not change existing tests; no new mocks of the code under test; no timeouts raised above what the existing tests use.
10. ACCEPTANCE: five tests pass; breaking the state logic once (in a scratch edit you revert) makes at least one fail.
NOTE: if a state is NOT reachable in the current code, do not fix the code. Write a failing-case description in the handoff and stop.
```

## MOB-A3: F09 share view model (pure function, no network)

```text
1. TASK: MOB-A3 — Decide which share options a user may see
2. OBJECTIVE: Sharing a report by WhatsApp or email is only offered when the company has that channel turned on AND the user may export that report. The phone only decides what to SHOW; the server still decides what is allowed. Nothing is sent in this task.
3. REFS: packages/contracts/openapi/v1.json (schema CommunicationSettings: fields whatsapp_enabled, email_enabled), docs/handoff/GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md (GP-01, GP-C5, GP-C6), apps/mobile/src/reports/types.ts.
4. ALLOWED FILES: create apps/mobile/src/share/shareOptions.ts, apps/mobile/__tests__/shareOptions.test.ts, docs/handoff/evidence/MOB-A3.md ONLY.
7. IMPLEMENT: export `getShareOptions(input)` where input = { settings: { whatsapp_enabled: boolean, email_enabled: boolean } | null, canExport: boolean, isOnline: boolean }. Return an array of 'whatsapp' | 'email' in that order (print is NOT part of this task: it depends on T15, which is blocked). Rules: if settings is null or canExport is false or isOnline is false, return []. Otherwise include 'whatsapp' only if whatsapp_enabled is exactly true, 'email' only if email_enabled is exactly true. Treat any non-boolean as false (fail closed).
8. EXCLUSIONS: no UI, no network, no imports from React, no new dependencies, no change to contracts, no invented channels or rules.
11. TESTS: every combination of the three inputs (table-driven), null settings, a non-boolean value cast in (e.g. "true", 1, undefined) returns no channel, and the output order.
10. ACCEPTANCE: pure function; all tests pass; breaking the fail-closed rule once makes a test fail.
```

## MOB-B1: Feedback form view model and validation (no network yet)

```text
1. TASK: MOB-B1 — Validate an in-app feedback message before sending
2. OBJECTIVE: A user can send a short feedback message. It must never carry ERP data. This task builds only the check, not the form or the sending.
3. REFS: docs/handoff/OPEN_GROWTH_AND_ARCHITECTURE_DECISIONS.md (GD-05: text only, no screenshot), docs/handoff/GROWTH_AND_PRODUCT_VIRALITY_REQUIREMENTS_BASELINE.md (GP-12, MOB-B1), apps/mobile/src/diagnostics/clientLogger.ts (see how redaction is done; do NOT edit it).
4. ALLOWED FILES: create apps/mobile/src/feedback/validateFeedback.ts, apps/mobile/__tests__/validateFeedback.test.ts, docs/handoff/evidence/MOB-B1.md ONLY.
7. IMPLEMENT: export `validateFeedback(text: unknown)` returning { ok: true, text: string } or { ok: false, reason: 'EMPTY' | 'TOO_LONG' | 'NOT_TEXT' | 'LOOKS_LIKE_SECRET' }. Trim; NFC-normalize; empty after trim -> EMPTY; length over 1000 characters -> TOO_LONG; non-string -> NOT_TEXT; if it contains a JWT-like string (three dot-separated base64url parts, first starting with eyJ), "Bearer " followed by 10+ characters, or a 16+ character run of letters and digits that is mixed case with digits -> LOOKS_LIKE_SECRET.
8. EXCLUSIONS: no network, no UI, no storage, no new dependency, no other files. 1000 is a proposed limit: put it in one named constant and note in the handoff that the owner has not approved it.
11. TESTS: each reason, a valid message, whitespace trimming, Unicode normalization, and a message of exactly 1000 and 1001 characters.
10. ACCEPTANCE: pure function; tests pass; breaking one rule makes a test fail.
```
