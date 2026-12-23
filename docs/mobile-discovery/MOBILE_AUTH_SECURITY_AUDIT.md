# Mobile Authentication & Security Audit + Requirements

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. No secrets are reproduced here. Labels: see [README](README.md).

## Part A — Audit

| Area | Existing implementation | Evidence | Status |
|---|---|---|---|
| Login | Username + password to FastAPI auth (sole JWT issuer, ADR-37); ERP credential verifier behind it | apiClient.ts:265-283; authsvc/app.py:236 | Implemented and verified |
| Logout (this device) | Server logout with refresh token, then local wipe | sessionManager.ts:410-414 | Implemented and verified |
| Logout all devices | `logout-all` | sessionManager.ts:418-421; more.tsx:242 | Implemented and verified |
| Access-token storage | Inside the session envelope in **SecureStore**, `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (not synced to iCloud/backups) | [tokenStorage.ts:179-180](../../apps/mobile/src/auth/tokenStorage.ts) | Implemented. Note: MOBILE-ENGINEERING.md:5 says "access token short-lived **memory**"; today it is persisted in SecureStore with the refresh token. Low risk, but a doc-vs-code drift (finding MF-22) |
| Refresh-token storage | SecureStore, same envelope; rotation with reuse detection server-side | tokenStorage.ts; M2-CLOSEOUT | Implemented and verified |
| Token expiry / renewal | Single-flight refresh on 401, generation guard, rotation-pending recovery | sessionManager.ts:157-405 | Implemented and verified |
| Idle timeout | **15-minute idle enforced server-side**; background `sync-status` polling does not extend it | views.py:88-89; M2-CLOSEOUT | Implemented (server); verified in CI |
| Password reset | Not implemented ("Need help signing in?" route pending Mama) | M2-CLOSEOUT | Missing |
| Multi-device login | Allowed; independent device sessions (`auth.device_session`) | [models.py:23-35](../../services/auth/authsvc/models.py) | Implemented |
| Device registration | Server stores an optional `device_label`; **the app never sends one** ([app/index.tsx:370](../../apps/mobile/app/index.tsx)); no installation id or platform | apiClient.ts:265-274 | Partial |
| Session revocation | Global revoke on password change / inactivation; internal `revoke-all` | authsvc/app.py:355 | Implemented and verified |
| Tenant / org | Workspace code → organization (**mock resolver**), then server-derived tenant | orgSetupService.ts:21 | UI real, data mock |
| UserId | From token / `/api/v1/me` | (tabs)/index.tsx:67 | Implemented |
| Company / Branch / Outlet / FY | Server-validated selection; foreground re-check; 403 `CONTEXT_REVOKED` returns the user to selection | contextApi.ts; OrgContextProvider.tsx:62 | Implemented and verified |
| Roles and permissions | Enforced server-side (`require_permission`, permission epochs moved by DB triggers) | core/identity/permissions; DECISIONS #73 | Implemented (backend) |
| Biometric | None | — | Missing (owner decision MD-08) |
| HTTPS | Enforced outside development; Android cleartext allowed only to loopback in the `device-gate` build, pinned off in production | apiClient.ts:110-118; app.config.js:5-21; eas.json | Implemented and verified |
| Certificate pinning | None | — | Not implemented (Proposed: evaluate; pinning raises outage risk on certificate rotation) |
| Sensitive logging | No client logger; tests check login hygiene | `__tests__/login-hygiene.test.ts` | Implemented (no leaks found by tests) |
| Local DB protection | No local DB exists yet | — | n.a. |
| App permissions | None requested (no camera, notifications, location) | app.json plugins | Minimal: good |
| Root/jailbreak, tamper | None | — | Not implemented; decision MD-18 |
| Dependency vulnerabilities | `bun audit --audit-level=high` documented in README:22; security workflow exists | apps/mobile/README.md; .github/workflows/security.yml | **Not run in this audit** |

**Key principle verified:** hiding a UI control is never treated as authorization. Every permission check found is on the server.

## Part B — Mobile Authentication and Security Requirements

| ID | Requirement | Status |
|---|---|---|
| SEC-01 | Tokens only in SecureStore/Keychain/Keystore, never AsyncStorage or `EXPO_PUBLIC_*` | **Selected** (MOBILE-ENGINEERING.md:5) |
| SEC-02 | Short-lived access token, rotating refresh token with reuse detection, single-flight refresh | **Selected**; implemented |
| SEC-03 | 15-minute inactivity logout without warning, server-enforced | **Selected** (PRD; DECISIONS #09) |
| SEC-04 | Logout = this device only; password change or inactivation = global revoke | **Selected** (PRD core journey) |
| SEC-05 | Clear every cached sensitive item (reports, PDFs, drafts, preferences) on logout, account inactive, permission revoke and lease expiry | **Selected** (MOBILE-ENGINEERING.md:5); no cache exists yet |
| SEC-06 | Send a stable per-install device id + platform + app version at login; show a "Signed-in devices" list with per-device revoke | Proposed (MD-12) |
| SEC-07 | Optional biometric **app lock** that unlocks the existing session; it never replaces the password and never permits offline login | Proposed (MD-08) |
| SEC-08 | No offline login without an approved policy | **Selected** (MOBILE-ENGINEERING.md:5; DECISIONS #09 offline lease unresolved) |
| SEC-09 | Screen-capture protection and app-switcher blur on report, PDF and amount screens | Proposed (owner decision, part of MD-18) |
| SEC-10 | Mask sensitive values (party mobile numbers, bank details, outstanding amounts) unless the permission allows them | Proposed; needs the permission model from desktop |
| SEC-11 | Downloaded PDFs stored in the app sandbox only, encrypted at rest where supported, auto-deleted after N days or on logout; sharing is an explicit, audited user action | Proposed (MD-15) |
| SEC-12 | Device loss: owner/admin can revoke a device remotely; the app wipes on the next contact; time-bound offline lease | Proposed (device revoke exists server-side through logout-all) |
| SEC-13 | Root/jailbreak detection is a **signal**, not a block (warn + audit), unless the owner requires blocking | Proposed (MD-18) |
| SEC-14 | Dependency audit (`bun audit`, pip-audit) at high severity in CI; OWASP MASVS L1 checklist before release | **Selected** direction (DECISIONS #14); evidence NOT RUN |
| SEC-15 | Google sign-in (and Microsoft under consideration) through the auth service, not the client alone | **Captured** (DECISIONS #53) |
| SEC-16 | No personal data to any AI provider without consent and vendor review | **Selected** (CLAUDE.md; PRIVACY-COMPLIANCE) |
