# Antigravity Implementation Handoff — Mobile App V1 (Android & iOS)

- **Workspace:** `/Users/k.sathvik/Downloads/isolutions-textile-erp`
- **Active Branch:** `agent/antigravity-implementation`
- **Base Commit:** `336e0f5078377170faebe605fec563dfa1762be8` (`feat/MR1-t09-t11-grid-tree-tabs`)
- **Review Status:** `PENDING REVIEW` (nothing marked `REVIEWED`)
- **Scope Rule:** Edit ONLY `apps/mobile/` and `docs/handoff/`. Do NOT touch `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md`, `docs/DECISIONS.md`, `apps/web/`, `connector/`, `packages/contracts/`, or any external checkout/worktree.

---

## 1. M0 Baseline State & Verification Snapshot

- **Git Baseline:** Branched cleanly from `336e0f5078377170faebe605fec563dfa1762be8` (`0` behind `origin/main` `3c0c64f`; includes MR1 PRs `#70` & `#73`).
- **R1 Reconciliation Pack Included:**
  - `./SPECIFICATION_EVOLUTION_MASTER_REPORT.md`
  - `./POST_V3_6_OWNER_DECISIONS_AND_CHANGE_REGISTER.md`
  - `./AUTHORITATIVE_REQUIREMENTS_BASELINE.md`
  - `./OPEN_OWNER_DECISIONS_REGISTER.md`
- **R4 Handoff & Review Pack Included:**
  - `./REQUIREMENTS_IMPLEMENTATION_TRACEABILITY.md`
  - `./ANTIGRAVITY_IMPLEMENTATION_HANDOFF.md`
  - `./CLAUDE_INDEPENDENT_REVIEW.md`
  - `./CLAUDE_REVIEW_FINDINGS.md`
- **Baseline Verification Discipline:** Every slice from M0 to M5 must record exact tool versions, `python3 scripts/check_repo.py .`, `git diff --check`, `bun run lint`, `bun run typecheck`, `bun run test -- --ci`, `bun audit --audit-level=high` (when run), and preserve static guard tests (`apps/mobile/__tests__/safety.test.ts`, `apps/mobile/__tests__/login-hygiene.test.ts`, `apps/mobile/__tests__/device-gate-network.test.ts`).

---

## 2. Planned Implementation Slices (M0–M5)

