# M2 close-out (Claude, 19 Dec 2026)

M2 exit (MILESTONES.md): "Idle/revoke/cross-tenant/no access tests and device walkthrough". Evidence is CI amd64 unless marked. Nothing here claims production readiness.

| M2 exit item | Evidence | State |
|---|---|---|
| Sign-in, refresh rotation, reuse revokes the family, logout and logout-all | `services/auth/tests/test_sessions.py` (reuse, 20 concurrent refreshes, logout, internal revoke-all); mobile single-flight and lost-response tests in `apps/mobile/__tests__/auth.test.ts` | Done (T04, #17) |
| 15-minute idle logout | Server: `test_sessions.py::test_idle_timeout_throttled_touch_and_non_sliding_refresh_or_poll`, `test_foreground_touch_after_throttle_extends_idle`, `test_resilience.py::test_warm_cache_cannot_override_pg_revocation_idle_or_absolute_expiry`. Phone: the app has no idle timer of its own; it reacts to the server's `AUTH_SESSION_EXPIRED` (new test in `auth.test.ts`, with a failing control) | Done. Gap closed in this PR |
| Revoke: grant removed, next request 403 `CONTEXT_REVOKED` (D6) | `services/core/tests/test_permission_epochs.py` (14 tests), `test_permission_epochs_truncate.py`; 7 plus 11 mutation proofs (T06.1, T06.2); mobile 401 and revoke re-check in `contextScreens.test.tsx` | Done server side (#51, #53). Phone re-run NOT RUN |
| Cross-tenant | `test_tenant_routing.py` (own-database rows only, forged tenant or database ignored, cross-database connect denied), `test_rls.py` (as the tenant's real non-superuser role), `test_permissions.py` | Done (#31, #53). Load across several workers NOT RUN |
| No access | `test_context.py` (no grants, single company never given to an unauthorized user), `contextScreens.test.tsx` no-access screen, D5 Retry fix (#49) | Done |
| Device walkthrough | DG1 (#48) on a Vivo V60E, Android 16: D1, D3, D4, D7, D8, D10, D11, D13, D14 pass; D5 failed then fixed in #49 | Partial |

## NOT RUN
- Phone re-run of D5 and D6 after #49 and the server fix (Antigravity's task).
- D9 (200% font at 320 dp), D12 (10-cycle memory), D2 live logcat, airplane mode, TalkBack audio.
- iOS device of any kind.
- Several app workers against the connection budget; Compose with provisioned tenant databases.
- Production provisioning checks (`REVOKE CONNECT` from PUBLIC on the control-plane database).
- Real ERP data, Google sign-in (T04G), password-reset route.

## Needs Mama's walkthrough
Confirm: D12 (usernames unique per tenant only), the password-reset route behind "Need help signing in?", the field-border contrast choice, and the sign-in and company/branch/outlet/year selection on a real phone with synthetic data, including the "Session ended" message after idle.
