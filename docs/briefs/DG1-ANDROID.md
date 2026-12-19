# Brief: DG1 Android release-build device gate (lane A, Antigravity builds, Claude reviews)

Status: **Approved to start by Sathvik, 18 Dec 2026 (DECISIONS #69, #71).** Template: docs/TASK-BRIEF-TEMPLATE.md. Report: docs/reports/ANTIGRAVITY.md plus the evidence file named below.

Written for: the Antigravity builder and Sathvik (who holds the phone).

## Why
Until now every screen was checked only in Jest and in Expo Go. A release build behaves differently (Hermes bytecode, no dev server, stricter network rules, real cold start). DECISIONS #69 says every screen slice ends with a real-phone check on a release build. This is the first one, over what exists after PR #36: sign in, organization setup, context selection, no-access and revoked states. Android goes first, iOS later with the same checklist (#71).

## Context to read
AGENTS.md, HANDOFF.md (top), DECISIONS #58, #60, #69, #71, docs/NFR-SLO.md (N02, N06, N12), docs/briefs/T05.md, docs/API-SCHEMA-CONTRACT.md (context API), `apps/mobile/src/auth/apiClient.ts` (`resolveApiBaseUrl`, `EXPO_PUBLIC_API_BASE_URL`), `apps/mobile/app.json`.

## File ownership
**You own:** `apps/mobile/app.config.*` or `app.json` (only the change described under "Network rule"), `scripts/device-gate/**` (new), `docs/reports/DEVICE-GATE-ANDROID.md` (new), `docs/reports/ANTIGRAVITY.md`. **Do not edit:** `services/**`, `.github`, DECISIONS, TECH-DEBT, PROGRESS, HANDOFF, AGENTS, CLAUDE.md, `.gitleaksignore`, `infra/compose.yaml`, tests (Claude owns the acceptance checklist below). Never merge. Push approved to `feat/DG1-android-gate` only; open a DRAFT PR.

## Scope
**In**
1. **Build, free only (Sathvik's choice, 19 Dec 2026: EAS cloud build first, local build as fallback).** Create `eas.json` with a `device-gate` profile (`distribution: internal`, Android `buildType: apk`, env `DEVICE_GATE=1`) and run `bunx eas build --platform android --profile device-gate` on the **free** plan. Sathvik creates and owns the Expo account and logs in himself (you never see his password or token; no token in the repo, logs or prompts). If the free queue is too slow or the build cannot meet the Network rule, fall back to a local build: Android SDK command-line tools, JDK 17 scoped by env var (the Mac has Java 24; do not change it), `expo prebuild` into a git-ignored `apps/mobile/android/`, `./gradlew assembleRelease`. Either way `adb` (platform-tools, a small free download) is needed on the Mac for the USB checks. No paid plan, no Play Console, no purchase; stop and ask if EAS asks for payment.
2. **Signing.** The gate APK is signed with a throwaway keystore (EAS-managed for the gate profile, or generated locally for the fallback) kept **outside the repo** (never committed, never in logs or prompts). It is a gate artifact only. The real release keystore is a later decision for Sathvik (T29+). Add `*.keystore`, `*.jks`, `android/` to `.gitignore` if not already covered.
3. **Backend reachability without exposing anything.** Run the existing Compose stack on the Mac (loopback only) with the T05 synthetic seed (`seed_t05_synthetic`), plug the phone in by USB and use `adb reverse tcp:18000 tcp:18000` (and any other port the app uses; verify) so the app's `http://127.0.0.1:18000` reaches the Mac. **No tunnel (cloudflared, ngrok), no LAN binding, no public URL.** Remove the reverse mapping at the end (`adb reverse --remove-all`).
4. **Network rule (security boundary, needs Sathvik's approval of the exact diff).** Android release builds block cleartext HTTP. Allow it **only** through a Network Security Config limited to `127.0.0.1` and `localhost`, and **only when** the build is made with `DEVICE_GATE=1`. A normal release build must still refuse cleartext everywhere. Add a test or a build-time assertion that proves both ("gate build allows 127.0.0.1 only", "normal build allows nothing"), with a visible failing control. Put the diff and this proof at the top of the PR so Claude can ask Sathvik before merge.
5. **Run the checklist below on the real phone** (Sathvik's Vivo V60E; record exact model, Android version, build number, RAM). Capture evidence with `adb` (`am start -W`, `dumpsys meminfo`, `dumpsys gfxinfo`, `logcat`) and screenshots with invented data only.
6. **Report** every row as PASS, FAIL or NOT RUN with the measured value, labelled "development evidence only, release build, one device". Failures are findings, not things to hide. Do not fix app code in this PR; list each failure with its row, file and a suggested fix, and Claude will decide the follow-up task.

**Out:** Play Console or any store upload, production signing key, iOS, performance targets or any production-ready claim (T29 to T36), Google sign-in, report screens, any change to services or CI, any deployed or tunnelled backend.

## Acceptance checklist (Claude's, fixed before you start)
| # | Check | How | Pass rule |
|---|---|---|---|
| D1 | Release APK builds from a clean checkout with the commands in your report | `assembleRelease`, then a second clean build | Installs; `adb shell pm list packages` shows `com.isolutionsaiii.erp`; no dev menu, no Metro |
| D2 | Normal (non-gate) release build refuses cleartext | Build without `DEVICE_GATE`, point at `http://127.0.0.1` | Request is blocked; log line recorded |
| D3 | Cold start to usable login | `adb shell am start -W` five times after force-stop | Record median and worst; compare to N02 (p95 up to 3 s) as a reading, not a verdict |
| D4 | Sign in with a synthetic account, then organization context | Full flow T05.4: single option auto-selects, multi-option asks per level, outlet hidden when not enabled | Matches T05 brief rows; ids shown only from the API |
| D5 | No-access account | Account with no grants | No-access screen, no existence leak, retry works |
| D6 | Revoked mid-session | Remove the grant on the server while the app is open | Next request clears selection and restarts selection with the notice |
| D7 | Offline and server down | Airplane mode; stop the API container | Clear error banner, retry works, no crash, no endless spinner; 200 ms skeleton rule holds |
| D8 | Back button and app switch | Hardware back at every screen; background and return after 2 minutes; rotate lock respected (portrait) | No loop, no stuck state, no lost selection without cause |
| D9 | Font scale 200% at 320 dp | `adb shell wm size` and `density` to emulate 320 dp width, `settings put system font_scale 2.0` | No clipped or overlapping text, buttons stay reachable; restore the phone settings afterwards |
| D10 | Touch targets and TalkBack | Touch targets at least 48 dp; TalkBack reads each control with a label | Record any control that fails |
| D11 | Smoothness | `dumpsys gfxinfo` after scrolling the selection lists and the login animation | Record janky-frame percentage; note dropped frames |
| D12 | Memory | `dumpsys meminfo` after 10 sign-in, context, sign-out cycles | Record start and end PSS; flag growth |
| D13 | No secrets in logs | `logcat` during sign-in and context | No tokens, passwords, headers or full ids with names; attach the grep result |
| D14 | Cleanup | Remove reverse mappings, uninstall or keep APK as the report says, restore phone font and display settings, stop containers you started | Listed in the report |

## Rules that stay
No real passwords or client data (invented accounts only, passwords from the synthetic seed are never pasted into the report). Never touch containers or worktrees of other agents. Pushes only to `feat/DG1-android-gate`. Give Sathvik a time estimate per step before starting and actual versus estimate at the end. Estimate for Claude's planning: EAS first build 1 to 2 hours including queue (local fallback 2 to 4 hours), checklist 1 to 2 hours, plus Claude's review 1 hour.

## What Sathvik does
Enable Developer options and USB debugging on the phone, plug it into the Mac with a data cable, accept the debugging prompt, keep the screen awake. Create the free Expo account and run `eas login` yourself; install `adb` (platform-tools, free). Approve the network-rule diff before it merges.

## Done means
PR with the checklist table filled in, commands to repeat it, the APK build steps, the network-rule diff and its two proofs, and an honest list of failures and NOT RUN items. Claude re-runs D1 to D3 itself where it can and reviews the evidence before any merge.
