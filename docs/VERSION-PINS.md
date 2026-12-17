# Version pins and licence review (S0 / open decision O11)

Status: **PROPOSED — needs Sathvik's approval** (then it becomes the pin source for T01/T03).
Evidence date: 2026-12-17. Sources: PyPI JSON, npm registry, endoflife.date, Expo SDK docs (`docs.expo.dev/versions/latest`), Expo's own `bundledNativeModules.json` for SDK 58, Redis `LICENSE.txt`. Nothing here was installed or built; versions are what the registries reported today.

Rules: exact versions go into lockfiles (`uv.lock`, `bun.lock`); manifests use the ranges shown. Expo packages are installed with `bunx expo install` so Expo picks the versions that match its SDK. Update later through reviewed Dependabot PRs (add the pip and npm ecosystems at T01/T03).

## 1. Findings that change our plans
| # | Finding | Consequence |
|---|---|---|
| F1 | `djangorestframework-simplejwt` 5.5.1 declares support only up to **Django 5.2**. Django 6.1 is not an LTS (support ends 2027-12). | Use **Django 5.2 LTS** (5.2.20, supported to 2028-04). Revisit 6.x when simplejwt declares it. |
| F2 | **Expo SDK 58 pins React Native 0.88.2, React 19.3.0, Reanimated 4.7.1, Worklets 0.13.3.** npm "latest" is newer (RN 0.89.1, Reanimated 4.8.1 needs Worklets 0.14). | Never `npm install` the newest versions by hand. Use `expo install`. Mixing them breaks the native build. |
| F3 | **Your shell may run Node v25.8.1**, which Expo 58 does not support (needs ^22.13, ^24.3 or ^26). nvm's default is Node 24.22.3. | Pin **Node 24 LTS** with an `.nvmrc` at T01; check `node -v` before every JS command. |
| F4 | **Xcode is not installed** (only Command Line Tools). Expo 58 needs Xcode 26.4+ for iOS builds. **No Android SDK** is set up either. | T03 cannot produce a device build on this Mac yet. Options in section 5, decision D5. |
| F5 | **Docker daemon is not running** (Docker Desktop is installed). | Start it before T01. Licence terms still to verify (section 3). |
| F6 | **Redis 8 is no longer BSD.** It is offered under RSALv2, SSPLv1 or AGPLv3. Redis 7.2 is BSD but already past end of life. | Decision D2: use **Valkey** (BSD-3, drop-in compatible) unless you prefer to review Redis 8 licensing. |
| F7 | Local default Python is **3.11.15**. Django 5.2 supports 3.10–3.13. | Use **Python 3.13** installed by `uv` (does not touch the system Python). |

## 2. Proposed pins
### Backend
| Component | Pin | Support / licence | Note |
|---|---|---|---|
| Python | 3.13.x (uv-managed) | EOL 2029-10 | Django 5.2's newest supported Python |
| Django | 5.2.20 LTS (`~=5.2.20`) | BSD-3, EOL 2028-04 | F1 |
| Django REST Framework | 3.18.3 | BSD-3, declares Django 5.2–6.1 | |
| djangorestframework-simplejwt | 5.5.1 | MIT | Session revocation store is our own table (SECURITY.md) |
| psycopg (3, with pool extra) | 3.3.10 | LGPL-3.0 | Unmodified library used from Python: fine. Never vendor-modify. |
| Celery | 5.7.0 | BSD-3 | |
| redis-py | 8.2.1 | MIT | Client for Redis or Valkey |
| FastAPI | 0.168.1 | MIT | ai-sync service |
| Pydantic | 2.14.4 | MIT | |
| Uvicorn | 0.58.0 | BSD-3 | |
| SQLAlchemy | 2.1.10 | MIT | Only where the FastAPI service truly needs it (TECH-STACK) |
| Django Channels (candidate) | 4.3.2 | BSD | For ADR-25 WebSocket; final placement (Django vs FastAPI) is decided in T06 |
| pytest / pytest-django | 9.2.0 / 4.14.0 | MIT / BSD | pytest-django declares Django 5.2 and 6.0 |
| Ruff / mypy | 0.17.7 / 2.5.0 | MIT | |
| Locust (M7) | 2.48.0 | MIT | k6 is the other load tool (separate binary) |
| LangGraph / LangChain / Langfuse | **not pinned yet** | MIT | Pin at M6 (T20) after provider benchmark |
### Data services
| Component | Pin | Note |
|---|---|---|
| PostgreSQL | 17.12 for local Compose (`postgres:17-alpine`), supported to 2029-11 | 18.7 also exists. **Azure Flexible Server version support NOT VERIFIED** — check at the Azure quote (O07) and keep local and Azure on the same major version. |
| Valkey (proposed) | 9.2.2 | BSD-3. Must be proven with Celery + redis-py in T01 before we commit (cache and broker run as two separate instances, per TECH-STACK) |
### Mobile (Expo SDK 58 set — let `expo install` choose the exact patch)
| Component | Pin | Licence |
|---|---|---|
| Expo SDK / `expo` | ~58.1.4 | MIT |
| React Native / React | 0.88.2 / 19.3.0 (from Expo) | MIT |
| expo-router | ~58.1.1 | MIT |
| react-native-reanimated + worklets | 4.7.1 + 0.13.3 (from Expo) | MIT |
| expo-secure-store, expo-sqlite | ~58.0.4, ~58.0.19 | MIT |
| @shopify/flash-list | ~2.3.2 | MIT |
| lucide-react-native (needs react-native-svg 15.16.0) | 1.93.0 | ISC |
| @tanstack/react-query | 5.108.7 | MIT |
| Jest (jest-expo) + React Native Testing Library | jest-expo ~58.0.17, RNTL 14.1.1 | MIT |
| Maestro | verify at T03 | Apache-2.0 (CLI) |
| TypeScript, ESLint, Prettier | take the versions the SDK 58 template ships; do not jump to TypeScript 7 / ESLint 10 by hand | Apache-2.0 / MIT |
**Supported devices from Expo SDK 58 itself:** Android 7+, iOS 16.4+, Xcode 26.4+, Node ≥22.13.
### Web (candidates only — pinned when the web app is scaffolded, after the mobile shell)
React 19.3.x, Vite 8.4, Tailwind 4.3, Playwright 1.66 (Apache-2.0), Lucide (ISC).
### Tooling
Node 24 LTS (nvm), bun 1.3.11 (CI pins this; 1.4.5 exists, upgrade only via a PR), uv 0.9.x, Docker Engine on Linux VM (Apache-2.0).

