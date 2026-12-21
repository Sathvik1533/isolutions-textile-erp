# Task Packets and Lanes for the Open-Source Run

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

---

## Queue run order for the agents

An agent given "take the next unblocked task" works in this order and skips anything marked blocked or Claude-only: **MOB-A2, MOB-A3, MOB-C1, MOB-D1, MOB-B1, MOB-A1, then MOB-E1 (stacked on MOB-A3)**. Packets: MOB-A1 in the protocol file section 9; the rest below. A task is done only when `task/<ID>-*` has `docs/handoff/evidence/<ID>.md`. Claude reviews the whole set afterwards, in order, and merges only approved branches. The agents cannot finish M3, M4 or M5 alone: the blocked rows (exports client, chart numbers, AI task screens, sessions, privacy screen) stay with Claude and the owner decisions D1 to D10.

## Lanes: who owns which files (no two lanes edit the same file)

"Parallel" here means separate branches and separate files. On an 8 GiB Mac only **one** local model can run at a time, so lanes run one after another. Claude merges each approved branch before the next lane that depends on it.

| Lane | Task | Files it may create (and nothing else) | Depends on |
|---|---|---|---|
| A | MOB-A2 report states | `__tests__/reportStates.test.tsx` | none |
| B | MOB-A1 accessibility guard | `__tests__/a11yTextScale.test.tsx` | none |
| C | MOB-C1 export job view logic | `src/exports/exportJob.ts`, `__tests__/exportJob.test.ts` | none |
| D | MOB-D1 AI prompt check | `src/ai/aiPrompt.ts`, `__tests__/aiPrompt.test.ts` | none |
| E | MOB-A3 share options, then MOB-E1 share panel | `src/share/shareOptions.ts`, its test; later `src/components/SharePanel.tsx`, its test | E1 needs A3 merged first |
| F | MOB-B1 feedback validation | `src/feedback/validateFeedback.ts`, its test | none |

All paths are under `apps/mobile/`, plus each task's `docs/handoff/evidence/<ID>.md`.

**Claude-only (not given to local models):** the typed export API client (touches `reportsApi`), device-session client and UI (auth), credit and wallet logic, the privacy-screen wiring, CAPTURE review UI (needs the contract first), the chart framework, integration against merged backend contracts, every merge and push.

## MOB-C1: Export job status logic (pure, no network)

```text
1. TASK: MOB-C1 — Export job states and polling schedule
2. OBJECTIVE: The export screen needs to know what to show for each job state and when to ask the server again. This task builds only that logic. It does not call any endpoint and does not claim exports work.
3. REFS: docs/handoff/MOBILE_BACKEND_CONTRACT_PROPOSALS.md section 3 (PROPOSED job shape and polling rule 5 s backing off to 30 s, paused in background).
4. ALLOWED FILES: create apps/mobile/src/exports/exportJob.ts, apps/mobile/__tests__/exportJob.test.ts, docs/handoff/evidence/MOB-C1.md ONLY.
7. IMPLEMENT: export type ExportStatus = 'queued'|'running'|'succeeded'|'failed'|'expired'. Export `isActive(status)` (true for queued and running). Export `describeExportStatus(status)` returning { label, tone: 'info'|'success'|'error'|'warning', canDownload } where canDownload is true only for 'succeeded'; any unknown input returns label "Unknown", tone 'error', canDownload false (fail closed). Export `nextPollDelayMs(attempt: number, isForeground: boolean)`: returns null when not foreground; otherwise 5000 doubling each attempt (5000, 10000, 20000) and never above 30000; attempt below 0 or not an integer returns 5000.
8. EXCLUSIONS: no network, no React, no storage, no dependency, no other file. The doubling is an engineering choice (the plan says only "5 s backing off to 30 s"): note it in the handoff.
11. TESTS: every status in both functions, unknown values, the delay for attempts 0 to 6, foreground false, negative and fractional attempts.
10. ACCEPTANCE: pure functions; tests pass; breaking the fail-closed rule once makes a test fail.
```

## MOB-D1: AI prompt check (pure, no network, no credits)

```text
1. TASK: MOB-D1 — Validate an AI question before it is sent
2. OBJECTIVE: The AI tab will let a user type a question. Check it on the phone first so obviously bad input never reaches the server. The server still decides everything else. Credits are NOT part of this task.
3. REFS: docs/handoff/MOBILE_BACKEND_CONTRACT_PROPOSALS.md section 1 (the shared contract allows prompt text of 1 to 2000 characters).
4. ALLOWED FILES: create apps/mobile/src/ai/aiPrompt.ts, apps/mobile/__tests__/aiPrompt.test.ts, docs/handoff/evidence/MOB-D1.md ONLY.
7. IMPLEMENT: export `validatePrompt(text: unknown)` returning { ok: true, text } or { ok: false, reason: 'NOT_TEXT'|'EMPTY'|'TOO_LONG' }. Trim; NFC-normalize; empty after trim is EMPTY; more than 2000 characters after trimming is TOO_LONG. Export `canSubmit({ isOnline: boolean, promptOk: boolean })` returning { allowed: boolean, reason: 'OFFLINE'|'INVALID_PROMPT'|null }; offline wins over invalid prompt.
8. EXCLUSIONS: no credit, wallet or balance logic of any kind. No network, no UI, no dependency, no other file.
11. TESTS: each reason, exactly 2000 and 2001 characters, whitespace trimming, Unicode normalization, non-boolean inputs to canSubmit treated as false.
10. ACCEPTANCE: pure functions; tests pass; breaking one rule makes a test fail.
```

## MOB-E1: Share panel (presentational; start only after MOB-A3 is merged)

```text
1. TASK: MOB-E1 — Show share options on a report screen (no sending)
2. OBJECTIVE: Display the options that MOB-A3 returns, so a user can see how a report could be shared. Nothing is sent in this task.
3. REFS: apps/mobile/src/share/shareOptions.ts (from MOB-A3), apps/mobile/src/components/StateBanner.tsx and apps/mobile/src/components/CreditBalanceCard.tsx (copy their theme usage), apps/mobile/__tests__/creditWallet.test.tsx (copy the render setup).
4. ALLOWED FILES: create apps/mobile/src/components/SharePanel.tsx, apps/mobile/__tests__/SharePanel.test.tsx, docs/handoff/evidence/MOB-E1.md ONLY. Do not mount it in any screen.
7. IMPLEMENT: component SharePanel({ options, onSelect }) where options is the array from getShareOptions and onSelect receives 'whatsapp' or 'email'. One button per option with accessibilityRole="button", an accessibilityLabel ("Share by WhatsApp", "Share by email"), minimum touch target from the theme. If options is empty render a plain text "Sharing is not available for this report." with testID share-unavailable. Buttons have testIDs share-whatsapp and share-email.
8. EXCLUSIONS: no network, no sending, no new dependency, no screen edits, no invented channels. Use theme tokens only (no hard-coded colours).
11. TESTS: empty list, one option, both options, onSelect called with the right value, labels present. Await render and fireEvent (this testing-library version is async).
10. ACCEPTANCE: tests pass; a hard-coded colour or a missing label makes the existing safety tests or yours fail.
```