| Slice | Title & Core Deliverables | Requirements Covered | Implementation Verification Status (5 Levels) | Production-Readiness Gaps | Claude Review Status |
|---|---|---|---|---|---|
| **M0** | **Reconciliation & Baseline Lock:** Establish `agent/antigravity-implementation` from `336e0f5`, commit R1 reconciliation & R4 handoff/traceability baseline in `docs/handoff/`, verify repo hygiene & baseline mobile test suite. | `MOB-BASE-00` | **Implemented:** Yes (docs & branch)<br>**Build verified:** N/A (docs-only)<br>**Unit-test verified:** Baseline Jest verified<br>**Integration-test verified:** No (`NOT RUN`)<br>**Database verified:** No (`NOT RUN`) | Docs-only checkpoint; no runtime fixes or backend merges yet (`CAT-D-01`). | `PENDING REVIEW` |
| **M1** | **Auth/Transport Hardening & Android/iOS Parity Foundation:** Pass `deviceLabel` from `app/index.tsx`; compose caller `AbortSignal` in `apiClient.ts`; add redacted diagnostic logger; guard `reportsApi.ts` release transport mode (`live` vs mock/unmerged M3); add iOS `eas.json` profiles keeping `DEVICE_GATE=1` strictly on `'device-gate'`; wire `safeAreaBottomClearance`, iOS `edgeSwipeBack`, Android hardware-back sheet hook, solid `PrivacyMask` (no `expo-blur`), and `ScreenErrorBoundary`. | `MOB-AUTH-01`, `MOB-PAR-01`, `MOB-RPT-01` (guard), `MOB-RES-01` (`AbortSignal`) | **Implemented:** No (`NOT YET IMPLEMENTED`)<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | `MockOrganizationResolver` active (`CAT-D-02`); iOS EAS build/simulator not yet verified (`CAT-D-05`); Android D5/D6/D9/D12/TalkBack re-run pending. | `PENDING REVIEW` |
| **M2** | **Offline/Network Resilience & Session-Scoped Cache Purge:** Pure-TS `AbortController` + 300ms search debounce, 3x exponential backoff + jitter for idempotent GETs, 4s slow-connection notice, `"Offline - showing saved data (as of ...)"` banner, bounded tenant+context+epoch-scoped cache adapter subscribed directly to `sessionManager`/`contextManager` to purge on logout, idle expiry, 401, or `CONTEXT_REVOKED`. | `MOB-CTX-01`, `MOB-RES-01` | **Implemented:** No (`NOT YET IMPLEMENTED`)<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | SQLite persistence (`expo-sqlite`) & native connectivity (`@react-native-community/netinfo`) deferred behind `VERSION-PINS.md` approval (`CAT-D-04`). | `PENDING REVIEW` |
| **M3** | **`T18` 5 BI Charts, `T15` Exports & A4 Print UI, `BUG-T09-2`:** Build 5 interactive `react-native-svg` charts consuming server snapshot series (`Sales trend`, `Receivables ageing`, `Stock by quality`, `Fabric pending at dyeing/job houses`, `Agent-wise sales`); visible-columns-only `POST /snapshots/{id}/exports`, in-app Exports list (`GET /exports` + `/download`, 5s->30s background-pausing polling), A4 print/share adapter, and `409 STALE_SNAPSHOT` (`BUG-T09-2`) guard + search abort wiring. | `MOB-BI-01`, `MOB-EXP-01`, `MOB-RPT-01` (`BUG-T09-2`/abort) | **Implemented:** No (`NOT YET IMPLEMENTED`)<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | `T18` formulas (`CAT-D-04`), R2 bucket purchase/activation (`CAT-D-04`), native `expo-print`/`expo-sharing` pins (`CAT-D-04`), and live M3 backend merge (`CAT-D-01`) remain blocked. | `PENDING REVIEW` |
| **M4** | **Mobile AI V1 & Global 15-Credit UI:** Build Unified Input Box (`ASK`, `EXPLAIN`, `CAPTURE`) + deterministic 0-credit router + non-AI helpers (`REMEMBER`, `WATCH`, contract-typed `AUTOMATE` draft/read-only adapter) keyed by `(tenant_id, user_id, context)` and purged on logout/revocation; Global 15-Credit balance display (`{credits, reserved, available}` per PR `#77`), `Idempotency-Key` on `POST /ai/tasks`, deterministic fallback on `402`/`403`; preserve `testID="ai-empty-state"`. | `MOB-AI-01`, `MOB-CRED-01` | **Implemented:** No (`NOT YET IMPLEMENTED`)<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | Provisional `CAPTURE` fields/fixtures (`CAT-D-03`), `WATCH` limits (`CAT-D-03`), live `T20` provider/DPA (`OD-16`, `CAT-D-03`), `AUTOMATE` outbound sending (`OD-19`), PR `#77` merge (`CAT-D-01`), and IAP/pricing (`CAT-D-05`) unresolved. | `PENDING REVIEW` |
| **M5** | **Device Sessions, `F09` Share, Accessibility & Parity Verification:** Device session list/revoke UI (`GET/DELETE /api/v1/auth/sessions`), `F09` manual share & read-only communication status adapter (zero provider SDKs/keys), WCAG 2.2 AA & 200% font@320dp checks across all screens, complete Android & iOS parity audit & final handoff packaging. | `MOB-SES-01`, `MOB-PAR-01` (audit), `MOB-RPT-01` (320dp/a11y) | **Implemented:** No (`NOT YET IMPLEMENTED`)<br>**Build verified:** No<br>**Unit-test verified:** No<br>**Integration-test verified:** No<br>**Database verified:** No | Central Communication provider (`OD-19`/`CAT-D-05`), field-border contrast (`CAT-D-05`), Apple Dev account & store distribution (`CAT-D-05`), and physical device accessibility runs pending. | `PENDING REVIEW` |

---

## 3. Cross-Slice Engineering Rules (Mandatory on Every Commit)

1. **No Unapproved Dependencies:** Do not add npm packages to `apps/mobile/package.json` without `VERSION-PINS.md` approval (`CAT-D-04`). Use already-installed packages (`react-native-svg`, `expo-secure-store`, `expo-haptics`, `lucide-react-native`, `react-native-safe-area-context`, `react-native-reanimated`).
2. **Preserve Existing Static Guards:**
   - Never use `expo-blur` (`#56`).
   - Keep `DEVICE_GATE=1` strictly on the `'device-gate'` profile in `apps/mobile/eas.json` (`__tests__/device-gate-network.test.ts`).
   - Obey `__tests__/safety.test.ts` and `__tests__/login-hygiene.test.ts`.
   - Preserve `testID="ai-empty-state"` in `apps/mobile/app/(tabs)/ai.tsx`.
3. **Fail-Closed Auth & Redaction:** Never trust client-supplied `tenant_id`, role, or credit balance; redact tokens, passwords, and PII from all diagnostic logs; include `request_id` support codes on `application/problem+json` error views.
4. **Honest Evidence Reporting:** Never claim `Integration-test verified`, `Database verified`, or `Production Ready` when executing against mocked HTTP or synthetic fixtures. Always list `NOT RUN` checks and `Production-Readiness Gaps` explicitly.
5. **Broken Link Guard:** Every Markdown change in `docs/handoff/` must pass `python3 scripts/check_repo.py .` (backtick paths outside `docs/handoff/`).
