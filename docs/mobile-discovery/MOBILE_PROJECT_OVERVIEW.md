# Mobile Project Overview

> Discovery pack file. Evidence: `main` @ `1b43199`, read 20 Dec 2026. Read-only. Labels: see [README](README.md).

## 1. Ecosystem: what the owner prompt assumes vs what the repository contains

| Layer | Owner prompt (Captured) | Repository reality (Existing / approved decision) | Gap / note |
|---|---|---|---|
| Windows Desktop | WPF / .NET 10 / MVVM, existing | WPF/.NET, built by a separate Desktop ERP developer; **not in this repo** ([TECH-STACK.md:7](../../TECH-STACK.md)) | Desktop source not available for audit |
| Mobile | React Native, under development | React Native 0.88.2 + Expo SDK 58 managed workflow, TypeScript, Expo Router ([apps/mobile/package.json](../../apps/mobile/package.json)) | Matches |
| Web ERP / Web Reporting | To be finalized | React + TypeScript **planned**, not scaffolded ([apps/web/README.md](../../apps/web/README.md)) | Framework choice still open for Web Reporting |
| Backend | ".NET Services / APIs — verify" | **Django/DRF** (`services/core`: identity, context, permissions), **FastAPI auth service** (sole JWT issuer, ADR-37), **FastAPI ai-sync** (AI + sync ingestion, Celery) — DECISIONS #03, #32, #37 | **Conflict.** .NET appears only as the planned desktop-side sync worker/connector (DECISIONS #01) |
| Desktop database | SQL Server | SQL Server stays authoritative for ERP business records (DECISIONS #01, #38) | Matches |
| Cloud database | PostgreSQL, planned | PostgreSQL 17, database-per-tenant on one shared server (DECISIONS #38, #61); local/CI PostgreSQL 17.11 | Implemented for identity/context; business tables provisional |
| Cloud | Azure, planned | Azure VM + managed PostgreSQL candidate, ₹5,000/month pilot ceiling (DECISIONS #02, #67); **nothing deployed** | Matches "planned" |
| AI | Not approved for current scope | PRD F12 and AI-01/02/03 are **in the PRD**; AI Studio tab exists as a disabled placeholder; ai-sync has a mock AI task | **Conflict.** See [MOBILE_AI_FEATURES_REQUIREMENTS.md](MOBILE_AI_FEATURES_REQUIREMENTS.md) and decision MD-01 |

## 2. Project foundation (Existing)

| Item | Value | Evidence |
|---|---|---|
| React Native | 0.88.2 | package.json |
| React | 19.3.0 | package.json |
| Expo SDK / workflow | ~58.1.4, **managed** workflow with config plugins; no `ios/` or `android/` folders committed (prebuild generated) | package.json; folder listing |
| Language | TypeScript ~5.9.3, `tsc --noEmit` passes | local run 20 Dec |
| Router | expo-router ~58.1.1 (file-based), entry `expo-router/entry` | package.json `main` |
| Package manager | Bun 1.3.11 with `bun.lock` | apps/mobile/README.md:12 |
| Node | Required: Node 24 LTS (README:7). Local run used 25.8.1 | finding MF-13 |
| Native modules in use | expo-secure-store, expo-haptics, expo-linking, expo-constants, expo-status-bar, react-native-reanimated 4.7.1, react-native-worklets, react-native-svg, react-native-screens, safe-area-context, lucide-react-native | package.json |
| Shared packages | `@isolutions/design-tokens` (file: link), `packages/contracts` (OpenAPI + fixtures) | packages/ |
| App identity | name `iSolutions.aiii`, scheme `isolutions-erp`, iOS bundle and Android package `com.isolutionsaiii.erp` | app.json:3-14 |
| Orientation / tablet | `portrait` only; `supportsTablet: true` on iOS | app.json:7,11 |
| Theme | `userInterfaceStyle: automatic` (light/dark) | app.json:8 |
| Min / target OS | **Not pinned** (no expo-build-properties); Expo SDK 58 defaults apply | app.json, app.config.js |
| Build profiles (EAS) | `device-gate` (internal APK, cleartext to loopback only), `release-control` (internal APK), `production` (Android app bundle). **No iOS profile. No staging profile.** `production` has no API base URL | eas.json:6-37 |
| Environments | `EXPO_PUBLIC_API_BASE_URL` only; https enforced outside development builds | .env.example:4; src/auth/apiClient.ts:48-131 |

## 3. Size and shape

- About 6,300 lines of app source (12,800 including tests) across `app/` (9 route files) and `src/` (auth, orgSetup, context, components, theme).
- 11 Jest suites, 207 tests (login, auth/session, org setup, context flow and screens, platform adapter, safety, device-gate network rule).

## 4. Where the product is today, in one paragraph

The mobile app is a **secure shell**. It does real username/password sign-in against the FastAPI auth service and stores tokens in SecureStore. It refreshes tokens single-flight, supports sign out on this device and on all devices, and selects company, branch, outlet and financial year through real Django APIs, with re-checks when permissions change. Organization identification is **mock only**. Home shows the signed-in profile from `/api/v1/me`. **Reports and AI Studio are placeholders**. There is no local database, no offline mode, no PDF, print, share, camera, scanning or push notifications yet. That matches the approved plan: decisions #63–#72 put the backend, identity and tenant isolation first, and production UI later (#72).
