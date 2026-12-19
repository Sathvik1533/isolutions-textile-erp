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
| D4 | Sign in with synthetic account + org context cascade | **PASS** | Live on `vivo V2513` (`device-gate.apk` over USB `adb reverse` -> real `auth` + `core` + `postgres:17.11`): signed in as `admin` (`U4`), walked **Company** (`CBE-MILLS`, `ERODE-WEAVES`, `SURAT-TEX`) → **Branch** (`AHM`, `SUR`) → **Outlet** (`S1`, `S2`) → **Financial year** (`2025-26`, `2026-27`) → **Home** (`Surat Textiles Pvt Ltd · Surat · Surat Ring Road · 2025-26`, `Synthetic Admin`, `Permission epoch: 1`). Also verified `Coimbatore Mills` auto-selected Branch and Outlet (`Branch: Auto-selected`, `Outlet: Auto-selected`) and jumped directly to calendar FY `2025` / `2026`. |
| D5 | No-access account | **FAIL (gap found)** | Real phone sign-in as `viewer` (`U2`, zero grants) rendered **"No company access"** cleanly (`d5_no_access.png`). **Defect:** screen offers **Log out** only — **no Retry button** (checklist D5 requires *"retry works"*). Fixed in follow-up branch `feat/T05P-polish`. |
| D6 | Revoked mid-session | **PARTIAL (gap found)** | Deleted `U4`'s `SURAT-TEX` grant live in `dg1-pg` while Home was open. (1) Tapping **Refresh** on Home did **NOT** detect the revoke — Home's Refresh only calls `GET /api/v1/me` (`200 OK`), not `GET /api/v1/context`. (2) Tapping **Switch** immediately called the backend and returned to **Select company** with ONLY `CBE-MILLS` and `ERODE-WEAVES` (`SURAT-TEX` removed immediately). Grant restored cleanly via `seed_t05_synthetic`. |
| D7 | Offline and server down | **PASS (server down)** | Stopped `loopback_gateway.mjs` while tapping a company option → showed **`Service unavailable` / `Temporarily unavailable. Try again shortly.` / `Support code: mob-mxu33f6j-mceckzwk`** and **`Retry`** (`70×48 dp`), zero crash, zero endless spinner. Restarted gateway & tapped **Retry** → recovered cleanly to **Select financial year** (`Coimbatore Mills`). Airplane mode sub-check: `NOT RUN`. |
| D8 | Back button and app switch | **PASS (back)** | Hardware Back on **Select financial year** exited the task cleanly to the previous activity (no back loop); relaunching resumed cleanly. 2-minute background return sub-check: `NOT RUN`. |
| D9 | Font scale 200% at 320 dp | **NOT RUN** | `wm size 880x1950` + `font_scale 2.0` triggered Vivo keyguard lock before screenshot; display immediately restored to `1080x2392`, `440 dpi`, `font=1.15`. Needs manual unlock during resize check in `feat/T05P-polish`. |
| D10 | Touch targets and TalkBack | **PASS (targets/labels)** | Audited via `uiautomator dump` at `440 dpi` (`48 dp = 132 px`): `Clear username` `132×132 px` (`48 dp`), `Show password` `132×132 px` (`48 dp`), `Sign in` `948×154 px` (`56 dp`), `Switch company context` `198×132 px` (`48 dp`), `Retry` `193×132 px` (`48 dp`), `Refresh` `854×154 px` (`56 dp`), tab buttons `270×132 px` (`48 dp`), option cards `948×215 px` (`78 dp`), `Sign out` `948×154 px` (`56 dp`). All controls carry explicit `content-desc` labels. Spoken TalkBack audio walkthrough: `NOT RUN`. |
| D11 | Smoothness (`dumpsys gfxinfo`) | **PASS (reading)** | Measured after full D4 cascade walk (`756` frames): **`Janky frames: 43 (5.69%)`** *(legacy: `556 / 73.54%`)*, `50th: 13 ms`, `90th: 25 ms`, `95th: 31 ms`, `99th: 73 ms`, `Missed Vsync: 2`, `Slow UI thread: 19`. Reading only (one device, release build). |
| D12 | Memory (`dumpsys meminfo`, 10 cycles) | **PARTIAL** | Single-cycle readings captured (NOT 10 cycles): post-launch idle `TOTAL PSS: 159,689 KB` (`RSS: 271,980 KB`, `SWAP PSS: 1,943 KB`); post-login idle `TOTAL PSS: 133,447 KB` (`RSS: 219,624 KB`, `SWAP PSS: 29,871 KB`). 10-cycle growth check: **NOT RUN**. |
| D13 | No secrets in logs (`logcat`) | **PASS** | Two scans: (1) `45,121` lines after `viewer` login and (2) `12,185` lines after full `admin` D4/D6/D7 session. Both returned **`0`** matches for `Bearer `, `Authorization:`, `eyJ` (JWT), synthetic seed password, and `SURAT-TEX`. |
| D14 | Cleanup | **PASS** | `adb reverse --remove-all` (empty), `/sdcard/ui.xml` removed, DG1 daemons (`core`, `auth`, `loopback_gateway`) stopped, `dg1-pg` & `dg1-valkey` removed (`claude-t05-pg` and `t04-*` untouched), `~/.dg1-scratch` (throwaway secrets + downloaded APKs) deleted, display verified restored (`1080x2392`, `440 dpi`, `font=1.15`). |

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

