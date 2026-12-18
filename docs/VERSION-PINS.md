# Version pins, licence review and compatibility evidence (T00.2 / open decision O11)

Status: **Backend baseline approved for T01. D6 pending Mama, D7 provisional.** Revision 2 applies Sathvik's final S0 revisions: Poetry replaces uv; Django 6.1 evaluated by a real compatibility spike; Django/FastAPI separation, Node's role and the naming model restated.
Evidence date: 2026-12-17. Sources: PyPI metadata, npm registry, endoflife.date, Expo SDK docs and `bundledNativeModules.json`, Redis `LICENSE.txt`, and the auth-contract spike in [tests/spikes/auth-contract/](../tests/spikes/auth-contract/) (revision 4; the earlier django-compat spike is in git history). Nothing here is production evidence.

Rules: exact versions live in lockfiles (`poetry.lock`, `bun.lock`); manifests use the ranges shown. Expo packages are installed with `bunx expo install`. Updates arrive as reviewed PRs.

## 0. Revision 3 — impact of the authentication correction (ADR-37, 17 Dec 2026)
FastAPI now owns JWT issuance and the token lifecycle; Django only verifies. Approved changes verified at 669bc1c:
| Change | Detail | Effect on Django 6.1 risk |
|---|---|---|
| **Remove** `djangorestframework-simplejwt` | Django no longer issues, refreshes or blacklists tokens; its `token_blacklist` migrations disappear | **R1 removed.** No core dependency is left without declared Django 6.1 support |
| Add to `services/core` | `PyJWT[crypto]` 2.15.1 (MIT) + `cryptography` 51.0.1 (Apache-2.0/BSD) for EdDSA verification | Framework-independent; declare Python 3.13 |
| New `services/auth` (D9 approved) | FastAPI 0.168.1, Pydantic 2.14.4, PyJWT 2.15.1, cryptography 51.0.1, psycopg 3.3.10, SQLAlchemy 2.1.10 + Alembic 1.20.1 (own `auth` schema and migrations), redis-py 8.2.1, httpx 0.29.0, uvicorn 0.58.0; dev: pytest, ruff, mypy, pip-audit 2.10.1 | Latest versions seen on PyPI 17 Dec 2026; exact pins land in each `poetry.lock` at T01 |
| pip-audit | Dev dependency of every service (`poetry run pip-audit --strict` in CI) | — |
| Remaining Django 6.1 risks | R2 pytest-django declares ≤6.0 (test tool only); R3 Channels unverified; R4 6.1 is not LTS | D1 unchanged |
| Fallback 5.2 LTS | Kept because of R4 (non-LTS), the reason D1 gave, not because of the old auth design. Run on a schedule and on dependency PRs, not every PR | Cheap insurance |
| Compatibility spike | **Done (revision 4).** `tests/spikes/auth-contract/` (FastAPI issuer + Django verifier) replaced the simplejwt spike, which was removed; platform tests kept | 87/87 on 6.1.4 and 5.2.20 after R8/R10 |

Poetry in production: Poetry is a **build-time** tool. Docker images use a multi-stage build: the builder stage installs Poetry 2.5.1 and runs `poetry install --only main --no-root` from the committed `poetry.lock` into an in-project `.venv`; the runtime stage copies only that `.venv` and the code. Poetry itself never ships in a production image. The lockfile is what makes production reproducible.

### Revision 4 — auth-contract spike evidence (17 Dec 2026)
**Declared upstream support** (PyPI metadata, checked 17 Dec 2026): Django 6.1.4 — DRF 3.18.3 declares 6.1 ✔; PyJWT 2.15.1 and cryptography 51.0.1 are framework-independent and declare Python 3.13 ✔; FastAPI 0.168.1, httpx 0.29.0, redis-py 8.2.1, psycopg 3.3.10 declare Python 3.13 ✔; **pytest-django 4.14.0 declares Django ≤6.0** (R2, test tooling only). Simple JWT is no longer used, so **R1 no longer exists**.

