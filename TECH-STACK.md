# V1 technology stack
Selection is a design lock; version pinning occurs at M0 compatibility review.
| Layer | Selected | Why |
|---|---|---|
| Mobile | React Native + Expo + TypeScript, Expo Router; TanStack Query candidate; SQLite for bounded cache, SecureStore for tokens | Native UI, shared Android/iOS |
| Web | React + TypeScript (Vite candidate) | Shared APIs and report metadata |
| Desktop | C#/.NET WPF (confirm developer runtime) | Local ERP SQL Server authority |
| Core | Django + DRF; Simple JWT plus revocable session store | One auth/permissions/reporting/billing authority |
| Specialized | FastAPI + Pydantic | Sync ingress and AI orchestration; no second identity system |
| Database | Local PostgreSQL dev; Azure PostgreSQL Flexible Server primary; SQLite device cache; SQL Server ERP | Portable relational storage and bounded client cache |
| Data access | Django ORM, psycopg, SQLAlchemy only where required | Stable DTOs and transaction ownership |
| Cache/broker | Separate Redis logical services or instances, cache evictable, broker no eviction; PostgreSQL durable job ledger | Prevent cache eviction losing jobs |
| Workers | Celery for export, apply, AI document and reconciliation jobs | Bounded concurrency |
| Sync | .NET Worker, transactional outbox plus Change Tracking for eligible masters | Outbound secure delivery, idempotency |
| Runtime AI | Sarvam Saaras V4 candidate; Gemini 3.5 Flash-Lite candidate; Gemini Flash fallback; hosted Whisper/independent vetted model fallback; optional OCR | Benchmark before provider lock |
| Orchestration | Typed Python tools; LangGraph for stateful workflows, LangChain adapters only useful; Langfuse traces sanitized, no heavy same-VM stack | Deterministic control and observability |
| Excel/PDF | OpenPyXL or XlsxWriter; PDF renderer chosen after parity tests; native/system print | Professional outputs |
| Hosting | Linux VM Docker Compose, Nginx TLS, managed PG, Blob, company DNS | Cost-constrained pilot |
| Testing | Pytest, JS unit/integration, mobile end-to-end tool selected M0, k6/Locust, pgbench | Evidence gates |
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