## Functional re-run on merged `main` (`6e1299a`, T06.1 + T06.2 per-tenant DBs) — 19 Dec 2026
Label: **development evidence only, release build, one device.**
- **Setup:** Local Docker PostgreSQL `17.11` (`dg1-pg`) + Valkey `9.2.2` (`dg1-valkey`) only (no Supabase). Provisioned per-tenant databases `tenant_site_a` and `tenant_site_b` with non-superuser runtime roles, set `routing_state = 'active'`, ran `manage.py migrate_tenants` (`site-a: ok`, `site-b: ok`) and `seed_t05_synthetic`. Reused installed `device-gate` APK (SHA-256 `3b0347de...`; `git diff --stat c3ad880 origin/main -- apps/mobile` empty). USB `adb reverse tcp:18000 tcp:18000`. No screenshots taken (Decision #72).

| # | Check | Result | Observed on Vivo V60E (`vivo V2513`, Android 16) |
|---|---|---|---|
| **D5** | No-access screen, then `Retry` | **PASS** | Signed in as `viewer` (`U2`). Rendered **"No company access"** with **`Retry` (`[135,1497][945,1651]`, `56 dp`)**. Tapping `Retry` re-queried the backend cleanly without logging out. |
| **D6a** | Revoke `U4`'s `SURAT-TEX` grant in `tenant_site_a` → Home `Refresh` | **PASS** | `DELETE` in `tenant_site_a` auto-bumped `orgctx_userepoch.epoch` **`3 → 4`**. Tapping Home `Refresh` hit `403 CONTEXT_REVOKED`, showed **`"Previous context cleared"`**, and removed `SURAT-TEX` (`CBE-MILLS` and `ERODE-WEAVES` only). Restored via `seed_t05_synthetic`. |
| **D6b** | Deactivate `SURAT-TEX` in `tenant_site_a` → Home `Refresh` | **PASS (with epoch note)** | `UPDATE orgctx_company SET is_active=false` in `tenant_site_a`: tapping Home `Refresh` hit `403 CONTEXT_REVOKED`, showed **`"Previous context cleared"`**, and removed `SURAT-TEX`. **Observation (no code edited):** `orgctx_userepoch.epoch` stayed **`5 → 5`** (did not bump on company deactivation in `tenant_site_a`, unlike grant delete). Restored (`is_active=true` + `seed_t05_synthetic`). |
| **Session ended** | Simulated 16-min idle timeout | **PASS (server + client)** | Backdated `auth.device_session.last_activity_at` by `-16 minutes` + flushed Valkey + tapped Home `Refresh`. `auth` logged **`POST /api/v1/auth/refresh -> 401 Unauthorized`** and marked `auth.device_session.revoke_reason = 'idle'`, `revoked_at = true`. Note: `uiautomator dump` immediately hit `ERROR: could not get idle state` on the post-logout screen (same accessibility-idle blocker as D12). |
| **D9** | 200% font at 320 dp (`wm size 880x1950` + `font_scale 2.0`) | **NOT RUN (interrupted)** | Applying `wm size 880x1950` + `font_scale 2.0` triggered Vivo's lock screen (`mDreamingLockscreen=true`). Immediately restored to `1080x2392`, `440 dpi`, `font=1.15`. |
| **D12** | 10-cycle memory check | **NOT RUN (automation blocker)** | Blocked by the same post-logout `uiautomator dump` idle-state failure (`ERROR: could not get idle state` on `MainActivity` after logout until `am force-stop`), preventing verified multi-cycle UI automation without coordinate guessing. |
| **D13** | No secrets in `logcat` | **PASS** | Inspected **`8,910` `logcat` lines** across D5/D6a/D6b/idle: **`0`** matches for `Bearer `, `Authorization:`, `eyJ` (JWT), synthetic password, and `SURAT-TEX`. |
| **D14** | Cleanup | **PASS** | `adb reverse --remove-all` (empty), `/sdcard/ui.xml` removed, `core`/`auth`/`loopback_gateway` stopped, `dg1-pg` & `dg1-valkey` removed (`claude-t05-pg` and `t04-*` untouched), `~/.dg1-scratch` deleted, display verified restored (`1080x2392`, `440 dpi`, `font=1.15`). |

---

## Follow-up phone run on merged `main` (`933a175`, T06.2 epoch + D9/D12/idle-logout)

- **Label:** **development evidence only, release build, one device.**
- **Device:** Vivo V60E (`vivo V2513`, Android 16 / API 36, `1080x2392`, `stay_on_while_plugged_in=15`, unlocked, screen lock disabled).
- **APK:** Reused installed `device-gate` APK (SHA-256 `3b0347ded7d2f2eb93f4213bb0828965ec2d67b3d14905939d0713c269b83a8d`). No screenshots (Decision #72).
- **Backend:** Local Docker `dg1-pg` (`postgres:17.11`) + `dg1-valkey` (`valkey:9.2.2`), per-tenant DBs `tenant_site_a` & `tenant_site_b`, USB `adb reverse tcp:18000 tcp:18000` (no Supabase).

| Check | Result | Measured value / evidence |
|---|---|---|
| **Epoch (`orgctx_userepoch` on `SURAT-TEX` deactivation)** | **PASS** | In `tenant_site_a`: **Before** deactivation: sentinel `00000000-0000-0000-0000-000000000000` absent (`0` rows), `U4` (`aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4`) `epoch = 3`. **After** `is_active = false`: sentinel **`epoch = 1`** (auto-bumped by trigger), `U4` **`epoch = 3`** (unchanged). **After** restoring `is_active = true`: sentinel **`epoch = 2`**, `U4` **`epoch = 3`**. |
| **D9 Step A (`font_scale=2.0` ONLY, native `1080x2392`)** | **PASS** | Unlocked on `MainActivity` (`mDreamingLockscreen=false`); `uiautomator dump --compressed` succeeded (`ok`); all visible nodes inside `org-setup-scroll` (`x=[66..1014]`) with no horizontal clipping or vertical overlap. |
| **D9 Step B (`font_scale=2.0` + `wm size 880x1950`)** | **NOT RUN (OS crash)** | Overriding `wm size` crashed Vivo `com.android.systemui` (`ArrayIndexOutOfBoundsException: length=4; index=-1 at android.view.DisplayCutout.getSideOverride(DisplayCutout.java:1393)`), restarting SystemUI onto `NotificationShade` (`mDreamingLockscreen=true`). Restored cleanly (`1080x2392`, `font_scale=1.15`). |
| **D12 (10-cycle memory with `uiautomator dump --compressed`)** | **NOT RUN (automation blocker)** | Baseline: `PSS=160,564 KB`, `RSS=288,030 KB`, `SWAP_PSS=283 KB`. Cycle 1 reached `More` → scrolled to `more-sign-out-button` (`[66,1764][1014,1918]`) → `POST /api/v1/auth/logout 204 No Content`. Immediately after logout, `uiautomator dump --compressed` returned `ERROR: could not get idle state.`. |
| **Idle logout screen capture (`-16m` + Valkey flush + Home `Refresh`)** | **PARTIAL** | `GET /api/v1/context -> 401`, `POST /api/v1/auth/refresh -> 401`, DB `revoked = t`, `revoke_reason = 'idle'`, zero further HTTP calls. Window stayed on `MainActivity` (`mDreamingLockscreen=false`), `uiautomator dump --compressed` returned `ERROR: could not get idle state.`. `dumpsys activity top` showed `Looper (main)` continuously queuing `MessageQueueThreadHandler` callbacks + `SendWindowContentChangedAccessibilityEvent`. |
| **D13 (`logcat` secrets)** | **PASS** | `32,845` lines scanned: `0` JWT / Bearer / `refresh_token` leaks. |
| **D14 (Cleanup)** | **PASS** | `adb reverse --remove-all` (empty), `/sdcard/ui.xml` removed, `core`/`auth`/`loopback_gateway` stopped, `dg1-pg` & `dg1-valkey` removed (`claude-t13c-mssql`, `claude-t05-pg`, `t04-*` untouched), `~/.dg1-scratch` deleted, display verified restored (`1080x2392`, `font_scale=1.15`). |