**Locally verified** (macOS, Python 3.13.16, PostgreSQL 17.11 private cluster, Valkey 9.2.2 built from source with checksum verified, Poetry 2.5.1):
| Django | Normal | DeprecationWarning as error |
|---|---|---|
| 6.1.4 | 87 passed | 87 passed |
| 5.2.20 (fallback) | 87 passed | 87 passed |
What the 87 tests cover: [AUTH-ARCHITECTURE §12](AUTH-ARCHITECTURE.md#12-evidence) and the spike README. Passing tests prove the exercised behaviour, not upstream support.

Tooling notes: Starlette emits a `StarletteDeprecationWarning` that using `httpx` with its test client is deprecated in favour of `httpx2` (test-only; review when scaffolding services in T01). Locally, Homebrew `valkey` conflicts with an installed `redis` formula, so the spike used a source build in a scratch folder; the machine's Redis was not changed. CI uses the official `valkey/valkey:9.2.2` and `postgres:17.11` images.

## 1. Django 6.1 compatibility spike (revision 2, historical; superseded by revision 4) — declared support vs locally verified
**Declared upstream support** (package metadata, not our testing):
| Package | Version | Declared Django | Declared Python |
|---|---|---|---|
| Django | 6.1.4 | — (released 2026-08-05, not LTS, supported to 2027-12-31) | 3.12 – 3.15 |
| djangorestframework | 3.18.3 | 5.2, 6.0, **6.1** (`django>=5.2`) | ≥3.10 |
| djangorestframework-simplejwt | 5.5.1 | 4.2 – 5.2 (**no 6.x declared**; `django>=4.2`) | ≥3.9 |
| pytest-django | 4.14.0 | 5.2, 6.0 | ≥3.10 |
| psycopg | 3.3.10 | driver (no Django classifier) | ≥3.10 |
| Django Channels (candidate) | 4.3.2 | up to 6.0 | ≥3.9 |

**Locally verified** — spike run 2026-12-17: Python 3.13.16, PostgreSQL 17.11 (private throw-away cluster), Poetry 2.5.1, psycopg 3.3.10 with pool. (That spike was removed in revision 4; it remains in git history.)
| # | Check | Django 6.1.4 | Django 5.2.20 (fallback) |
|---|---|---|---|
| 1 | Django system checks | PASS | PASS |
| 2 | No missing migrations; all migrations (incl. simplejwt token_blacklist) apply on PostgreSQL 17 | PASS | PASS |
| 3 | psycopg connection pool active (`OPTIONS: {"pool": True}`) | PASS | PASS |
| 4 | Default middleware stack serves admin login with CSRF cookie | PASS | PASS |
| 5 | Login returns access + refresh; missing token → 401 | PASS | PASS |
| 6 | Wrong password → generic 401 | PASS | PASS |
| 7 | Logout revokes only the current device; revoked device cannot refresh | PASS | PASS |
| 8 | Deactivated user rejected | PASS | PASS |
| 9 | Permission-epoch bump invalidates old tokens | PASS | PASS |
| 10 | 15-minute idle logout, stays revoked | PASS | PASS |
| 11 | Refresh rotation; reused refresh token rejected (blacklist) | PASS | PASS |
| 12 | Version report | PASS | PASS |
Result: **12/12 on both** (rev 2). After PR #3 review, 2 refresh tests were added (deleted user → 401 not 500; deactivated user cannot refresh): **14/14 on both**, normal and strict-warnings modes, re-run 17 Dec 2026. A second run with `DeprecationWarning` and `PendingDeprecationWarning` treated as errors also passed 12/12 on both: the exercised paths use no deprecated Django 6.1 APIs.

**Not covered by the spike (do not assume):** Python 3.14; Django Channels; Celery; Valkey; our real models and permission rules; PostgreSQL row-level security (T06); production security settings and HTTPS; load. Passing tests show the exercised behaviour works; they do not make simplejwt "supported" on Django 6.x.

**Recommendation: adopt Django 6.1.4**, with this explicit acceptance of an unsupported combination (simplejwt 5.5.1 on Django 6.x):
| Risk | Mitigation |
|---|---|
| R1 simplejwt has no declared Django 6.x support (**removed in revision 3**: simplejwt dropped, ADR-37) | Exact pins in `poetry.lock`; the spike's 7 auth tests move into `services/core` as a permanent regression suite (T04) and run in CI on every dependency PR; watch simplejwt release notes and move to a declared-compatible release when one exists |
| R2 pytest-django declares up to 6.0 | Test tooling only; passes locally; re-check at each pytest-django update |
| R3 Channels declared up to 6.0, unverified | Only matters if Django hosts WebSockets; decided and tested in T06 |
| R4 Django 6.1 is not LTS (ends 2027-12-31) | Plan the move to **Django 6.2 LTS** once released and verified (release not verified here) |
| R5 If a blocking problem appears later | **Fallback: Django 5.2.20 LTS** (supported to 2028-04). The same spike passes on it, so the downgrade is a pin change plus a re-run of the suite |

## 2. Findings that shape the plan
| # | Finding | Consequence |
|---|---|---|
| F1 | Expo SDK 58 pins React Native 0.88.2, React 19.3.0, Reanimated 4.7.1, Worklets 0.13.3; npm "latest" is newer (RN 0.89.1) | Use `expo install`; never hand-pick newer native packages |
| F2 | The shell can run **Node v25.8.1**, which Expo 58 does not support (needs ^22.13, ^24.3 or ^26). nvm default is Node 24.22.3 | Pin Node 24 LTS (`.nvmrc` at T01) |
| F3 | **Xcode is not installed** (Command Line Tools only); Expo 58 needs Xcode 26.4+. No Android SDK. | No simulator or device build on this Mac yet (decision D5) |
| F4 | Docker daemon is not running (Docker Desktop installed) | Not needed for the spike (used Homebrew PostgreSQL); start it before T01 Compose |
| F5 | Redis 8 is RSALv2 / SSPLv1 / AGPLv3; Redis 7.2 is BSD but end of life. Homebrew Redis 8.10.2 is installed here (not used by the project) | Valkey conditionally approved (D2) |
| F6 | Python: Homebrew `python@3.13` (3.13.16) is installed; Poetry 2.5.1 is installed; system Python is untouched | Poetry creates a project-local `.venv` from the Homebrew 3.13; no system Python changes |

## 3. Proposed pins
### Python tooling (Poetry replaces uv)
- **Poetry 2.5.1** (2.5.3 exists; CI pins 2.5.1 until a reviewed upgrade PR). `pyproject.toml` + `poetry.lock` per service, `package-mode = false`, `POETRY_VIRTUALENVS_IN_PROJECT=true`, `poetry env use <python3.13 path>`. System Python is never modified.
- **Independent environments:** `services/core` (Django) and `services/ai-sync` (FastAPI) each own their pyproject, lock file and virtualenv. They share **no Python imports**; they communicate only through versioned HTTP contracts in `packages/contracts`.
- CI (`python.yml`) now uses Poetry (`pipx install poetry==2.5.1`, `poetry check --lock`, `poetry install`, `poetry run …`, `poetry run pip-audit`). `pip-audit` becomes a dev dependency of each service.
### Backend
| Component | Pin | Licence / note |
|---|---|---|
| Python | 3.13.x | EOL 2029-10; Homebrew locally, `actions/setup-python` in CI, `python:3.13-slim` for images |
| Django | **6.1.4** (conditions R1–R5); fallback 5.2.20 LTS; future 6.2 LTS | BSD-3 |
| djangorestframework | 3.18.3 | BSD-3 |
| ~~djangorestframework-simplejwt~~ | **removed (ADR-37)** | Do not install. Django verifies tokens; the FastAPI auth service issues them. Session state lives in PostgreSQL `auth` schema |
| PyJWT[crypto] / cryptography | 2.15.1 / 51.0.1 | MIT / Apache-2.0 OR BSD-3. Used by `services/auth` (sign) and `services/core` (verify). EdDSA allowlist only. Checked on PyPI 17 Dec 2026; exact pins come from each `poetry.lock` |
| httpx | 0.29.0 | BSD-3. Service-to-service HTTP client with explicit timeouts |
| psycopg[binary,pool] | 3.3.10 | LGPL-3.0; unmodified dependency use is fine |
| Celery | 5.7.0 | BSD-3; compatibility with Valkey proven in T01 |
| redis-py | 8.2.1 | MIT; client for Valkey/Redis |
| FastAPI / Pydantic / Uvicorn | 0.168.1 / 2.14.4 / 0.58.0 | MIT / MIT / BSD-3 |
| SQLAlchemy | 2.1.10 | MIT; only where FastAPI truly needs it |
| pytest / pytest-django / ruff / mypy | 9.2.0 / 4.14.0 / 0.17.7 / 2.5.0 | MIT / BSD / MIT / MIT |
| Locust (M7) | 2.48.0 | MIT |
| LangGraph / LangChain / Langfuse | not pinned | Pin at M6 (T20) after provider benchmark |
### Data services
| Component | Pin | Note |
|---|---|---|
| PostgreSQL | **17** (17.12 current; 17.11 used in the spike) | Supported to 2029-11. Azure Flexible Server version support NOT VERIFIED (O07); keep local and Azure on the same major version |
| Valkey | 9.2.2 — **approved, final (DECISIONS #52)** | BSD-3. The T01 Celery acceptance passed in CI amd64 on 18 Dec 2026 (DECISIONS #52). Cache and broker run as separate instances. |
### Mobile and Node
| Component | Pin |
|---|---|
| Node.js | 24 LTS — **development and build tooling only** (Metro, Expo CLI, bun, tests). It is not an ERP backend and never runs in production for business logic |
| Expo SDK / expo | 58 (~58.1.4) via `expo install` |
| React Native / React | 0.88.2 / 19.3.0 (supplied by Expo) |
| expo-router, reanimated + worklets, secure-store, sqlite | ~58.1.1; 4.7.1 + 0.13.3; ~58.0.4; ~58.0.19 |
| expo-haptics (approved by Sathvik, 18 Dec 2026, DECISIONS #56) | ~58.0.8 (Expo SDK 58 managed version from `bundledNativeModules.json`; install with `expo install expo-haptics`). `expo-blur` and `expo-linear-gradient` stay out for now |
| @shopify/flash-list, lucide-react-native (+ react-native-svg 15.16.0), TanStack Query | ~2.3.2, 1.93.0, 5.108.7 |
| jest-expo + React Native Testing Library; Maestro | ~58.0.17 + 14.1.1; verify at T03 |
| TypeScript, ESLint, Prettier | Versions shipped by the SDK 58 template; no hand jumps to TypeScript 7 / ESLint 10 |
Web (React 19.3.x, Vite 8.4, Tailwind 4.3, Playwright 1.66) are candidates, pinned when the web app is scaffolded.
Supported devices from Expo SDK 58: Android 7+, iOS 16.4+, Xcode 26.4+, Node ≥22.13. bun 1.3.11 (CI) — upgrade only via PR.

## 4. Licences (summary)
Permissive (BSD/MIT/Apache/ISC): Django, DRF, PyJWT, cryptography, httpx, FastAPI, Pydantic, Celery, redis-py, Poetry, React, React Native, Expo, Reanimated, TanStack, Jest, Ruff, mypy, Playwright. LGPL-3.0: psycopg (unmodified use OK). Valkey BSD-3. PostgreSQL licence permissive. Redis 8 tri-licence needs a deliberate review; Redis ≤7.2 is end of life. CI dependency review denies AGPL/SSPL packages (not images). **Docker Desktop licence NOT VERIFIED** (check docker.com/pricing or use Colima/OrbStack; servers use Docker Engine). Fonts/icons/images: none chosen yet (palette/logo pending, O06).

## 5. NOT VERIFIED / not done
Azure PostgreSQL versions and price (O07, no purchase); EAS fees; Docker Desktop terms; real device inventory; Python 3.14; Valkey + Celery; Channels; every runtime installation of the mobile stack (T03).

## 6. Decisions (Sathvik review of revision 2, 17 Dec 2026)
| ID | Decision | Outcome |
|---|---|---|
| D1 | Django version | **Approved:** Django 6.1.4 is the V1 baseline; compatibility risk accepted subject to R1–R5 mitigations. Spike kept as a permanent regression suite; Django 5.2 LTS kept as a verified fallback (suite runs on both); evaluate 6.2 LTS when stable and ecosystem-compatible |
| D2 | Cache/broker | **FINAL (18 Dec 2026, DECISIONS #52): Valkey 9.2.** Was conditional; the acceptance below passed in CI amd64. T01 acceptance: a Celery 5.7 worker on Valkey 9.2 (redis-py 8.2.1) passes task run, retry with backoff, ETA/countdown, acknowledgement (late ack: a task is not lost if the worker dies mid-task), worker recovery after kill/restart, broker restart, and duplicate-processing safety (a re-delivered task has no double effect, via idempotency key). If it fails, review Redis 8 licensing or use Redis in a way you approve |
| D3 | Runtimes | **Approved:** Python 3.13, Node 24 LTS (tooling only), PostgreSQL 17 |
| D4 | Mobile stack | **Approved:** Expo SDK 58 with Expo-managed compatible dependencies (`expo install`) |
| D5 | Real-device build path | **Approved:** local-first, install on demand. Expo Go on a physical phone for the first previews; install Xcode / Android SDK only when a task needs them; EAS cloud builds only after a cost check and separate approval |
| D6 | Device matrix (N12/O13) | **Pending Mama.** Proposal: Expo minimums plus 1 low-end Android (≤3 GB RAM) + 1 iPhone. Does not block backend work (T01, T02, T04–T06); must be answered before T03 device acceptance |
| D7 | NFR targets N01–N20 (T27) | **Approved as provisional engineering acceptance criteria.** Production readiness needs measured evidence |
| D8 | Poetry replaces uv for Python projects | **Approved by Sathvik (17 Dec 2026).** Per service: `pyproject.toml`, committed `poetry.lock`, own virtual environment, dependencies and tests; lock verified in CI; Poetry installed and verified in T01 without touching system Python; pip-audit dev dependency, scanning verified once services exist |

Question for Mama (Hinglish): "Mama, aapke clients ke paas kaunse phones hain — Android ya iPhone? Sabse purana/sasta phone kaunsa hai jo log use karte hain? Kya network kabhi kabhi jaata hai?"