## 3. Licence review (summary)
| Item | Result |
|---|---|
| Django, DRF, simplejwt, FastAPI, Pydantic, Celery, redis-py, React, RN, Expo, Reanimated, TanStack, Jest, Ruff, mypy | Permissive (BSD/MIT/Apache/ISC): OK for commercial use |
| psycopg | LGPL-3.0: OK when used unmodified as a dependency |
| PostgreSQL | PostgreSQL licence (permissive) |
| Valkey | BSD-3 |
| Redis 8 | RSALv2 / SSPLv1 / AGPLv3, your choice. RSAL and SSPL restrict offering it as a service; AGPL has a network clause. Fine for private internal use, but needs a deliberate review. Not recommended while Valkey works. |
| Redis ≤7.2 | BSD but end of life: do not use |
| CI dependency review | Denies AGPL/SSPL **packages** (`security.yml`). It does not scan Docker images. |
| Docker Desktop | **NOT VERIFIED.** Commercial use may need a paid plan above certain company size. Check docker.com/pricing, or use Colima/OrbStack. Servers use Docker Engine, not Desktop. |
| Fonts, icons, images | None chosen yet (palette/logo pending with Mama, O06). Record each licence when chosen. |

## 4. NOT VERIFIED / not done
- Azure Database for PostgreSQL supported versions and price (needs the Azure calculator, O07). No purchase made.
- EAS Build/Submit/Update fees and quotas (D5).
- Docker Desktop licence terms.
- Real device inventory (D6).
- Any actual install/build/compatibility run — that is T01/T03 acceptance, not S0.

## 5. Decisions needed from Sathvik (recommendation first)
| ID | Decision | Recommendation |
|---|---|---|
| D1 | Django version | **5.2 LTS** (F1) |
| D2 | Cache/broker server | **Valkey 9.2**, proven in T01; fall back to Redis 8 (AGPL) only after a licence review |
| D3 | Runtime versions | Python 3.13 (uv), Node 24 LTS, PostgreSQL 17 |
| D4 | Mobile stack | Expo SDK 58 via `expo install`; no hand-picked newer packages |
| D5 | How to get a real-device build | Android first: install Android Studio + SDK (free) and test on a real phone. iOS: install Xcode 26.4+ (free, ~40 GB) **or** use EAS cloud builds after a cost check. Decide before S3 (T03). |
| D6 | Supported device matrix (N12/O13) | Start from Expo's minimums (Android 7+, iOS 16.4+) and add 1 low-end Android (≤3 GB RAM) + 1 iPhone for real tests. Mama to say which phones her clients actually use. |
| D7 | NFR targets (N01–N20 in NFR-SLO.md, T27) | Keep as proposed; approve or edit. They stay hypotheses until measured. |

Question for Mama (Hinglish, to send): "Mama, aapke clients ke paas kaunse phones hain — Android ya iPhone? Sabse purana/sasta phone kaunsa hai jo log use karte hain? Kya sabko WhatsApp aur internet usually chalta rehta hai ya network kabhi kabhi jaata hai?"
