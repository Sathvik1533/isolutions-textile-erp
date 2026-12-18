# apps/mobile — I solutions.Aiii Textile ERP (Expo SDK 58)

Status: **T03 UI shell & static login screen** (candidate design tokens pending O06; zero network calls in T03; business schemas are TEMP until desktop/web schema is supplied per ADR-05).

## Prerequisites

- **Node 24 LTS** (`.nvmrc` = `24`; Expo SDK 58 does not support Node 25):
  ```sh
  export PATH="/Users/k.sathvik/.nvm/versions/node/v24.22.3/bin:$PATH"
  node -v   # expect v24.22.3
  ```
- **Bun** `1.3.11` (installs locked dependencies via `bun.lock`).

## Setup & Checks

```sh
cd apps/mobile
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun run test -- --ci
bun audit --audit-level=high
```

## Live Preview Workflow (per `docs/MOBILE-ENGINEERING.md`)

1. Copy `.env.example` to `.env.local` (never commit `.env.local`):
   ```sh
   cp .env.example .env.local
   ```
2. Choose `EXPO_PUBLIC_API_BASE_URL` for your preview target:
   - Physical phone on the same Wi-Fi (Expo Go): `http://<MAC_LAN_IP>:18000` (`ipconfig getifaddr en0`)
   - iOS Simulator (when Xcode is installed): `http://127.0.0.1:18000`
   - Android Emulator (when Android SDK is installed): `http://10.0.2.2:18000`
   - Note: `EXPO_PUBLIC_*` variables are inlined at bundle time; restart Metro with `--clear` after editing `.env.local`.
3. Start Metro in a dedicated long-lived terminal pane and scan the QR code with Expo Go:
   ```sh
   bunx expo start
   ```
4. Restart rules:
   - JS/TS screen or token edits: Fast Refresh updates automatically.
   - `.env.local`, `metro.config.js`, or JS-only packages: restart Metro with `bunx expo start --clear`.
   - Native modules, `app.json` native fields, or SDK upgrades: require a new development build (not Expo Go).

## Scope Notice

- T03 includes **zero network calls** (`fetch`, `axios`, `XMLHttpRequest` are blocked by `safety.test.ts`).
- Login validation, loading, error, and tab navigation run against local mock state only; real authentication (`POST /api/v1/auth/login`), SecureStore, and single-flight refresh belong to T04.
