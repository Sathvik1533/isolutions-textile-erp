# Two-Phase Delivery and NFR Hardening Queue

- **Owner decision, 22 Dec 2026 (Mama):** development does not pause while the premium models are at their limits. Open-source and free-tier agents build the functionality of all milestones, **including the backend pieces and live integration that Mobile needs**. The owner does not pre-judge what those models can reach: they go **all in**, non-functional requirements included, and Claude reviews everything afterwards, closes whatever remains with Claude Code, and runs a dedicated UI/UX polish session ([UI_UX_POLISH_SESSION_PLAN.md](./UI_UX_POLISH_SESSION_PLAN.md)).
- **Scope note:** this extends the earlier Mobile-only scope to backend work that Mobile needs, in `services/auth` and `services/core` only, through named packets only. Desktop ERP, Web ERP and Website are still out of scope.
- **Reviewer note:** all-in is the right call if two things hold. (1) Agent work stays on task branches and nothing counts until Claude has reviewed it. (2) The mandatory rules and the security baseline below stay in force: ambition is not permission to skip them. An agent that cannot meet them stops and reports; it does not ship.

## Phase 1: agents (all in: functional first, non-functional attempted)

Deliver working behaviour with tests, and attempt the non-functional checks they can run (security negatives, coverage, accessibility guards, resilience and performance checks), following the mandatory rules M1 to M19 in the agent prompt. Output is local commits on `task/*` branches plus evidence files. Phase 1 is "implemented, tests pass, review pending". It is never "done".

## Phase 2: Claude (independent review, closing remaining gaps, polish)

Runs when Claude is available. Anything an agent already met is verified, not redone; anything it did not reach is closed here. Order: security and tenant isolation first, then correctness of integration, then performance and resilience, then accessibility and privacy, then UX polish. Nothing is merged into the shared branch before its Phase 2 checks for that task pass.

## Security baseline that cannot wait for Phase 2

Applies to every Phase 1 task: server-side authorization (deny by default); no tenant, role or balance taken from the client; no secrets or personal data in code, logs or tests; no new dependency; idempotent writes; problem+json errors with no stack traces; backend changes ship with negative authorization tests (another user, another tenant, expired or revoked session). A task that cannot meet these is `BLOCKED`, not "to be fixed later".

## NFR queue for Claude (IDs from `docs/NFR-SLO.md`)

| NFR | What the requirement says (short) | Phase 1: agents attempt | Phase 2: what Claude checks |
|---|---|---|---|
| N08 Security | No unresolved critical or high finding; no cross-tenant read or write; 15 min inactivity revocation | Baseline above; negative tests | Line-by-line security review; try cross-tenant and replay attacks in tests; threat-model any new endpoint |
| N11 Privacy | No secrets or raw personal data in logs; provider disclosure | No personal data in logs, tests, prompts | Log-redaction review; data inventory update |
| N13 Maintainability | CI green; 80% branch coverage on owned auth, billing and domain modules | Tests with each change | Coverage report on those modules; mutation checks; CI on PR #78 |
| N04 Poor network | Progress within 300 ms; clear retry; usable on simulated 4G | Use the existing resilience layer; no custom retry code | Device test on a throttled network; verify cancel, dedupe, stale rules |
| N06 Mobile resources | Cache 50 MB target; no OOM or ANR in 30 min of scrolling | No unbounded lists or caches | Profile memory on a phone; list virtualization review |
| N02 and N03 Speed | Cold start p95 at most 3 s; page latency targets | None | Release-build traces on a real device; report page timing |
| N07 Reliability | At least 99.5% crash-free in pilot | Error boundaries in place | Crash and ANR review on devices; telemetry set-up |
| N12 Accessibility | Screen reader, 200% text, contrast, touch targets 44 pt or 48 dp | Labels, roles, theme tokens, MOB-A1 guards | TalkBack and VoiceOver runs; contrast check; focus order |
| N19 Usability | Task-completion testing with real users | None | Plan and run with Mama's users; UX polish session |
| N05, N21 to N24 Scale and fairness (backend) | Row-count ladder, connection budgets, fair scheduling, failure fallbacks | Follow existing patterns; no new pooling | Load and soak on synthetic data; connection-budget review |
| N16 Observability and N18 Release | Alerts, rollback, signed builds | None | Runbooks, release rehearsal (needs accounts and devices) |
| N14 and N15 AI quality, latency, cost | Accuracy, latency, cost caps | Mock provider only | Evaluate with real samples after provider approval |

## Exit rule

A milestone reaches "reviewed" only when its rows above have evidence, and "production ready" only with devices, CI and owner sign-off ([MOBILE_V1_PRODUCTION_READINESS_CHECKLIST.md](./MOBILE_V1_PRODUCTION_READINESS_CHECKLIST.md)).
