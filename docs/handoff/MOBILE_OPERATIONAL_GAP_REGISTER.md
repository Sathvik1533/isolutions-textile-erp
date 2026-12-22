# Mobile Operational Gap Register

- **Owner:** Claude (Mobile execution owner since the 21 Dec 2026 takeover).
- **Branch / head when last updated:** `agent/antigravity-implementation` @ `51910cd`.
- **Rule:** engineering-owned gaps are fixed. A gap that needs an owner decision, account, paid service or infrastructure gets the smallest unblocking action, and work around it continues.

| ID | Area | Gap (evidence) | Owner | Status | Smallest action to close |
|---|---|---|---|---|---|
| OG-01 | CI | No CI had run on this branch. | Engineering | `FIXED` 22 Dec | Draft PR #78 opened (owner-authorised, never to be merged without the owner). CI results: see OG-12 and OG-13. |
| OG-02 | Test reliability | Cold-cache Jest failures (CR-02). | Engineering | `FIXED` `1fdddf3` | Confirm green in CI once OG-01 is done. |
| OG-03 | Toolchain | Node 24 is required (`.nvmrc`, CI), but evidence was produced on Node 25 and Node 20 (CR-07). | Engineering | `FIXED` `51910cd` | Evidence entries record `node -v` (24.22.3). |
| OG-04 | Network resilience | M2 layer unwired (CR-01). | Engineering | `FIXED` `a5532ac`, `c987943` | Independent verification. |
| OG-05 | Offline data | Only the report catalogue is cached; search snapshots and pages are not. | Engineering | `OPEN` (by design for now) | Decide per screen with M3; snapshots expire server-side, so stale search results need an explicit "expired" state. |
| OG-06 | Diagnostics privacy | Logger buffer survived logout (CR-05). | Engineering | `FIXED` `89891db` | Independent verification. |
| OG-07 | Privacy screen | JS overlay only; no `FLAG_SECURE` / native snapshot cover (CR-04). | Owner (dependency pin) | `BLOCKED` | Approve one package in `VERSION-PINS.md` (candidate: `expo-screen-capture`, the version matching Expo SDK 58), then a device test of Recents and the app switcher. |
| OG-08 | Endpoint config | `preview`/`production` EAS profiles have no `EXPO_PUBLIC_API_BASE_URL`; the app fails closed (CR-06). | Owner (domain/host) | `BLOCKED` | Name the production API host (DNS policy: `.com` primary). |
| OG-09 | Native builds | No `eas` CLI, full Xcode or connected device here (`adb` exists, no phone attached); no Android/iOS build has been run on this branch. | Owner (accounts, device) | `BLOCKED` | Android: one connected device or an EAS account. iOS: Apple Developer Program (CAT-D-05) + a Mac with Xcode. |
| OG-10 | Backend integration | Live tests need the M3/M4 backend PRs (#66–#71, #76, #77) merged. | Owner (review) | `BLOCKED` | Review and merge order: the M3 stack first (see `SHARED_ENGINEERING_CONTROL.md` §10). |
| OG-12 | CI secret scan | Gitleaks (full history) flagged a fake key in a logger-redaction test, commit `38ff525`. | Engineering | `FIXED` `4494c5e` | Reviewed false-positive entry in `.gitleaksignore` with a reason (documented repo process). CI secret scan now passes. |
| OG-13 | CI dependency audit | `bun audit --audit-level=high` fails on two high advisories: `plist` <5.0.1 (GHSA-rwwr-mcmf-whxp, build-time, also on `main`) and `parse5` 7.0.0 to 8.1.0 (GHSA-wp8c-jm64-5g84, test tooling only, new 22 Dec). | Owner (D10) | `OPEN` | Approve the `plist` override (tested locally; iOS prebuild path untested). |
| OG-14 | iOS toolchain | No full Xcode, no iOS Simulator; no `eas`; no `android/` or `ios/` folders; `adb` present but no phone connected. | Owner | `OPEN` | Follow [MOBILE_DEVICE_AND_RELEASE_TEST_PROCEDURE.md](./MOBILE_DEVICE_AND_RELEASE_TEST_PROCEDURE.md); owner connects the SSD and a phone on 23 Dec. |
| OG-15 | Backend merge conflict | PR #77 (credits) conflicts with the reports stack in `services/core/core/{settings,tenancy,urls}.py` and `pyproject.toml`. Additive, but `tenancy.py` is security-relevant. | Owner (merge order, D4) and the PR author | `OPEN` | Merge the reports stack first, then rebase #77 and review `tenancy.py`. |
| OG-11 | Public repository | Old commits on `main` and this branch still contain local home paths; current Mobile docs are clean (CR-03). | Owner | `OPEN` (history) | Docs PR for `HANDOFF.md`, `docs/PROGRESS.md`, `docs/reports/CODEX.md`; a history rewrite only with a separate approved plan. |
