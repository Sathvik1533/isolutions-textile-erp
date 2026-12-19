# DG1 Android release-build device gate report

Status: **Partial device evidence collected — ready for Claude review.**
Label: **development evidence only, release build, one device.**
Nothing in this report claims production readiness, iOS readiness, or real Desktop ERP synchronization.

## Device & build metadata
- **Phone:** `vivo V2513` (`V2513i`), serial `10BG2313DE006XZ`
- **OS:** Android `16` (API `36`), build `PD2504BF_EX_A_16.1.20.0.W30`
- **RAM:** `7651148 kB` (~8 GB class)
- **Display:** `1080x2392` @ `440 dpi`
- **App:** `com.isolutionsaiii.erp` `versionName=0.1.0` `versionCode=1` (`minSdk=24`, `targetSdk=36`, flags `[ HAS_CODE ALLOW_CLEAR_USER_DATA ALLOW_BACKUP ]`, **no `DEBUGGABLE` flag**)
- **Base commit:** `origin/main` `ea2dcf1` (includes merged PR #36 `10f9bca`)
- **Branch:** `feat/DG1-android-gate` (draft PR)
- **EAS builds (free plan, `@isolution-textile-erp/isolutions-textile-erp`, project `78904033-876f-431d-bb3e-7ee73f151bbb`):**
  - `device-gate` (`DEVICE_GATE=1`): https://expo.dev/accounts/isolution-textile-erp/projects/isolutions-textile-erp/builds/79febf27-acc3-48b8-a517-23e24a05deb2
    - APK SHA-256: `91a2fbbcbd0a0e27513d204e6dde4aa9f40cee504f3a203af31b3ba117005255` (`95.5 MB`)
  - `release-control` (`DEVICE_GATE=0`, for D2): https://expo.dev/accounts/isolution-textile-erp/projects/isolutions-textile-erp/builds/63b09b4c-d801-4e3a-994a-c3ed6736e747
    - APK SHA-256: `9545abe9fd369c4c85c5d867851b1b80114bff8b26735e31a57378e77f34a665` (`95.5 MB`)
- **Backend reachability:** isolated local `dg1-pg` (`postgres:17.11`, `127.0.0.1:54350`, 256 MB cap) + `dg1-valkey` (`valkey/valkey:9.2.2`, `127.0.0.1:6390`, 64 MB cap) + `core` gunicorn (`127.0.0.1:18002`) + `auth` uvicorn (`127.0.0.1:18001`) + `scripts/device-gate/loopback_gateway.mjs` (`127.0.0.1:18000`) + USB `adb reverse tcp:18000 tcp:18000`. **No tunnels, no LAN binding, no public URL.**

## Network-rule proof (for Sathvik's approval before merge)
1. **Build-time verifier (`node scripts/device-gate/verify_network_rule.mjs`):**
   - `PASS [normal release XML]: cleartext refused everywhere`
   - `PASS [DEVICE_GATE=1 XML]: base-config false, loopback only (127.0.0.1, localhost)`
   - `PASS [failing control]: normal-release verifier rejected DEVICE_GATE=1 XML`
   - `PASS [failing control]: gate verifier rejected non-loopback domain`
   - `PASS [expo config normal]: extra.deviceGate=false`
   - `PASS [expo config gate]: extra.deviceGate=true`
2. **Unit tests (`apps/mobile/__tests__/device-gate-network.test.ts`):** 11/11 suites, 196/196 tests passed (`--ci --maxWorkers=2`), including failing controls proving `resolveApiBaseUrl()` refuses `http://127.0.0.1:18000` when `EXPO_PUBLIC_DEVICE_GATE` is unset or `'0'`, and refuses non-loopback `http://` hosts (`192.168.1.5`, `example.com`, `127.0.0.1.evil.com`, `localhost.evil.com`) even when `EXPO_PUBLIC_DEVICE_GATE='1'`.
3. **Binary APK proof (compiled `res/8G.xml` inside the EAS release APKs):**
   - `device-gate.apk` (`res/8G.xml`, `652` bytes): strings = `127.0.0.1`, `base-config`, `cleartextTrafficPermitted`, `domain`, `domain-config`, `includeSubdomains`, `localhost`, `network-security-config`.
   - `release-control.apk` (`res/8G.xml`, `264` bytes): strings = `base-config`, `cleartextTrafficPermitted`, `network-security-config` (NO `domain-config`, NO `127.0.0.1`, NO `localhost`).

## Checklist D1–D14 (development evidence only, release build, one device)

| # | Check | Result | Measured value / evidence |
|---|---|---|---|
| D1 | Release APK builds cleanly & installs without Metro/dev menu | **PASS** | EAS `device-gate` APK (`95.5 MB`, SHA-256 above) installed via `adb install -r`; `pm list packages` shows `com.isolutionsaiii.erp` v0.1.0, no `DEBUGGABLE` flag; rendered Org Setup & Sign in with zero Metro server. Second clean build = `release-control` APK (also succeeded on EAS). |
| D2 | Normal (non-gate) release build refuses cleartext | **PARTIAL** | Binary proof PASS: `release-control.apk` `res/8G.xml` has NO `domain-config` / `127.0.0.1` / `localhost`. Source & Jest failing controls PASS. **Live device install & blocked-request logcat line: NOT RUN** (phone auto-locked before switching APK). |
| D3 | Cold start to usable login (`am start -W`, 5x) | **PASS** | Awake `COLD` runs (`com.isolutionsaiii.erp/.MainActivity`): `348 ms`, `364 ms`, `340 ms`, `333 ms` (**median `344 ms`, worst `364 ms`**; Run 1 hit warm instance `LaunchState: UNKNOWN`, `TotalTime: 0`). Earlier screen-asleep 5 `COLD` runs: `477`, `401`, `358`, `345`, `394 ms` (median `394 ms`). Reading vs N02 (3,000 ms p95): well under, reading only. |
| D4 | Sign in with synthetic account + org context cascade | **PARTIAL** | End-to-end phone login worked (`POST /api/v1/auth/login -> 200`, `GET /internal/v1/jwks -> 200`, `POST /internal/v1/sessions/introspect -> 200`, `GET /api/v1/context -> 200` in `212.8 ms`, `GET /api/v1/context/options -> 200` in `21.6 ms`). Direct backend contract check confirmed: `admin` (`U4`) returns 3 companies (`CBE-MILLS`, `ERODE-WEAVES`, `SURAT-TEX`); `manager` (`U3`) auto-selects `company` and returns 2 branches (`AHM`, `SUR`); `clerk` (`U1`) auto-selects `company`, `branch`, `outlet` and returns 2 FYs (`2025-26`, `2026-27`). **Interactive phone walk of multi-option picker: NOT RUN** (phone logged in as `U2`/`viewer` then auto-locked). |
| D5 | No-access account | **FAIL (gap found)** | Real phone sign-in as `viewer` (`U2`, zero grants) rendered **"No company access"** cleanly (`d5_no_access.png`). **Defect:** screen offers **Log out** only — **no Retry button** (checklist D5 requires *"retry works"*). Suggested fix: add a Retry action in `apps/mobile/app/no-access.tsx` that re-calls `refreshContext()`. |
| D6 | Revoked mid-session | **NOT RUN** | Phone auto-locked before completing interactive `admin` selection and live grant revocation in `dg1-pg`. |
| D7 | Offline and server down | **NOT RUN** | Phone auto-locked before Airplane mode / stopped-gateway test. |
| D8 | Back button and app switch | **NOT RUN** | Phone auto-locked before hardware-back / 2-minute background / rotate-lock walkthrough. |
| D9 | Font scale 200% at 320 dp | **NOT RUN** | Phone auto-locked; display settings were NOT altered (so no restore needed). |
| D10 | Touch targets and TalkBack | **NOT RUN** | Phone auto-locked before TalkBack walkthrough and bounds audit. |
| D11 | Smoothness (`dumpsys gfxinfo`) | **NOT RUN** | `dumpsys gfxinfo com.isolutionsaiii.erp` returned no frame stats on the locked/static screen; needs scroll + login animation pass. |
| D12 | Memory (`dumpsys meminfo`, 10 cycles) | **PARTIAL** | Single-cycle readings captured (NOT 10 cycles): post-launch idle `TOTAL PSS: 159,689 KB` (`RSS: 271,980 KB`, `SWAP PSS: 1,943 KB`); post-login idle `TOTAL PSS: 133,447 KB` (`RSS: 219,624 KB`, `SWAP PSS: 29,871 KB`). 10-cycle growth check: **NOT RUN**. |
| D13 | No secrets in logs (`logcat`) | **PASS** | Inspected `45,121` `logcat` lines after live login/context/options calls: `Bearer `: **0**, `Authorization:`: **0**, `eyJ` (JWT): **0**, synthetic seed password: **0**, `SURAT-TEX`: **0**. |
| D14 | Cleanup | **PASS (pending APK decision)** | `device-gate.apk` kept installed on Vivo V60E for Sathvik/Claude re-test; phone display/font settings untouched. Note: `adb reverse`, `dg1-pg`/`dg1-valkey`, daemons, and `~/.dg1-scratch` will be stopped/removed right after Sathvik finishes interactive phone checks (or on request). |

## Diagnosis of `"No company access"` report
Sathvik reported seeing **"No company access"** after signing in and asked for a diagnosis.
- **Root cause (verified in `auth.device_session`):** both phone logins were as **`U2` (`Synthetic Viewer`)**, which intentionally has **zero** `orgctx_contextgrant` rows in `seed_t05_synthetic`.
  - `auth.device_session` rows: `U2 | Synthetic Viewer | 11111111-1111-4111-8111-111111111111 | 2026-12-19 06:59:59Z` and `07:01:55Z`.
- **Database grants verified in `dg1-pg`:** `U4` (`admin`) has 3 company grants (`CBE-MILLS`, `ERODE-WEAVES`, `SURAT-TEX`), `U3` (`manager`) has 1 company grant (`SURAT-TEX`), `U1` (`clerk`) has 1 outlet grant (`SURAT-TEX / SUR / S1`), `U9` (`other`) has 1 grant in `site-b` (`ORG-B-CO`).
- **Live HTTP verification against `http://127.0.0.1:18000`:**
  - `admin` → `login=200`, `ctx=200 {"state":"none"}`, `opts=200 level="company"` (3 companies)
  - `manager` → `login=200`, `ctx=200 {"state":"none"}`, `opts=200 level="branch"` (`auto_selected=["company"]`, 2 branches)
  - `clerk` → `login=200`, `ctx=200 {"state":"none"}`, `opts=200 level="financial_year"` (`auto_selected=["company","branch","outlet"]`, 2 FYs)
  - `viewer` → `login=200`, `ctx=200 {"state":"none"}`, `opts=200 state="no_access"`

## Findings & UI/UX feedback for Claude
1. **`D5` missing Retry button (`apps/mobile/app/no-access.tsx`):** Screen shows **Log out** only. Add a **Retry** button that re-queries context options without forcing logout.
2. **Sathvik's UX feedback (19 Dec):** On the real Vivo V60E, the **Organization setup**, **Sign in**, and **No company access** screens render cleanly in dark mode O06, but Sathvik finds the UI still too bare/shell-like (logo slot deferred per #59; visual polish pass requested in future task).
3. **`apiClient.ts` release blocker:** `apps/mobile/src/auth/apiClient.ts:104` rejects all non-`https://` URLs when `__DEV__ === false`, even with Android Network Security Config allowing loopback. Sathvik authorized a minimal `EXPO_PUBLIC_DEVICE_GATE === '1'` loopback-only (`127.0.0.1` / `localhost`) guard in commit `2b2cc9c`.
4. **`infra/compose/nginx.conf` limitation:** `nginx.conf` only forwards `GET/HEAD /healthz` and `/readyz` by design. DG1 used `scripts/device-gate/loopback_gateway.mjs` (fixed in `d152660` to route `/api/v1/auth/*` to `auth` instead of `core`).

## Commands to repeat
```bash
node scripts/device-gate/verify_network_rule.mjs
cd apps/mobile && bun run lint && bun run typecheck && bun run test -- --ci --maxWorkers=2
# Build APKs on EAS free plan (requires Sathvik's Expo login):
cd apps/mobile && npx --yes eas-cli build --platform android --profile device-gate --non-interactive
cd apps/mobile && npx --yes eas-cli build --platform android --profile release-control --non-interactive
# Install & cold-start check (USB):
adb reverse tcp:18000 tcp:18000
adb install -r ~/.dg1-scratch/device-gate.apk
adb shell am start -W -n com.isolutionsaiii.erp/.MainActivity
```
