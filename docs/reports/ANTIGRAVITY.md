# Antigravity report (lane A)

Owner: Antigravity only. Format and rules: [README.md](README.md). Newest section on top.

## DG1 follow-up on merged `main` (`933a175`, T06.2 epoch + D9/D12/idle-logout) — READY FOR REVIEW
- **Branch / PR:** `feat/DG1-retest-main` (updated draft PR #54; synced with `origin/main` `933a175`; full table also appended to [DEVICE-GATE-ANDROID.md](DEVICE-GATE-ANDROID.md))
- **Model and tool:** Gemini Neon (Medium)
- **Label:** **development evidence only, release build, one device.**
- **Setup:** Local Docker PostgreSQL `17.11` (`dg1-pg`) + Valkey `9.2.2` (`dg1-valkey`) only (no Supabase). Per-tenant DBs `tenant_site_a` & `tenant_site_b` provisioned (`routing_state='active'`, `migrate_tenants`, `seed_t05_synthetic`). Vivo V60E (`V2513`, Android 16, `1080x2392`, `stay_on_while_plugged_in=15`, unlocked, `mDreamingLockscreen=false`, screen lock disabled). Reused installed `device-gate` APK (`3b0347de...`). USB `adb reverse tcp:18000 tcp:18000`. No screenshots (Decision #72).
- **Results:**
  - **(1) `orgctx_userepoch` before/after deactivating `SURAT-TEX` (`tenant_site_a`):** **PASS (explained)**
    - **Before** `UPDATE orgctx_company SET is_active = false WHERE code = 'SURAT-TEX';`:
      - Tenant-wide sentinel (`00000000-0000-0000-0000-000000000000`): **absent** (`0` rows)
      - User `U4` (`aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4`): **`epoch = 3`**
    - **After** deactivating `SURAT-TEX` (`is_active = f`):
      - Tenant-wide sentinel (`00000000-0000-0000-0000-000000000000`): **`epoch = 1`** (auto-created/bumped by trigger)
      - User `U4` (`aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4`): **`epoch = 3`** (unchanged)
    - **After** restoring `SURAT-TEX` (`is_active = t`):
      - Tenant-wide sentinel (`00000000-0000-0000-0000-000000000000`): **`epoch = 2`** (bumped again by trigger)
      - User `U4` (`aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4`): **`epoch = 3`** (unchanged)
  - **(2) D9 (font scale first, then display size, with `uiautomator dump --compressed`):** **PARTIAL (Step A PASS / Step B blocked by Vivo Android 16 SystemUI crash)**
    - **Step A (`font_scale=2.0` ONLY at native `1080x2392`):** **PASS** — stayed unlocked on `MainActivity` (`mDreamingLockscreen=false`), `uiautomator dump --compressed` succeeded (`ok`), all elements stayed within `x=[66..1014]` inside `org-setup-scroll` (`ScrollView`) with no horizontal overflow or vertical overlap (`iSolutions.aiii`, `Organization setup`, subtitle, `org-setup-empty-state`).
    - **Step B (`font_scale=2.0` + `wm size 880x1950` for 320 dp width):** **NOT RUN (OS crash)** — overriding `wm size` crashed Vivo's `com.android.systemui` (`FATAL EXCEPTION: wmshell.main`, `ArrayIndexOutOfBoundsException: length=4; index=-1 at android.view.DisplayCutout.getSideOverride(DisplayCutout.java:1393)`), which restarted SystemUI onto `NotificationShade` (`mDreamingLockscreen=true`). Display restored cleanly (`1080x2392`, `font_scale=1.15`).
  - **(2) D12 (10-cycle memory with `uiautomator dump --compressed`):** **NOT RUN (automation blocker confirmed)**
    - Baseline on fresh launch: `TOTAL PSS=160,564 KB`, `TOTAL RSS=288,030 KB`, `SWAP PSS=283 KB`.
    - Cycle 1 completed sign-in (`clerk`) → `2025-26` → `Home` → `More` (scrolled to locate `more-sign-out-button` at `[66,1764][1014,1918]`) → tapped `Sign out` (`auth` logged `POST /api/v1/auth/logout HTTP/1.1 204 No Content`).
    - Immediately after `Sign out`, `uiautomator dump --compressed` returned **`ERROR: could not get idle state.`**. No partial/fake cycle numbers recorded.
  - **(3) Idle logout screen capture (simulated `-16m` `last_activity_at` + Valkey `FLUSHALL` + Home `Refresh`):** **PARTIAL (server + client `401` verified; UI tree not idle)**
    - `admin` signed in → selected `SURAT-TEX` → `Home` → backdated `auth.device_session.last_activity_at` by `-16m` + flushed Valkey → tapped Home `Refresh` (`[451,1942][629,2018]`).
    - Backend/DB confirmed: `GET /api/v1/context -> 401`, `POST /api/v1/auth/refresh -> 401 Unauthorized`, `auth.device_session`: `revoked = t`, `revoke_reason = 'idle'`, zero further HTTP calls.
    - On phone: `mCurrentFocus=com.isolutionsaiii.erp/.MainActivity`, `mDreamingLockscreen=false`, **but** `uiautomator dump --compressed` returned **`ERROR: could not get idle state.`**.
    - **`dumpsys activity top` evidence (why `uiautomator` never idles after logout / idle-logout):** `MainActivity`'s React Native root (`0,0-1080,2392`) showed no mounted static child views in `View Hierarchy` while `Looper (main)` continuously queued `com.facebook.react.bridge.queue.MessageQueueThreadHandler` callbacks + `SendWindowContentChangedAccessibilityEvent`. Reported only (no app code edited).
  - **D13 (`logcat` secrets):** **PASS** — `32,845` lines scanned: `0` JWT / Bearer / `refresh_token` leaks.
  - **D14 (Cleanup):** **PASS** — `adb reverse --remove-all` (empty), `/sdcard/ui.xml` removed, `core`/`auth`/`loopback_gateway` stopped, `dg1-pg` & `dg1-valkey` removed (`claude-t13c-mssql`, `claude-t05-pg`, `t04-*` untouched), `~/.dg1-scratch` deleted, display verified restored (`1080x2392`, `font_scale=1.15`).
- **Guardrails:** zero app code edits, zero `services/` edits, zero test edits, zero Supabase use, zero screenshots.

## DG1 functional re-run on merged `main` (`6e1299a`, T06.1 + T06.2) — READY FOR REVIEW
- **Branch / PR:** `feat/DG1-retest-main` (updated draft PR #54; merged `origin/main` `6e1299a` with `#51` T06.1 & `#53` T06.2; full table also appended to [DEVICE-GATE-ANDROID.md](DEVICE-GATE-ANDROID.md))
- **Model and tool:** Gemini Neon (Medium)
- **Label:** **development evidence only, release build, one device.**
- **Setup:** Local Docker PostgreSQL `17.11` (`dg1-pg`) + Valkey `9.2.2` (`dg1-valkey`) only (no Supabase). Provisioned per-tenant DBs `tenant_site_a` & `tenant_site_b`, set `routing_state = 'active'`, ran `migrate_tenants` (`site-a: ok`, `site-b: ok`) + `seed_t05_synthetic`. Reused installed `device-gate` APK (`3b0347de...`, `apps/mobile` unchanged since `c3ad880`). USB `adb reverse tcp:18000 tcp:18000`. No screenshots (Decision #72).
- **Results:**
  - **D5 (No-access + Retry):** **PASS** — `Retry` (`[135,1497][945,1651]`, `56 dp`) re-queried backend cleanly without logout.
  - **D6a (Grant revoke in `tenant_site_a` → Home Refresh):** **PASS** — `orgctx_userepoch.epoch` auto-rose **`3 → 4`**; Home Refresh hit `403 CONTEXT_REVOKED`, showed **`"Previous context cleared"`**, and removed `SURAT-TEX`. Restored.
  - **D6b (Deactivate `SURAT-TEX` in `tenant_site_a` → Home Refresh):** **PASS (with epoch note)** — Home Refresh hit `403 CONTEXT_REVOKED`, showed **`"Previous context cleared"`**, and removed `SURAT-TEX`. **Observation for Claude (no code edited):** `orgctx_userepoch.epoch` stayed **`5 → 5`** on company deactivation. Restored.
  - **Session ended (simulated -16m idle):** **PASS (server + client)** — `POST /api/v1/auth/refresh -> 401 Unauthorized`, `auth.device_session.revoke_reason = 'idle'`, `revoked_at = true`; post-logout `uiautomator dump` hit `ERROR: could not get idle state`.
  - **D9 (200% font at 320 dp):** **NOT RUN (interrupted)** — `wm size 880x1950` + `font_scale 2.0` triggered Vivo lock screen (`mDreamingLockscreen=true`); display restored (`1080x2392`, `440 dpi`, `font=1.15`).
  - **D12 (10-cycle memory):** **NOT RUN (automation blocker)** — post-logout `uiautomator dump` idle-state failure on `MainActivity` until `am force-stop`.
  - **D13 (`logcat` secrets):** **PASS** — `8,910` lines scanned: `0` Bearer/Authorization/JWT/password/`SURAT-TEX` matches.
  - **D14 (Cleanup):** **PASS** — `adb reverse --remove-all`, `dg1-pg`/`dg1-valkey` removed (`claude-t05-pg` and `t04-*` untouched), daemons stopped, `~/.dg1-scratch` deleted, display restored.
- **Guardrails:** zero app code edits, zero `services/` edits, zero test edits, zero Supabase use, zero screenshots. Stopped here for Claude's review.

## DG1-R2 M2 phone rows against T06.1 (`86bf9d0`) — READY FOR REVIEW
- **Branch / PR:** `feat/DG1-retest-main` (updated existing draft PR #54; merged `origin/main` `86bf9d0` containing T06.1 `7363c1a`)
- **Model and tool:** Gemini Helium (Medium)
- **Label:** **development evidence only, release build, one device.**
- **APK reuse proof:** `git diff --stat c3ad880 origin/main -- apps/mobile` returned **empty** — reused existing installed `device-gate` APK (SHA-256 `3b0347ded7d2f2eb93f4213bb0828965ec2d67b3d14905939d0713c269b83a8d`). No screenshots taken (Decision #72).
- **Backend:** isolated `dg1-pg` (`postgres:17.11`, 256 MB cap) + `dg1-valkey` (`valkey:9.2.2`, 64 MB cap) + `core` (`18002`) + `auth` (`18001`) + `loopback_gateway.mjs` (`18000`). Migrations applied cleanly including T06.1 `orgctx.0003_permission_epoch_triggers` and `orgctx.0004_permission_epoch_truncate`.

| # | Check | Result | Measured value / evidence |
|---|---|---|---|
| **D12** | 10 full cycles via `uiautomator dump` + 60 s idle | **NOT RUN (automation blocker)** | Baseline on cold-launched Login screen: `PSS=143,014 KB`, `RSS=249,358 KB`, `SWAP_PSS=1,709 KB`. Cycle 1 completed login → `2025-26` → `More` → `Sign out` (`auth` logged `POST /api/v1/auth/logout 204 No Content`), then `uiautomator dump` (both normal and `--compressed`) returned **`ERROR: could not get idle state.`** even **2+ minutes after logout** with `MainActivity` focused & unlocked. Cold-restarting (`am force-stop`) immediately restored `uiautomator dump` (`TotalTime: 507 ms`). **Flag for Claude:** likely a looping Reanimated/spinner animation left mounted after logout, which prevents Android accessibility idle and could also explain earlier memory growth. No partial/fake cycle numbers recorded. |
| **D6a** | Delete `U4`'s `SURAT-TEX` grant in SQL → `permission_epoch` auto-rises → Home Refresh | **PASS** | HTTP check: `permission_epoch` **`4 → 5`** (`auto-rose=True`), `GET /api/v1/context -> 403 CONTEXT_REVOKED`. Live phone Home Refresh check: `permission_epoch` **`8 → 9`**, **`"Previous context cleared"`** notice shown (`notice=True`), **`SURAT-TEX` removed** (`surat_gone=True`). Restored via `seed_t05_synthetic`. |
| **D6b** | Deactivate selected company (`SURAT-TEX` `is_active=false`) → `permission_epoch` auto-rises → Home Refresh | **PASS** | HTTP check: `permission_epoch` **`6 → 7`** (`auto-rose=True`), `GET /api/v1/context -> 403 CONTEXT_REVOKED`. Live phone Home Refresh check: `permission_epoch` **`10 → 11`**, **`"Previous context cleared"`** notice shown (`notice=True`), **`SURAT-TEX` removed** (`surat_gone=True`). Restored (`is_active=true` + `seed_t05_synthetic`). |
| **Idle (foreground)** | Leave app untouched in foreground for 16 min | **NOT RUN** | Started on Home at `11:12:34Z`. During the 16-minute wait, Vivo put the screen to sleep (`mWakefulness=Asleep`, `mDreamingLockscreen=true`) before the foreground check could run. |
| **Idle (background)** | Leave app untouched in background for 16+ min, return | **PASS** | App sat untouched ~29 min (`11:12:34Z → 11:41:35Z`, zero backend requests; phone slept and opened another app). Returning to `MainActivity` automatically fired **`POST /api/v1/auth/refresh -> 401 Unauthorized`** and landed directly on **`Welcome back` (Sign in)** with zero tap required. |
| **D14** | Cleanup | **PASS** | `dg1-pg` & `dg1-valkey` removed (`claude-t05-pg` and `t04-*` untouched), `core`/`auth`/`loopback_gateway` stopped, `~/.dg1-scratch` deleted. Phone disconnected via USB right before `adb reverse --remove-all` (USB reverse mappings clear automatically on disconnect). |

- **Guardrails:** zero app code changes, zero `services/` edits, zero screenshots (Decision #72), zero edits to `DECISIONS`, `HANDOFF`, `.github/`, or `AGENTS`.
- **R2 / spend / real data:** none needed

## DG1 functional re-test on merged `main` (`c3ad880`) — READY FOR REVIEW
- **Branch / PR:** `feat/DG1-retest-main` (draft PR to be opened immediately on push; base `origin/main` `c3ad880`, includes merged PR #48 `5e6e565`, PR #49 `6653df4`, and Decision #72 `ad8c6c9`)
- **Model and tool:** Gemini Helium (Medium)
- **Label:** **development evidence only, release build, one device.**
- **EAS `device-gate` APK build (free plan):** https://expo.dev/accounts/isolution-textile-erp/projects/isolutions-textile-erp/builds/651e10e0-6d6f-407b-b6b8-e870617e452c
  - APK SHA-256: `3b0347ded7d2f2eb93f4213bb0828965ec2d67b3d14905939d0713c269b83a8d` (`95.5 MB`)
- **Device:** `vivo V2513` (`V2513i`, Android 16 / API 36, `1080x2392` @ `440 dpi`, USB `adb reverse tcp:18000 tcp:18000`)
- **Backend:** isolated loopback-only `dg1-pg` (`postgres:17.11`, 256 MB cap) + `dg1-valkey` (`valkey:9.2.2`, 64 MB cap) + `core` (`18002`) + `auth` (`18001`) + `scripts/device-gate/loopback_gateway.mjs` (`18000`) with `seed_t04_synthetic` + `seed_t05_synthetic`.

| # | Check | Result | Measured value / evidence |
|---|---|---|---|
| D5 | No-access `Retry` button | **PASS** | Signed in as `viewer` (`U2`, zero grants) on `main` release APK. Rendered **"No company access"** with **`Retry` button** (`bounds=[135,1497][945,1651]`, **`810×154 px` = `56 dp` tall**). Tapping `Retry` re-queried the backend cleanly without logging out. |
| D6 | Live revoke → **Home Refresh** must notice | **PASS** | Signed in as `admin` (`U4`), walked **SURAT-TEX → SUR → S1 → 2025-26 → Home**, deleted `U4`'s `SURAT-TEX` grant live in `dg1-pg`, tapped **Home Refresh**. App immediately caught `403 CONTEXT_REVOKED`, cleared selection, navigated to **Select company**, showed **`"Previous context cleared"`**, and removed `SURAT-TEX` (only `CBE-MILLS` and `ERODE-WEAVES` remained). Grant restored cleanly via `seed_t05_synthetic`. |
| D9 | `font_scale 2.0` at native width (`1080x2392`, no `wm size` change) | **PASS** | Zero lock-screen interrupt at native width. Rendered Login screen cleanly (`iSolutions.aiii`, `Welcome back`, `Username`, `Password`, `Show password`, `Sign in`, help line). Note: Android Activity recreation on `font_scale` change returned to Login screen; original `font_scale` restored to **`1.15`**. |
| D12 | 10 sign-in, context, sign-out cycles (`dumpsys meminfo`) | **PARTIAL** | Start reading (after D5/D6/D9): `PSS=238,743 KB`, `RSS=337,300 KB`, `SWAP_PSS=14,599 KB`. Automation completed **2 cycles** before `auth` logs showed fallback coordinate taps missed `Sign out` (task stopped cleanly so no invalid cycle numbers are reported): cycle 1 `PSS=333,893 KB`, `RSS=422,856 KB`; cycle 2 `PSS=364,390 KB`, `RSS=453,768 KB`. **Flag for Claude:** PSS rose `+125,647 KB` across those early readings (`238.7 MB -> 364.4 MB`); a clean manual or Espresso 10-cycle run is recommended later. Full 10-cycle check: **NOT RUN**. |
| D14 | Cleanup | **PASS** | `adb reverse --remove-all` (empty), `/sdcard/ui.xml` removed, `core`/`auth`/`loopback_gateway` stopped, `dg1-pg` & `dg1-valkey` removed (`claude-t05-pg` and `t04-*` untouched), `~/.dg1-scratch` deleted, display verified restored (`1080x2392`, `440 dpi`, `font=1.15`). |

- **Minor stale-copy note spotted on `More` tab (for later UI/UX workstream per Decision #72):** `"Candidate palette pending O06"` is still displayed even though Decision #60 approved O06. Not changed here (polish paused by #72).
- **Guardrails:** zero app code changes, zero changes under `src/auth/` or `services/`, zero edits to `DECISIONS`, `HANDOFF`, `.github/`, or `AGENTS`. Stopped here to wait for Claude's T07 tests on `main`.
- **R2 / spend / real data:** none needed

## T05P D5 Retry fix, D6 context re-check, and visual polish — READY FOR REVIEW
- **Branch / PR:** `feat/T05P-polish`, PR #49 (draft, `review-requested`): https://github.com/Sathvik1533/isolutions-textile-erp/pull/49 (base `origin/main` `3eab407`)
- **Model and tool:** Gemini Helium (Medium)
- **Commits:**
  - `52ea714`: D5 Retry fix (TDD RED→GREEN) + O06 visual polish across `no-access.tsx`, `context.tsx`, `org-setup.tsx`, `ContextHeaderBar.tsx`, `(tabs)/index.tsx`, `jest.setup.ts`
  - `f2e33e9`: **D6 fix** (TDD RED→GREEN) — `HomeTabScreen` Refresh calls `orgContext.loadInitialContext()` before `/api/v1/me`; `OrgContextProvider` listens to `AppState` `background`/`inactive` → `active` and re-checks `GET /api/v1/context` when selection is active; `contextManager` preserves cached display labels when returned UUIDs match existing selection
- **Guardrails checked:** 0 new dependencies (`package.json` / `bun.lock` untouched), 0 changes under `src/auth/` or `services/`, 0 edits to `DECISIONS.md`, `HANDOFF.md`, `.github/`, or `AGENTS.md`. Logo slot stays empty (`#59`).
- **TDD proof:**
  - **D5 RED:** `bun run test -- --ci --maxWorkers=1 __tests__/contextScreens.test.tsx -t "D5:"` failed (`Unable to find an element with testID: no-access-retry-button`).
  - **D6 RED:** `bun run test -- --ci --maxWorkers=1 __tests__/contextScreens.test.tsx -t "D6:"` — all 4 tests failed (`revoked on Home Refresh`, `revoked on foreground`, `503 on Home Refresh`, `401 on Home Refresh`).
  - **GREEN:** `bun run lint && bun run typecheck && bun run test -- --ci --maxWorkers=2 && bun audit --audit-level=high` → **10/10 suites, 191/191 tests passed** in `1.86 s`, lint/prettier/tsc/audit clean.
  - **Gitleaks:** `docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest detect --source /repo --log-opts="origin/main..HEAD" --no-banner` → `2 commits scanned, no leaks found`.
  - **CI amd64 (`f2e33e9`):** **7/7 checks passed** (PR #49).
- **NOT RUN (Part 2 blocked — honest status):**
  - EAS `device-gate` APK build from `feat/T05P-polish`: **NOT RUN** — `eas.json`, `app.config.js`, `withDeviceGateNetworkSecurity.js`, and the `EXPO_PUBLIC_DEVICE_GATE === '1'` loopback guard in `src/auth/apiClient.ts` still live on **unmerged draft PR #48** (and this task forbids editing `src/auth/` on `feat/T05P-polish`).
  - Vivo V60E live checks (`D5` Retry, `D6` Home Refresh revoke, `D9` native-width `font_scale 2.0`, `D12` 10-cycle memory, polished screenshots): **NOT RUN** — `adb devices -l` is currently empty (Vivo V60E unplugged).
- **Re-run these (Claude will):**
  - `cd apps/mobile && bun run lint && bun run typecheck && bun run test -- --ci --maxWorkers=2 && bun audit --audit-level=high`
  - `docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:latest detect --source /repo --log-opts="origin/main..HEAD" --no-banner`
- **Next step:** Once PR #48 merges (or Sathvik authorizes a throwaway build config) and the Vivo V60E is reconnected via USB with Stay awake enabled, rebuild `device-gate` APK from `feat/T05P-polish` and run `D5`, `D6`, `D9` (native width), `D12` (10 cycles), screenshots, and `D14` teardown. Do NOT start T07 until Claude's T07 tests are on `main`.
- **R2 / spend / real data:** none needed
## DG1 Android release-build device gate — READY FOR REVIEW (partial device run)
- **Branch / PR:** `feat/DG1-android-gate` (draft PR to be opened immediately on push; base `origin/main` `ea2dcf1`; full evidence report: [DEVICE-GATE-ANDROID.md](DEVICE-GATE-ANDROID.md))
- **Model and tool:** Gemini Helium (Medium)
- **Estimate vs actual:** estimated `~2.5–4.5h` (EAS queue + CI wait `~1–1.5h`); actual `~1h 15m` so far (EAS both APKs built in `~22m` total; remaining interactive rows D2/D4/D6–D12 paused because the Vivo V60E auto-locked)
- **Files changed:** `.gitignore` (`android/`), `apps/mobile/eas.json`, `apps/mobile/app.config.js`, `apps/mobile/app.json` (EAS link only), `apps/mobile/plugins/withDeviceGateNetworkSecurity.js`, `apps/mobile/src/auth/apiClient.ts` (authorized `EXPO_PUBLIC_DEVICE_GATE === '1'` loopback-only guard), `apps/mobile/__tests__/device-gate-network.test.ts`, `scripts/device-gate/verify_network_rule.mjs`, `scripts/device-gate/loopback_gateway.mjs`, `docs/reports/DEVICE-GATE-ANDROID.md`, `docs/reports/ANTIGRAVITY.md`
- **Re-run these (Claude will):**
  - `node scripts/device-gate/verify_network_rule.mjs`
  - `cd apps/mobile && bun run lint && bun run typecheck && bun run test -- --ci --maxWorkers=2`
  - `docker run --rm -v "$PWD":/repo zricethezav/gitleaks:latest detect --source /repo --log-opts="origin/main..HEAD" --no-banner`
- **Status summary (full table in [DEVICE-GATE-ANDROID.md](DEVICE-GATE-ANDROID.md)):**
  - **PASS:** `D1` (both EAS free-plan release APKs built cleanly; `device-gate.apk` installed on `vivo V2513`, Android 16, v0.1.0, no `DEBUGGABLE`), `D3` (awake `COLD`: `348, 364, 340, 333 ms`, median `344 ms`, worst `364 ms`), `D4` (full `admin`/`U4` walk: **Company → Branch → Outlet → Financial year → Home**, plus `Coimbatore Mills` auto-selection), `D7` (server-down banner + support code + `Retry` recovery), `D8` (back button exits cleanly, no loop; 2-min bg `NOT RUN`), `D10` (every interactive control ≥ 48 dp with explicit `content-desc`; TalkBack audio `NOT RUN`), `D11` (`756` frames, **`5.69%` janky**, p50 `13 ms`, p95 `31 ms`, p99 `73 ms`), `D13` (`0` Bearer/Auth/JWT/password/company leaks across `45,121` + `12,185` `logcat` lines), `D14` (full teardown of DG1 containers/daemons/reverse/scratch; display restored `1080x2392`, `440 dpi`, `font=1.15`).
  - **PASS (binary proof) / PARTIAL (live tap):** `D2` (`release-control.apk` `res/8G.xml` is `264` bytes with NO `domain-config`/`127.0.0.1`/`localhost`, vs `device-gate.apk` `res/8G.xml` `652` bytes with `127.0.0.1`/`localhost` only; live blocked-request logcat on `release-control.apk` `NOT RUN`), `D12` (single-session PSS `159,689 -> 133,447 KB`; 10 cycles `NOT RUN`).
  - **FAIL / gap found:** `D5` (no **Retry** button on `no-access.tsx`), `D6` (Home **Refresh** only calls `/api/v1/me` and does NOT re-check `/api/v1/context`; tapping **Switch** DOES detect the revoke immediately and removes `SURAT-TEX`).
  - **NOT RUN:** `D9` (200% font @ 320 dp triggered Vivo keyguard lock; restored cleanly), `D2` live logcat on `release-control.apk`, `D12` 10-cycle growth, `D7` Airplane mode, `D8` 2-min background, `D10` TalkBack audio.
- **Diagnosis of Sathvik's `"No company access"` report:** Verified in `auth.device_session`: both phone sign-ins used **`U2` (`Synthetic Viewer`)**, which intentionally has **zero grants**. `U4` (`admin`) has 3 active company grants and returns `level: "company"` with 3 companies over `http://127.0.0.1:18000`.
- **Sathvik's UI/UX feedback (19 Dec):** Screens are clean dark-mode O06 functional shells, but Sathvik considers the UI too bare/shell-like (logo deferred per #59) and asked to escalate to Claude.
- **Questions for Claude:**
  1. **Approve exact network-rule diff** (`app.config.js`, `withDeviceGateNetworkSecurity.js`, `apiClient.ts` `EXPO_PUBLIC_DEVICE_GATE === '1'` loopback-only exception authorized by Sathvik).
  2. **Should `apps/mobile/app/no-access.tsx` add a Retry button** (D5 gap found on device)?
  3. **Follow-up visual polish / UX task** for Organization setup, Sign in, and No company access screens after DG1.
- **R2 / spend / real data:** none needed (EAS free plan only; synthetic seed only; no seed passwords pasted in reports).

## T05.4 mobile organization setup and context selection — READY FOR REVIEW
- **Branch / PR:** `feat/T05-mobile` (draft PR to be opened immediately on push; code head SHA `0795664fc8f3d8d1a6ae9682ca3b3a6983ddf401`, base `origin/main` `6e0390c`; this report commit sits immediately on top on the same branch)
- **Model and tool:** Gemini (Teamwork multi-agent orchestration; applying `agency-mobile-app-builder` and `agency-code-reviewer` skills)
- **Estimate vs actual:** estimated `~50–65m` (CI wait `~3–6m`); actual `~43m` local build + gates (draft PR CI pending on push)
- **Files changed (24 code/test files from `git diff --stat origin/main..0795664`, plus `docs/reports/ANTIGRAVITY.md`):**
  - Tests-first & regression suites: `apps/mobile/__tests__/orgSetup.test.ts`, `apps/mobile/__tests__/contextFlow.test.ts`, `apps/mobile/__tests__/contextScreens.test.tsx` (0 edits to existing user tests)
  - Isolated org setup (`apps/mobile/src/auth/orgSetup/`): `types.ts`, `orgSetupStorage.ts`, `mockOrgResolver.ts`, `orgSetupService.ts`, `OrgSetupContext.tsx`, `index.ts`
  - In-memory context (`apps/mobile/src/context/`): `types.ts`, `contextApi.ts`, `contextManager.ts`, `OrgContextProvider.tsx`, `index.ts`
  - UI components & screens (`apps/mobile/`): `src/components/SkeletonGate.tsx`, `src/components/ContextHeaderBar.tsx`, `app/org-setup.tsx`, `app/context.tsx`, `app/no-access.tsx`, `app/_layout.tsx`, `app/index.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/more.tsx`
- **Re-run these (Claude will):**
  - `cd packages/design-tokens && bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`
  - `cd apps/mobile && bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`
  - `python3 -m unittest discover -s scripts -v && python3 scripts/check_repo.py .`
  - `docker run --rm -v "$PWD":/repo -w /repo zricethezav/gitleaks:latest detect --source=/repo --log-opts="origin/main..HEAD" --redact -v`

| Acceptance row (copied from the brief) | Result | Evidence |
|---|---|---|
| `packages/design-tokens` lint/typecheck/tests/audit | PASS | **Development evidence only (`0795664`):** `2/2` suites, `21 passed, 1 todo`; `lint`, `typecheck`, `bun audit --audit-level=high` (0 high) |
| `apps/mobile` lint/typecheck/tests/audit | PASS | **Development evidence only (`0795664`):** `10/10` suites, `186/186` tests passed; repeat T05.4 run `3/3` suites `68/68` passed; `lint`, `typecheck`, `bun audit --audit-level=high` (0 high) |
| Root Python checks & Gitleaks | PASS | **Development evidence only (`0795664`):** `python3 -m unittest discover -s scripts -v` (`22/22` OK), `python3 scripts/check_repo.py .` (`5/5` PASS), Docker `gitleaks` (`3` commits scanned, `0` leaks) |
| Guardrails (zero edits to existing tests, PR #28, Google sign-in, `DECISIONS.md`, CI, `services/*`, or `package.json`/`bun.lock`) | PASS | Verified on `origin/main..0795664`: 0 changes outside `apps/mobile/{__tests__,src/auth/orgSetup,src/context,src/components,app}` and `docs/reports/ANTIGRAVITY.md` |
| Release-build Android / iOS device performance & visual verification | NOT RUN | No release build, Android SDK, or Xcode run in this environment |

- **Real-world tests & failing controls:**
  - `orgSetup.test.ts`: regional digits, pasted whitespace/newlines, >64-char workspace codes, generic non-enumerating `"We couldn't find that workspace code..."` errors, `SecureStore` isolation (`isolutions.org.setup.v1`), and login payload boundary control verifying `sessionManager.login` stays tenant-free.
  - `contextFlow.test.ts`: strict non-normalized UUID negative test + control (rejects client-side uppercasing/trimming), `403 CONTEXT_REVOKED` clearing selection and restarting `options({})`, `404 NOT_FOUND` parent-prefix restart + max-1 loop guard, `503`/`400`/`500`/network error matrix, `state: "no_access"`, stale `generation`/`activeSid` isolation, and double-tap in-flight dedup.
  - `contextScreens.test.tsx`: 200 ms `SkeletonGate` timer delay tests, `org-setup` authenticated org-change logout + context reset vs same-code keep, `FlatList` level walk + `auto_selected`/`skipped` summary, `no-access` loading/empty/error + logout, `TabsLayout`/`HomeTabScreen` silent reset on `403 CONTEXT_REVOKED`, and static scanner enforcing `platform.ts`, Reanimated `opacity`-only + `reduceMotion`, and zero new dependencies.
- **NOT verified (and why):**
  - Release-build Android & iOS runtime performance / dropped frames / visual screenshots (`NOT RUN` — no release build, Android SDK, or Xcode on this host).
  - Live end-to-end backend HTTP calls against Django Core (`NOT RUN` — verified via contract-exact `fetch` mocks matching `docs/API-SCHEMA-CONTRACT.md` and `services/core/core/orgctx/`).
- **Questions for Claude (blocking / design review):**
  1. **Missing workspace-code lookup endpoint (R4 / DECISIONS #65):** Neither `services/core` nor `services/auth` currently exposes a public endpoint to resolve a workspace code to an organization (`Tenant` / `site`). `src/auth/orgSetup/` implements `MockOrganizationResolver` (`site-a`, `site-b`) behind the `OrganizationResolver` interface (`isolutions.org.setup.v1` in `SecureStore`), leaving `sessionManager.login` unchanged. Please confirm the target backend endpoint contract (request/response schema, generic error codes, and whether tenant routing header/endpoint changes on `POST /api/v1/auth/login` once Mama confirms DECISIONS #65).
  2. **Cold-start / auto-selected display labels (informational):** `GET /api/v1/context` returns UUID strings only (`company`, `branch`, `outlet`, `financial_year`) without `{ code, name }` / `{ label }`, and `GET /api/v1/context/options` does not return labels for levels in `auto_selected`. The mobile header displays a clean non-UUID fallback (`"Context active"` / `"Auto-selected"`) when labels aren't in memory from an interactive walk; should a follow-up slice enrich `GET /api/v1/context` with display labels?
- **R2 / spend / real data:** none needed

## T03P login visual polish — READY FOR REVIEW
- **Branch / PR:** `feat/T03P-login-polish`, PR #28 (DRAFT): https://github.com/Sathvik1533/isolutions-textile-erp/pull/28, code head SHA `9e13c37c4d1fc6fa80c8192af43a99a2bddbe8b0` (merged `origin/main` `94bd532` at `20771aa`; this report commit sits immediately on top on the same branch)
- **Model and tool:** Gemini (Teamwork multi-agent orchestration)
- **Estimate vs actual:** estimated `~55–70m` (CI wait `~8–11m`); actual `~42m` (CI wait `~1m` for `9e13c37`, plus baseline check on `20771aa`)
- **Files changed (18 files from `git diff --stat origin/main..9e13c37`, plus `docs/reports/ANTIGRAVITY.md`):**
  - `apps/mobile/__tests__/login-hygiene.test.ts`, `apps/mobile/__tests__/login-polish.test.tsx`, `apps/mobile/__tests__/login.test.tsx`, `apps/mobile/__tests__/platform.test.ts`
  - `apps/mobile/app.json`, `apps/mobile/app/(tabs)/index.tsx`, `apps/mobile/app/index.tsx`, `apps/mobile/bun.lock`, `apps/mobile/jest.setup.ts`, `apps/mobile/package.json`
  - `apps/mobile/src/components/Button.tsx`, `apps/mobile/src/components/TextField.tsx`, `apps/mobile/src/theme/ThemeContext.tsx`, `apps/mobile/src/theme/haptics.ts`, `apps/mobile/src/theme/platform.ts`
  - `packages/design-tokens/package.json`, `packages/design-tokens/src/tokens-login-spec.test.ts`, `packages/design-tokens/src/tokens.ts`
  - `docs/reports/ANTIGRAVITY.md` (this report commit)
- **Re-run these (Claude will):**
  - `cd packages/design-tokens && bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`
  - `cd apps/mobile && bun install --frozen-lockfile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`
  - `python3 -m unittest discover -s scripts -v && python3 scripts/check_repo.py .`
  - `docker run --rm -v "$PWD":/repo -w /repo zricethezav/gitleaks:latest detect --source=/repo --log-opts="origin/main..HEAD" --redact -v`
  - `docker run --rm -v "$PWD":/repo -w /repo rhysd/actionlint:latest`

| Acceptance row (copied from the brief) | Result | Evidence |
|---|---|---|
| Lint, types, tests (`packages/design-tokens`) | PASS | **CI amd64 (`9e13c37`):** [run 50346528282](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50346528282/job/155312568821); **development evidence only:** `2/2` suites, `21` passed, `1` visible `todo` on unfocused field-border contrast, `0` failed; `lint`, `typecheck`, `bun audit --audit-level=high` clean |
| Lint, types, tests (`apps/mobile`) | PASS | **CI amd64 (`9e13c37`):** [run 50346528282](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50346528282/job/155312568836); **development evidence only:** `7/7` suites, `118/118` tests passed, `0` `act()` warnings; `lint`, `typecheck`, `bun audit --audit-level=high` clean |
| CI hygiene, workflow lint & security scans | PASS | **CI amd64 (`9e13c37`):** `Repo hygiene` ([run 50346528278](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50346528278/job/155312461872)), `actionlint` ([run 50346528278](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50346528278/job/155312462537)), `Gitleaks` ([run 50346528203](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50346528203/job/155312461869)), `Dependency review` ([run 50346528203](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50346528203/job/155312462701)); **development evidence only:** Docker `gitleaks` (`0` leaks), Docker `actionlint` (exit `0`), `bun audit --audit-level=high` (`0` high), `unittest` (`22/22` OK), `check_repo.py` (`5/5` PASS) |
| Release-build Android performance (Vivo V60E: <= 2 dropped frames, <= 100 ms tap feedback) | NOT RUN | No Android SDK or release device build on this Mac |
| iOS Simulator / physical iOS device verification | NOT RUN | No Xcode installed on this Mac |
| Mama's final logo asset (DECISIONS #59) & open field-border contrast choice | NOT RUN | Plain `56 dp` placeholder kept; `it.todo` preserved in `tokens-login-spec.test.ts` |

- **Approved legacy test updates (`apps/mobile/__tests__/login.test.tsx`):** 5 updates matching approved T03P copy/spec: (1) wordmark `'I solutions.Aiii'` -> `'iSolutions.aiii'`; (2) `'password-reset-guidance'` -> `'help-line'`; (3) 401 test re-enters password and presses `'sign-in-button'` (per 401 password-clear + `canRetry: false`); (4) 429 countdown copy `'Too many attempts. Try again in 3 seconds.'` / `'2 seconds.'`; (5) 503 copy `"Can't reach the service. Check your connection and try again."` + `'Retry'` button label. Claude's acceptance tests (`tokens-login-spec.test.ts`, `login-polish.test.tsx`, `login-hygiene.test.ts`, `platform.test.ts`) and `scenarios.test.tsx` were untouched (unedited, unskipped, undeleted).
- **Real-world tests & failing controls:** `tokens-login-spec.test.ts` (O06 palette + WCAG contrast checks + negative control failing `#777777`/`#888888` below `3:1`, with `it.todo` preserved); `safety.test.ts` (source scanner with negative fixture controls for hard-coded styles, forbidden strings, and `fetch`/`axios`/`XHR`); `login-hygiene.test.ts` (static rules + negative controls for hex/`rgb()`/`rgba()`, banned `expo-blur`/`expo-linear-gradient`/`framer-motion`/`Animated`, legacy wordmark, and `expo-haptics ~58.0.8` pin); `platform.test.ts` (Android budget / iOS adapter checks + negative control proving iOS values fail `withinAndroidBudget(ios)`); `login-polish.test.tsx` (trims pasted whitespace/newlines without altering regional digits, enforces `150`/`256` `maxLength` caps).
- **NOT verified (and why):** Vivo V60E release-build performance (`<= 2` dropped frames, `<= 100 ms` tap feedback) & visual screenshots (`NOT RUN` — no Android SDK/device run); iOS Simulator/physical device (`NOT RUN` — no Xcode); `200%` OS font-scale wrapping of the `20 dp` `helperRow` on `320 dp` devices (needs on-device visual check); Mama's final logo asset (`DECISIONS #59`) and open field-border contrast choice.
- **Architectural clarification:** Cross-platform React Native + Expo implementation with Android as first priority; platform-specific behavior (`minTouchTarget`, `keyboardDismissMode`, `textContentType`, `KeyboardAvoidingView`, `Keyboard` listeners, and `expo-haptics ~58.0.8`) is isolated behind `apps/mobile/src/theme/platform.ts` and `apps/mobile/src/theme/haptics.ts`. Mobile stays independent of SQL Server and PostgreSQL schemas, communicates only via approved backend APIs (`src/auth/*` untouched), and introduces zero direct DB connections, zero speculative sync logic, zero hardcoded report screens/filters/columns, and zero workspace/tenant UI (`ADR-61` and `#62` preserved: username + password only without assuming global username uniqueness across companies). No claim of production readiness, iOS readiness, or real Desktop ERP synchronization.
- **Android-only dependencies / iOS compatibility risks:** `apps/mobile/app.json` sets `expo.android.softwareKeyboardLayoutMode: "resize"` (Android-only build setting; iOS relies on `KeyboardAvoidingView` `behavior="padding"` and `keyboardWillShow`/`keyboardWillHide` via `getPlatformAdapter()`); no Android-only npm/native runtime packages added (`expo-haptics ~58.0.8` is cross-platform); iOS runtime behavior remains unverified (`NOT RUN`, no Xcode).
- **Questions for Claude (blocking):** none
- **R2 / spend / real data:** none needed

## T04 real login — READY FOR REVIEW
- **Branch / PR:** `feat/T04-real-login`, PR #17 (DRAFT): https://github.com/Sathvik1533/isolutions-textile-erp/pull/17, code head SHA `dfb0ce06071b6214bdd189d09f39f22ac9481907` (this report commit sits immediately on top on the same branch)
- **Reviewer update:** Claude fix `1c3a7f4` applied on top (`infra/compose/verify.py` probe moved to `/internal/v1/identity/resolve`). Review fixes 1–5 from `docs/briefs/T04-REVIEW-PR17.md` applied on `dfb0ce0` + this report commit.
- **Model and tool:** Gemini 4 Hydrogen (Medium)
- **Estimate vs actual:**
  - Initial T04 handover: estimated `1h 40m` (CI wait `15–20m`); actual `~35m` (CI wait `~1.5m`)
  - PR #17 review fixes (1–5): estimated `35–40m` (CI wait `5–8m`); actual `~20m` local + CI watch
- **Files changed:** 79 files in `services/auth/`, `services/core/`, `apps/mobile/`, `infra/compose/verify.py` (reviewer commit `1c3a7f4`), plus `docs/reports/ANTIGRAVITY.md`
- **Re-run these (Claude will):**
  - `cd services/auth && poetry run ruff format --check . && poetry run ruff check . && poetry run mypy . && AUTH_TEST_DATABASE_URL="postgresql://erp_test:test_only_pw@127.0.0.1:54331/erp_test" AUTH_TEST_VALKEY_URL="redis://127.0.0.1:6381/0" poetry run pytest -W error::DeprecationWarning && poetry run pip-audit --strict`
  - `cd services/core && poetry run ruff format --check . && poetry run ruff check . && poetry run mypy . && DATABASE_URL="postgresql://erp_test:test_only_pw@127.0.0.1:54332/erp_test" poetry run pytest -W error::DeprecationWarning && poetry run pip-audit --strict`
  - `cd apps/mobile && bun run lint && bun run typecheck && bun run test -- --ci && bun audit --audit-level=high`
  - `docker run --rm -v "$PWD":/repo -w /repo zricethezav/gitleaks:latest detect --source=/repo --log-opts="origin/main..HEAD" --redact -v`

| Acceptance row (copied from the brief) | Result | Evidence |
|---|---|---|
| T04: Mock verifier and JWT/session (Negative/idle/refresh/revoke tests) | PASS | **CI amd64 (`650458c`):** `services/auth` ([run 50288163108](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163108/job/155111368679)) & `services/core` ([run 50288163108](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163108/job/155111368677)); **development evidence only:** auth `127/127` passed, core `242/242` passed (`1` skipped `RUN_1M_SEED=1`) with `-W error::DeprecationWarning` |
| T04 (auth acceptance): cross-service JWT validation, deleted/inactive 401, refresh rotation + reuse detection, 20 concurrent refreshes, current/global logout, `cep` invalidation, 15-min idle + throttled touch, Valkey rate limit 429 + fallback, authoritative introspection + 503 on outage, problem+json, key rotation | PASS | **CI amd64 (`650458c`):** `services/auth` & `services/core` ([run 50288163108](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163108/job/155111368679)), `Migration validation` ([run 50288163108](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163108/job/155111368629)), `Compose foundation (CI amd64)` ([run 50288163230](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163230/job/155111437692)) |
| 87 spike tests pass in the real services (Django 6.1.4 + Django 5.2.20 fallback) | PASS (dev 5.2.20) / NOT RUN (CI 5.2.20) | **CI amd64 (Django 6.1.4):** `services/auth` & `services/core` ([run 50288163108](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163108/job/155111368677)). **Development evidence only (Django 5.2.20 LTS):** throwaway venv on `services/core` with `django==5.2.20` passed `242 passed, 1 skipped in 27.45s` (`-W error::DeprecationWarning`). **CI 5.2.20 NOT RUN:** `.github/workflows/auth-contract.yml` only triggers on `tests/spikes/auth-contract/**` (adding `services/**` requires Sathvik's approval under DECISIONS #49) |
| Mobile wiring: `expo-secure-store` session, single-flight refresh, real tab guard, `previewMode.ts` & sample figures removed | PASS | **CI amd64 (`650458c`):** `apps/mobile` ([run 50288163145](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163145/job/155111396613)); **development evidence only (`dfb0ce0`):** `bun run test -- --ci` `64/64` passed with zero `act(...)` warnings, `bun run lint` & `bun run typecheck` clean |
| Security scans (Gitleaks, actionlint, Trivy, pip-audit, bun audit) | PASS | **CI amd64 (`650458c`):** `Gitleaks` ([run 50288163146](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163146/job/155111281379)), `actionlint` ([run 50288163173](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163173/job/155111282214)), `Docker/Build` ([run 50288163230](https://github.com/Sathvik1533/isolutions-textile-erp/actions/runs/50288163230)); **development evidence only:** `trivy:0.69.3` (0 fixable CRITICAL/HIGH on `auth` & `core` images), `gitleaks` (0 leaks), `actionlint` (exit 0), `pip-audit --strict` (0 vulns), `bun audit --audit-level=high` (0 high) |

### Spike-to-ported test mapping (66 functions / 87 parametrized cases in `tests/spikes/auth-contract/app/tests/`)
| Spike file (functions / cases) | Ported real-service locations |
|---|---|
| `test_boundaries.py` (4 / 4): `test_auth_service_imports_nothing_from_django_or_core`, `test_core_imports_nothing_from_auth_service_or_fastapi`, `test_django_cannot_issue_tokens`, `test_auth_service_has_no_ai_dependency` | `services/auth/tests/test_boundaries_and_startup.py` (`test_auth_never_imports_another_service`, `test_no_ai_or_celery_dependency_in_auth_runtime`); `services/core/tests/test_boundaries.py` (`test_core_never_imports_other_services_or_signing_libraries`, `test_simplejwt_is_not_installed`) |
| `test_platform.py` (5 / 5): `test_system_checks_pass`, `test_no_missing_migrations`, `test_runs_on_postgresql_17_with_pool`, `test_middleware_stack_serves_admin_login`, `test_reports_versions` | `services/core/tests/test_platform.py` (`test_system_checks_pass`, `test_no_missing_migrations`, `test_runs_on_postgresql_17_with_pool`, `test_reports_versions`) and `services/core/tests/test_request_and_errors.py` (middleware + problem+json contract; admin deliberately excluded per `core/settings.py`) |
| `test_permissions.py` (7 / 7): `test_missing_permission_is_403`, `test_live_permission_removal_applies_on_next_request`, `test_cross_tenant_path_is_denied`, `test_client_supplied_tenant_header_is_ignored`, `test_token_for_tenant_without_membership_is_rejected`, `test_removed_membership_ends_access`, `test_internal_endpoints_require_service_credential` | `services/core/tests/test_permissions.py` (`test_missing_permission_is_403`, `test_live_permission_removal_applies_on_next_request`, `test_cross_tenant_path_is_denied`, `test_client_supplied_tenant_header_is_ignored`, `test_token_for_tenant_without_membership_is_rejected`, `test_removed_membership_ends_access`, `test_internal_endpoints_require_service_credential`) + `services/core/tests/test_internal.py` |
| `test_tokens.py` (11 / 26): login→Django verify, access token shape, JWKS public-only, 10 bad-token cases, scheme/header, planned rotation, emergency rotation, unknown `kid` storm guard, expired-cache outage, 6 bad-JWKS cases, access lifetime ceiling | `services/auth/tests/test_tokens.py` (7 tests: token shape, JWKS public-only, planned/emergency rotation, internal credentials) + `services/core/tests/test_tokens.py` (`test_django_accepts_valid_token_on_me_and_sync_status`, `test_jwks_exposes_public_keys_only`, `test_django_rejects_bad_tokens` [10 cases], `test_missing_wrong_scheme_and_oversized_authorization_header`, `test_clock_leeway_tolerates_30s_on_iat_nbf_but_never_extends_exp`, `test_access_lifetime_hard_limit`, `test_planned_key_rotation_keeps_users_signed_in`, `test_emergency_key_removal_rejects_leaked_key_tokens`, `test_unknown_kid_does_not_cause_jwks_fetch_storm_and_refetches_after_30s`, `test_expired_keys_cannot_be_used_on_jwks_outage`, `test_bad_jwks_key_attributes_fail_closed` [6 cases], `test_empty_or_duplicate_or_malformed_jwks_fails_closed`) |
| `test_sessions.py` (19 / 19): soft/hard-deleted/inactive users, no account enumeration, refresh rotation, reuse/replay revocation, 20 concurrent refreshes, logout current/all, ERP password change + auth-down outbox, deactivation event, idle timeout + throttled touch + non-sliding poll/refresh, absolute 12 h cap, client single-flight + lost response | `services/auth/tests/test_sessions.py` (10 tests: enumeration, deleted/inactive refresh, rotation + reuse, 20 concurrent refreshes, logout current/all, internal revoke-all, introspect owner/tenant/cep, idle throttle & non-sliding, foreground touch, absolute cap) + `services/core/tests/test_sessions_and_identity.py` (soft/hard-deleted/inactive, password change + outbox while auth down, deactivation, concurrent duplicate events, foreground touch vs background sync) + `apps/mobile/__tests__/auth.test.ts` (client 20-concurrent single-flight refresh & lost-response clearing) |
| `test_resilience.py` (20 / 26): Valkey down, Valkey data loss, Valkey+auth down, cold JWKS+auth down, revoked during Valkey outage, idle expiry during outage, login while Valkey down, ERP verifier down, Django down during login, Valkey rate limit + in-process fallback, sanitized 500, request-ID propagation, warm-cache limits, DB unavailable, 6 invalid introspection payloads | `services/auth/tests/test_resilience.py` (10 tests) + `services/auth/tests/test_rate_limiter.py` (4 tests: Valkey limiter, credential stuffing, in-process fallback, recovery) + `services/core/tests/test_resilience.py` (cold JWKS + auth down, auth down during introspection, rejected service token, circuit breaker, invalid introspection payloads [6 cases], DB/pool 503 mapping, sanitized 500, request-ID propagation, fork-safe httpx client) |

- **Real-world tests added** and **failing controls:** `services/auth/tests/test_real_world.py` (Gujarati/Devanagari/Arabic-Indic digits, pasted spaces/trailing newlines, 100 KB oversized payload -> `400`, identical logout twice, 20 concurrent logins, verifier timeout tripping circuit breaker -> `503`, secret absence in logs); `services/core/tests/test_tokens.py` & `test_resilience.py` (30 s clock skew tolerance without extending expiry, oversized `Authorization` header, trailing whitespace on token, replayed refresh token, 20 concurrent refreshes). Negative tests fail on missing/wrong `X-Service-Token`, `alg=none`/HS256, unknown `kid`, expired/revoked/reused tokens, and Valkey/PG outages.
- **NOT verified (and why):**
  - CI Django `5.2.20` LTS matrix (`NOT RUN` in CI; `.github/workflows/auth-contract.yml` only triggers on `tests/spikes/auth-contract/**` — verified locally in a throwaway Django `5.2.20` venv: `242 passed, 1 skipped`).
  - Physical device / Expo Go / iOS Simulator / Android Emulator / Maestro (`NOT RUN` for phone-to-backend login; Vivo V60E Expo Go QR preview via `cloudflared` rendered the UI and showed expected `"Temporarily unavailable. Try again shortly."` [support code `mobmxswyauk-jvpmo7ux`] because the backend is loopback-only per DECISIONS #46; iOS Simulator, Android Emulator, and Maestro `NOT RUN` due to no Xcode/Android SDK).
- **Production-gap notes:**
  - `MockErpVerifier` is a synthetic stand-in until the real Desktop ERP verifier arrives at T12.
  - **Owner priority feedback (Sathvik, 18 Dec 2026 — for Claude review now, NOT lowest priority / NOT a distant future milestone):** Google Auth (familiar to existing clients) and a login visual polish pass (including a logo slot above `iSolutions.aiii`, plus Microsoft OAuth consideration) are near-term priorities, not deferred.
- **Questions for Claude (blocking):**
  - Should `.github/workflows/auth-contract.yml` be updated (needs Sathvik's approval under DECISIONS #49) to trigger on `services/auth/**` and `services/core/**` for Django `5.2.20` CI coverage, or is the local Django `5.2.20` run (`242 passed, 1 skipped`) sufficient for PR #17?
- **R2 / spend / real data:** none needed
