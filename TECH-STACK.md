# V1 technology stack
Selection is a design lock. Exact versions, support status and licence notes: [docs/VERSION-PINS.md](docs/VERSION-PINS.md) (revision 2, awaiting approval).
| Layer | Selected | Why |
|---|---|---|
| Mobile | React Native + Expo + TypeScript, Expo Router; TanStack Query candidate; SQLite for bounded cache, SecureStore for tokens | Native UI, shared Android/iOS |
| Web | React + TypeScript (Vite candidate) | Shared APIs and report metadata |
| Desktop | C#/.NET WPF (confirm developer runtime) | Local ERP SQL Server authority |
| Core | Django 6.1.4 (approved D1; 5.2 LTS verified fallback; 6.2 LTS future) + DRF; verifies auth-service access tokens with PyJWT (EdDSA public key); **no Simple JWT, no token issuing** | Business logic, reporting, ORM/DB, RBAC and object permissions, tenant isolation, admin, business validation/transactions/audit; owns the user directory (identity projection) |
| Auth | FastAPI auth service `services/auth` (D9 approved; own container and limits) + PyJWT/cryptography (Ed25519) | Sole JWT issuer: login via ERP verifier, access/refresh tokens, rotation and reuse detection, device sessions, revocation, 15-min idle, global invalidation, auth rate limiting and audit ([AUTH-ARCHITECTURE](docs/AUTH-ARCHITECTURE.md), ADR-37) |
| Specialized | FastAPI + Pydantic (`services/ai-sync`) | Approved AI, asynchronous and specialized sync workloads with separate resource limits from auth; no second identity system, no direct writes to Django-owned tables. Integrates with Django only through versioned authenticated HTTP contracts and background jobs |
| Database | PostgreSQL 17 baseline; local PostgreSQL dev; Azure PostgreSQL Flexible Server primary (one shared engine, tenant isolation; ADR-38/39); SQLite device cache; SQL Server ERP (authoritative business records). **No MySQL in V1** | Portable relational storage and bounded client cache |
| Data access | Django ORM, psycopg, SQLAlchemy only where required | Stable DTOs and transaction ownership |
| Cache/broker | Redis-protocol service as two separate instances: cache (evictable) and broker (no eviction). **Valkey 9.2 approved, final (DECISIONS #52)** pending the T01 Celery check; Redis 8 only after a licence review. PostgreSQL durable job ledger | Prevent cache eviction losing jobs |
| Workers | Celery for export, apply, AI document and reconciliation jobs | Bounded concurrency |
| Sync | .NET Worker, transactional outbox plus Change Tracking for eligible masters | Outbound secure delivery, idempotency |
| Runtime AI | Sarvam Saaras V4 candidate; Gemini 3.5 Flash-Lite candidate; Gemini Flash fallback; hosted Whisper/independent vetted model fallback; optional OCR | Benchmark before provider lock |
| Orchestration | Typed Python tools; LangGraph for stateful workflows, LangChain adapters only useful; Langfuse traces sanitized, no heavy same-VM stack | Deterministic control and observability |
| Excel/PDF | OpenPyXL or XlsxWriter; PDF renderer chosen after parity tests; native/system print | Professional outputs |
| Hosting | Linux VM Docker Compose, Nginx TLS, managed PG, Blob, company DNS | Cost-constrained pilot |
| Testing | Pytest, JS unit/integration, mobile end-to-end tool selected M0, k6/Locust, pgbench | Evidence gates |
| Python tooling | Poetry 2.x: `pyproject.toml` + `poetry.lock`, one independent environment per service (Django, FastAPI), Python 3.13, system Python never modified | Reproducible, isolated environments |
| Node.js | Node 24 LTS as development/build tooling for Expo, Metro, bun and tests — **not** an ERP backend | Expo and web tooling need it; no business logic runs on Node |
| Dev | Git, CI, local Compose, Claude Code plus optional review agents | Small traceable changes |
No SQLGlot; no runtime T-SQL translation. No unreviewed tool/version adoption. Verify security support and licence terms, particularly Redis/Docker Desktop and store distribution.


## Mobile production-specific providers and tools
| Layer | Selected candidate / implementation |
|---|---|
| Native builds | Expo development builds, EAS Build/Submit/Update; Xcode/Android Studio and real devices; verify fees/versions |
| Automated tests | Jest + React Native Testing Library, Maestro, Pytest, xUnit, Playwright, k6/Locust, pgbench |
| CI/CD | GitHub Actions private repo, protected approvals, immutable Docker image registry (Azure ACR or reviewed alternative, quote); signed EAS profiles |
| Security | Gitleaks, Trivy, pip-audit/npm audit, Semgrep/Bandit, OWASP ZAP on approved staging, MobSF/MASVS human review |
| Metrics | Azure Monitor/Application Insights + OpenTelemetry, Sentry RN (redacted), external uptime probe, Langfuse restricted traces |
| Recovery | Native Azure PG PITR + independent encrypted pg_dump/Blob; tested restore, Git/infra backups |
| Domain | Hostinger registrar; isolutionsaiii.com primary, isolutionsaiii.in redirect-only; Nginx HTTPS; corporate mail not configured |
| Compliance | Data inventory/retention/consent, vendor terms/DPA, privacy request path; Apple/Google review gates |
Specific versions at M0, verify compatible Expo SDK/OS and provider costs and terms; no heavy observability stack on small VM. See related docs.

### M1 local backend networking

The full development stack has a single non-root Nginx entry point bound to
loopback. Nginx joins ingress and the private Compose network. The three APIs,
worker, PostgreSQL and Valkey instances use only the private network.
[Decision 46](docs/DECISIONS.md) covers the development boundary.
A physical phone running Expo Go will need an explicitly enabled development-only
LAN configuration in T03. Database and Valkey isolation still applies. Real AI
provider calls in M6 will need controlled outbound access. The mock service
uses only the private network today.
