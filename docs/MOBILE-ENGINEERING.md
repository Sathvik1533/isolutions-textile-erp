# Mobile-specific architecture and device reliability
## Tool choices (verify compatibility and costs M0)
React Native + Expo managed workflow with development builds (not Expo Go as release proof), TypeScript strict, Expo Router, TanStack Query for remote state, minimal local UI store/context. expo-sqlite for bounded permitted cache/drafts, SQLCipher or platform-backed encrypted design only after compatibility test; Expo SecureStore for credentials, no tokens in AsyncStorage. expo-camera/image-picker, audio recording library supported by selected Expo SDK, file-system/share/print modules subject to native capability checks. React Native virtualized list (FlatList initially, FlashList candidate after benchmark); never render thousands of rows. Use actual iOS Simulator/Android Emulator plus physical devices. No separate mobile business logic or cloud DB credentials.
## App life cycle and storage
- Separate native build identities/env config: dev, staging, prod; company-owned package/bundle ID candidate com.isolutionsaiii.erp (confirm availability before registration). No production secrets in EXPO_PUBLIC env or bundle. SecureStore refresh/session; access token short-lived memory, refresh rotation single-flight. Account/workspace-specific cache key and encryption; clear on logout/account inactive/permission revoke and expired lease; invalidate delayed query results. No offline login without approved policy.
- App background/foreground: timestamp genuine activity, background refresh never resets idle; server enforces inactivity, foreground rechecks session/permissions/watermark before rendering sensitive screens; app switcher shield for sensitive screens as feasible, do not promise screenshots can never be taken.
- Network: NetInfo or Expo network monitor, cancellation with AbortController, timeouts/retries only safe/idempotent, exponential backoff+ jitter, clear stale state, no automatic duplicate submissions; pending approved drafts use idempotency key, survive crash/restart only while authorized, show queue/pending/failed status; no direct ERP commit. Sync only minimal payload, cursor pagination/keyset, summary and collected bounded JSON; report search remains manual. Deep links reauthenticate and reauthorize; no report data/tokens in URLs.
- Storage: 50/100 MB routine cache proposed, TTL/LRU scoped; pending draft quota separately disclosed and tested; clear downloaded temp files; user export intentional, cannot remotely recall copies. Large uploads stream/compress with page/duration/file bounds, permission just-in-time microphone/camera/photo; manual path on denied permission. No broad contacts/location permission unless approved.
- Rendering: lightweight home and report tabs, lazy mount, memoize rows, virtualized pages, bounded query cache; charts from deterministic summaries; horizontal grid access and accessible row details. Keep business schema TEMP and manifest-driven until desktop/website tables supplied.
## Compatibility matrix proposed
M0 choose exact Expo SDK and OS minimum based on supported SDK, store rules and Mama client devices; do not hard-code outdated target API. Test Android minimum supported OS/low-end 3–4 GB RAM, typical 6 GB Android, newest supported Android; iOS oldest supported iPhone/OS and recent iPhone/current supported OS; tablet/layout fallback where supported. Cover small/large screens, portrait/landscape if enabled, fonts 100/200%, TalkBack/VoiceOver, keyboards, image/camera permission denied, slow 4G/offline, low storage/low battery, interruptions/calls, app background and kill/restart. Use physical devices for camera, microphones, printers, distribution and performance.
## Mobile release-specific gates
Release binary (not debug) startup/memory/scrolling, Hermes/native crash reporting and symbol upload (redacted), accessibility and localization Hindi/Telugu/English inputs, user visible permission purpose, signed update/channel and runtime compatibility; native changes require new binary. Test existing installed version against new API. Feature flags scoped and secure, safe default off for AI/sync writes; rollback switches do not grant permissions. See APP-STORE-RELEASE, CICD and NFR-SLO.


## Live preview workflow (planned for T03; nothing below exists yet)
Purpose: Sathvik sees the real running app while features are built, not only code or screenshots. Claude Code skill: `/mobile-preview`. Portable steps for Codex: [ENGINEERING-WORKFLOWS.md §17](ENGINEERING-WORKFLOWS.md#17-mobile-preview).

**This Mac today (checked 2026-12-17):** Node 24 LTS via nvm (the shell may default to Node 25, which Expo 58 does not support); **no Xcode** (so no iOS Simulator and no iOS development build); **no Android SDK** (no emulator); Docker daemon stopped; Homebrew PostgreSQL 17 available. Therefore the first working preview path is **a physical phone with Expo Go on the same Wi-Fi**; simulators need an approved install (VERSION-PINS D5).

**Preview method order:** Expo Go for early screens whose packages are bundled in Expo Go → development build once a native module or config plugin needs it (then a native rebuild is required for each native change) → web only for layout sanity, never as native proof. Release-quality claims still need release builds on real devices (N02, N06, N07).

**Planned commands (names are proposals; created in T01/T03 and then documented with real output):**
| Purpose | Command (planned) | Where it runs |
|---|---|---|
| Database + Valkey (separate cache and broker instances) | `docker compose up -d` (or Homebrew services if Docker is unavailable) | background |
| Django API on the LAN | `poetry run python manage.py runserver 0.0.0.0:8000` in `services/core` | dedicated pane |
| FastAPI service | `poetry run uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload` in `services/ai-sync` | dedicated pane |
| Celery worker | `poetry run celery -A config worker -l info` in `services/core` | dedicated pane |
| Expo Metro (Fast Refresh, QR) | `bunx expo start` in `apps/mobile` | **dedicated, long-lived pane**; do not restart per change |
The Expo QR code prints in a real terminal; Claude cannot display it from a background process, so the Metro pane (cmux if installed, otherwise tmux or a terminal tab) is where Sathvik scans it. cmux is **not installed on this Mac**; the skill uses it only if present.

**Backend connectivity:** the app reads its API base URL from `EXPO_PUBLIC_API_BASE_URL` in an uncommitted `.env.local` (template in `.env.example`, placeholders only). iOS Simulator → `http://localhost:8000`; Android Emulator → `http://10.0.2.2:8000`; **physical device → the Mac's LAN IP** (`ipconfig getifaddr en0`), backend bound to `0.0.0.0`, dev `ALLOWED_HOSTS` extended in development settings only. Plain HTTP is allowed in development builds only. The variable is inlined at bundle time, so changing it needs a Metro restart with `--clear`. Only synthetic Textile data and development credentials; never a production URL, database, secret or real customer record. A tunnel is a third-party relay and needs explicit approval.

**What actually needs a restart:**
| Change | Needed |
|---|---|
| Component or screen code (JS/TS) | Nothing: Fast Refresh |
| `EXPO_PUBLIC_*`, babel/metro config, JS-only package | Restart Metro with `--clear` |
| Native module, config plugin, permissions, native `app.json` fields, Expo SDK | New development build (native rebuild) |
| Django model change | `makemigrations` + `migrate` |
| Django/FastAPI code | Auto-reload; restart Celery worker for task code |

**Visual review protocol (per representative screen):** run the app → show it → explain hierarchy and interaction choices (`/premium-frontend`) → demonstrate loading, empty, error, offline and success states with synthetic data → explain key snippets and the data flow (`/engineering-mentor`) → name the automated tests (Jest + RNTL, Maestro) → Sathvik approves or requests changes → approved decisions go to [UX-DESIGN.md](UX-DESIGN.md). A screen is "visually verified" only after the rendered result was actually inspected (screenshot read or user confirmation); otherwise it is reported as not verified.
