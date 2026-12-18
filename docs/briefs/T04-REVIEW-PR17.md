# Claude review: PR #17 (T04 real login)

Status: **NOT ACCEPTED YET. Fixes needed before merge.** Reviewer: Claude. Reviewed: head `650458c84b18e6c3895a57d56da7caa1e7074c03` (branch `feat/T04-real-login`, 81 files, +8528/-627). PR is still DRAFT; the builder keeps it draft until Sathvik says otherwise.

Written for: Sathvik (decision record) and the Antigravity builder (fix list).

## What was checked
- Read the builder report (`docs/reports/ANTIGRAVITY.md` on the PR branch) and compared it with the branch.
- `gh pr checks 17` on the head: every check passed (Build images for auth, core and ai-sync; Compose foundation (CI amd64); Lint, format, types, tests for auth, core, ai-sync, mobile and design-tokens; Migration validation; Gitleaks; actionlint; dependency review; repo hygiene).
- Security read: `services/auth/authsvc/app.py` (login, request limits, errors), `services/core/core/identity/authn.py` (Bearer parsing, JWT checks, live session and identity checks), `services/core/core/identity/views.py` (internal endpoints, outbox), `services/core/core/internal.py` (service credential), `services/auth/authsvc/verifier.py` (mock verifier guard), `apps/mobile/src/auth/apiClient.ts` (API URL rules).
- NOT RUN locally by Claude: no test, lint or Trivy run on this head. Test results below are CI results on the exact head only.

## What is good
- Mock ERP verifier fails closed outside `local` and `ci` (`verifier.py`).
- Internal identity endpoints use a constant-time service token check and never accept user tokens (`internal.py`).
- Django verifier pins `alg=EdDSA`, `typ=at+jwt`, `kid`, `iss`, single-string `aud`, required claims and an access-lifetime ceiling. Leeway applies only to `iat`/`nbf`, never `exp` (`authn.py`).
- Authorization header size cap, Bearer scheme check and whitespace rejection in `authn.py`.
- Any auth-side outage on a protected request returns 503 `AUTH_UNAVAILABLE`, not 500 (`authn.py`, `views.py`).
- Mobile API URL: `http` allowed only in dev; release builds require `https` and throw if the URL is missing or embeds credentials (`apiClient.ts`).
- Compose probe moved to `/internal/v1/identity/resolve` (fix `1c3a7f4`). The older `check_core_service` note in the report is out of date (see Fix 1).

## Fixes required (numbered; the builder does these, Claude re-checks)
1. **Report is stale and wrong about CI.** It says the head is `a827090` and that `Compose foundation (CI amd64)` FAILED. On `650458c` that check PASSES (run `50288163230`, job `155111437692`). Update the report with the real head SHA, the real check results and the real run links. Remove the "live Compose FAIL" row.
2. **Django 5.2 LTS fallback did not run on this PR.** The brief (`docs/briefs/T04.md`) and DECISIONS #31 require both Django 6.1.4 and 5.2.20. `.github/workflows/auth-contract.yml` runs only when files under `tests/spikes/auth-contract/**` change. This PR does not change them, so the "Auth contract (v61/v52)" job did not run. Required: either show a local run of both variants with output, or a CI run that covers `services/**` (a CI change, which needs Sathvik's approval under DECISIONS #49). Until then this row is NOT RUN.
3. **Map the 87 spike tests.** The spike has 66 test functions (`tests/spikes/auth-contract/app/tests`); the 87 in the brief likely counts parametrized cases. The ports in `services/auth/tests` and `services/core/tests` contain 202 test functions. The report must map each spike test (or case) to its ported location so the "87 pass in the real services" row can be checked.
4. **Mobile `act(...)` warnings** in `apps/mobile/__tests__/login.test.tsx` are reported but not fixed. Fix by awaiting state updates in the tests. Not a blocker alone.
5. **Physical device result is expected, not a defect.** "Temporarily unavailable" on the Vivo V60E is correct while the backend is bound to `127.0.0.1` (DECISIONS #46). Phone-to-backend login needs the development-only LAN configuration from T03 (DECISIONS #36, #46). The report must keep this as NOT RUN and must not describe it as a T04 failure.

## Blocking design or policy questions (not for the builder to decide)
- Merge: this PR changes the auth boundary, so under DECISIONS #49 Claude does not merge it. Sathvik decides after fixes 1–3.
- Fix 2 option "add a `services/**` trigger to `auth-contract.yml`" is a CI change; it needs Sathvik's written approval.

## Verdict
**NOT ACCEPTED YET.** Fixes 1–3 are required. Fixes 4–5 are required in the report and tests but do not block. After the builder refreshes the report and fixes 1–3 pass, Claude re-runs the light checks on the new head and reports to Sathvik for the merge decision.
