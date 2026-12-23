# Mobile Testing & Release Audit + Mobile Testing and Release Requirements

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. No CI/CD pipeline was run for this audit. Labels: see [README](README.md).

## Part A — Audit

| Area | Existing | Evidence | Status |
|---|---|---|---|
| Unit tests | Jest + jest-expo; auth, session, org setup, context flow, platform adapter, safety, network rule | 11 suites | **Local run 20 Dec: 207/207 passed** (Node 25.8.1, not the required Node 24) |
| Component tests | React Native Testing Library: login, login polish, context screens, scenarios | `__tests__/*.test.tsx` | Passed in the same run |
| Integration tests (app ↔ real API) | None in the mobile repo; backend contract tests exist (`auth-contract.yml`) | .github/workflows | Partial |
| API tests | Backend pytest suites (auth, core) | services/*/tests | Exist; not run in this audit |
| End-to-end tests | **None** (Maestro is the candidate, DECISIONS #14; no flows found) | no `.maestro` folder | Missing |
| Type checking | `tsc --noEmit` | local run | **Passed (exit 0)** |
| Lint / format | ESLint + Prettier | local run | **0 errors, 1 warning** (unused eslint-disable at `__tests__/device-gate-network.test.ts:106`) |
| Coverage | Not measured in this audit | — | Unknown |
| CI | GitHub Actions `typescript.yml` covers mobile; `deploy.yml` is double-gated with no deploy steps (DECISIONS #23) | .github/workflows | Exists; **not run** here |
| Android build | EAS profiles `device-gate`, `release-control` (APK), `production` (AAB) | eas.json | Android release build approved for the device gate (#69); DG1 done on one phone |
| iOS build | **No iOS profile; no iOS device test** | eas.json; M2-CLOSEOUT "NOT RUN" | Missing (Android first by decision #71) |
| Signing / provisioning | Managed by EAS (not inspected); no credentials in the repo | eas.json | Not verified |
| Environment config | dev / device-gate / release-control / production; **no staging**; production lacks an API URL | eas.json | Partial |
| Crash reporting / analytics | None installed (Sentry is a candidate, #14) | package.json | Missing |
| Physical device testing | DG1 on Vivo V60E, Android 16; re-test of D5/D6/D9/D12/D14 recorded in #54 (not re-read here) | M2-CLOSEOUT; git log | Partial |
| Tablet testing | None | — | Missing |
| Network interruption / offline | Airplane-mode test NOT RUN | M2-CLOSEOUT | Missing |
| Accessibility | Labels present in code; TalkBack audio and 200% font NOT RUN at M2 close | M2-CLOSEOUT | Partial |

## Part B — Testing and Release Requirements

| ID | Requirement | Status |
|---|---|---|
| TST-01 | Unit + component tests for every screen state (loading, empty, error, offline, no-permission, success) | **Selected** (QUALITY-GATES; DECISIONS #72 functional states) |
| TST-02 | E2E critical journeys on release builds: login → context → report Search → drill → PDF → share → logout; idle and revoke | **Selected** direction (Maestro candidate) |
| TST-03 | Device matrix: lowest supported Android with 3–4 GB RAM, a typical 6 GB Android, the newest Android; oldest supported and current iPhone; one tablet per OS if tablets are supported | **Selected** (MOBILE-ENGINEERING.md:11) |
| TST-04 | Network: slow 4G, offline, flapping, captive portal, server 429/503, timeout at 10 s | **Selected** |
| TST-05 | Session: expiry mid-Search, refresh race, revoke during a drill, 15-minute idle, logout-all from another device | **Selected**; most covered by unit tests, device proof partial |
| TST-06 | Security: MASVS L1 checklist, token-at-rest inspection, no secrets in the bundle, dependency audit, TLS-only build check | **Selected** direction |
| TST-07 | Performance: cold start to usable login, first report page, scroll at 10k virtual rows, memory over 10 cycles (N02–N06) | **Selected** (NFR-SLO) |
| TST-08 | PDF: 1-page invoice, 50-page ledger, 200-page GST report; open, zoom, share, print; Hindi/Telugu glyphs; low-end Android memory | Proposed |
| TST-09 | Barcode: real client labels, glare, curved fabric, damaged codes; hardware wedge scanner | Proposed (if MD-06 approved) |
| TST-10 | Printing: only the printer models the owner approves; A4 + thermal widths | **Captured** (PRD: no unverified printer claim) |
| TST-11 | Accessibility: TalkBack, VoiceOver, font scale 100/200%, 44/48 dp targets, contrast | **Selected** (N12) |
| TST-12 | Release: protected CI, signed builds, human review, staged rollout (internal → closed testing → production %), rollback plan, crash-free sessions threshold | **Selected** (RELEASE-CHECKLIST, APP-STORE-RELEASE) |
| TST-13 | Crash reporting and diagnostics with PII scrubbing, release health dashboard | Proposed tool choice (Sentry candidate); privacy review required |
| TST-14 | Never claim a test passed without an executed run and its output | **Selected** (CLAUDE.md) |

### Release readiness verdict
**Not release-ready, and not expected to be**: the app is at the M2 shell stage. Blocking for any store release: report features, iOS build and device tests, staging environment, crash reporting, E2E suite, privacy and store listings (PRIVACY-COMPLIANCE, APP-STORE-RELEASE).
