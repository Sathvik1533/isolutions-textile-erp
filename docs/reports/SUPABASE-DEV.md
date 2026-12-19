# SB1: Supabase Shared Development PostgreSQL Report

Status: **Setup & security checks verified on Supabase; phone runtime checks (`D1`/`D5`/`D6`) `NOT RUN` (device unplugged).**
Scope: **Development database ONLY — synthetic data only.** Production stays Azure PostgreSQL + Azure VM. Supabase Auth, Data API, Storage, and Edge Functions are **not** used.

## 1. Project & PostgreSQL facts (Step 1)
- **Organization:** `Textile-ERP` (`rxbmvrfnyyiqicdxajcw`), plan: **`free`** (`tier_free`)
- **Project:** `Sathvik1533's Project` (`dkszezxfauafnuehaxnc`), status: **`ACTIVE_HEALTHY`**
- **Region:** **`ap-northeast-1`** *(Tokyo — Dashboard defaulted to Asia-Pacific rather than Mumbai `ap-south-1`)*
- **PostgreSQL:** `server_version = 17.12` (`17.12.0.010`), **`max_connections = 60`**
- **Connection path:** Supavisor Session Pooler (`aws-1-ap-northeast-1.pooler.supabase.com:5432`, `sslmode=require`). Direct host `db.dkszezxfauafnuehaxnc.supabase.co` did not resolve on the Mac (IPv6-only). Transaction pooler port `6543` is refused by `scripts/supabase-dev/bootstrap.sh`.
- **`postgres` role attributes:**
  - `rolsuper = false`
  - `rolbypassrls = true`
  - `rolcreaterole = true`
  - `rolcreatedb = true`
  - `rolcanlogin = true`
- **`CREATE DATABASE probe_db` test:** **ALLOWED** (`CREATE DATABASE probe_db;` -> `DROP DATABASE probe_db;` succeeded). Per-tenant databases `tenant_site_a` and `tenant_site_b` (#53 / T06.2) were provisioned and migrated cleanly.
- **Database sizes (well under 400 MB / 500 MB free quota):**
  - `postgres`: `11 MB` (`11,663,027` bytes)
  - `tenant_site_a`: `8,406 kB` (`8,607,411` bytes)
  - `tenant_site_b`: `8,406 kB` (`8,607,411` bytes)
  - Total: **~28 MB**

## 2. Bootstrap & role/schema isolation (Step 2)
Ran `scripts/supabase-dev/bootstrap.sh` (creates schemas `core`, `authsvc`, `aisync` and non-superuser/non-bypassrls roles `*_app` / `*_migrator` without database-wide `REVOKE`s on `public`), then verified with `scripts/supabase-dev/verify_security.sql`:

- **`anon`, `authenticated`, `service_role` schema `USAGE` privilege (`has_usage`):** **`f` across all 9 `(role, schema)` pairs** (`aisync`, `authsvc`, `core`). None of the three schemas are in the Data API exposed schemas list.
- **Created roles (`pg_roles`):** `aisync_app`, `aisync_migrator`, `auth_app`, `auth_migrator`, `core_app`, `core_migrator` — all 6 have `rolcanlogin = t`, `rolsuper = f`, `rolcreatedb = f`, `rolcreaterole = f`, `rolbypassrls = f`.

## 3. Migrations & CX5 pool sizing (Step 3)
- **`core` (`core_migrator`):** `python manage.py migrate --noinput` applied `identity.0001..0003` and `orgctx.0001..0004`; `manage.py migrate_tenants` migrated `site-a` (`tenant_site_a`) and `site-b` (`tenant_site_b`) cleanly.
- **`auth` (`auth_migrator`):** `alembic upgrade head` applied `0001_initial` in schema `authsvc`.
- **`ai-sync` (`aisync_migrator`):** `alembic upgrade head` skipped — `services/ai-sync/` has no Alembic migration directory yet (`schema aisync` created and ready).
- **CX5 pool sizing (`services/core/core/tenancy.py:47-54`):**
  - Formula: `per_worker = min(CEILING=32, max_connections - PROVIDER_RESERVED=15 - APP_RESERVED=3) // workers`
  - With Supabase `max_connections = 60` and `workers = 1`: `min(32, 60 - 15 - 3) // 1 = 32` max tenant pool connections per worker (`16` per worker at `workers = 2`), plus control-plane `DB_POOL` (`min_size = 1`, `max_size = 4`).

## 4. Synthetic seeds (Step 4)
- `seed_t04_synthetic` (`core_migrator`): **Seeded** (`6` users, `2` tenants).
- `seed_t05_synthetic` (`core_migrator`): **Seeded** (`site-a` + `site-b` companies, branches, outlets, financial years, context grants, user epochs).
- T02 1M-row seed: **Skipped** — no T02 management command accepting `<= 50,000` rows exists under `services/core/core/*/management/commands/`.

## 5. Security checks on Supabase (Step 5)

### (a) Tenant isolation & RLS as non-superuser `tenant_site_a_app`
```sql
BEGIN;
SELECT count(*) AS company_rows_with_unset_tenant FROM orgctx_company;
-- -> 0
SET LOCAL app.tenant_id = '11111111-1111-4111-8111-111111111111';
SELECT count(*) AS company_rows_with_tenant_a FROM orgctx_company;
-- -> 3 (CBE-MILLS, ERODE-WEAVES, SURAT-TEX)
COMMIT;
```

### (b) Live grant `DELETE` -> `orgctx_userepoch.epoch` auto-rises, then restored
```sql
BEGIN;
SELECT user_id, epoch AS epoch_before FROM orgctx_userepoch WHERE user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
-- -> epoch_before = 3
SET LOCAL app.tenant_id = '11111111-1111-4111-8111-111111111111';
DELETE FROM orgctx_contextgrant
WHERE user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'
  AND company_id = (SELECT id FROM orgctx_company WHERE code = 'SURAT-TEX');
-- -> DELETE 1
SELECT user_id, epoch AS epoch_after_delete FROM orgctx_userepoch WHERE user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
-- -> epoch_after_delete = 4
COMMIT;
```
Restored via `python manage.py seed_t05_synthetic` -> `restored_u4_grants = 3`.

### (c) `TRUNCATE`
Not run on the shared Supabase database (covered by CI).

## 6. Phone checks against Supabase (Step 6)
- **`D1` login, `D5` no access, `D6` live revoke + Home Refresh against Supabase:** **`NOT RUN`** (`adb devices -l` was empty; Vivo V60E unplugged).

## 7. Table inventory (Step 7)

| Database | Schema | Table | Purpose | Rows | Status |
|---|---|---|---|---:|---|
| `postgres` | `authsvc` | `alembic_version` | Auth Alembic migration state | 1 | Permanent infra |
| `postgres` | `authsvc` | `audit_event` | Append-only auth audit log | 0 | Permanent infra |
| `postgres` | `authsvc` | `device_session` | Active/revoked device sessions | 0 | Permanent infra |
| `postgres` | `authsvc` | `pending_cache_invalidation` | Outbox for Valkey session invalidation | 0 | Permanent infra |
| `postgres` | `authsvc` | `refresh_token` | Hashed refresh token rotation chain | 0 | Permanent infra |
| `postgres` | `core` | `django_migrations` | Control-plane Django migration state | 7 | Permanent infra |
| `postgres` | `core` | `identity_tenant` | Tenant registry & routing (`site-a`, `site-b`) | 2 | Synthetic test rows |
| `postgres` | `core` | `identity_identityuser` | Synthetic ERP user identities (`U1`–`U5`, `U9`) | 6 | Synthetic test rows |
| `postgres` | `core` | `identity_membership` | User-to-tenant memberships | 6 | Synthetic test rows |
| `postgres` | `core` | `identity_grant` | Permission grants | 0 | Permanent infra |
| `postgres` | `core` | `identity_identityoutbox` | Identity outbox events | 0 | Permanent infra |
| `postgres` | `core` | `identity_processedevent` | Idempotent event log | 0 | Permanent infra |
| `tenant_site_a` | `public` | `orgctx_company` | Companies in `site-a` (`CBE-MILLS`, `ERODE-WEAVES`, `SURAT-TEX`) | 3 | **PROVISIONAL synthetic** (replace at ERP mapping) |
| `tenant_site_a` | `public` | `orgctx_branch` | Branches in `site-a` | 4 | **PROVISIONAL synthetic** (replace at ERP mapping) |
| `tenant_site_a` | `public` | `orgctx_outlet` | Outlets in `site-a` | 5 | **PROVISIONAL synthetic** (replace at ERP mapping) |
| `tenant_site_a` | `public` | `orgctx_financialyear` | Financial years in `site-a` | 6 | **PROVISIONAL synthetic** (replace at ERP mapping) |
| `tenant_site_a` | `public` | `orgctx_contextgrant` | User-to-company/branch/outlet grants (`site-a`) | 5 | **PROVISIONAL synthetic** (replace at ERP mapping) |
| `tenant_site_a` | `public` | `orgctx_contextselection` | Persisted context selections (`site-a`) | 0 | **PROVISIONAL synthetic** (replace at ERP mapping) |
| `tenant_site_a` | `public` | `orgctx_userepoch` | Per-user permission epochs (`site-a`) | 3 | Permanent tenant infra |
| `tenant_site_b` | `public` | `orgctx_company`..`orgctx_userepoch` | Same 7 tables for `site-b` (`ORG-B-CO`) | 1/1/1/2/1/0/1 | **PROVISIONAL synthetic** (replace at ERP mapping) |

*(Tables marked **PROVISIONAL synthetic** will be replaced/mapped when the real Desktop ERP schema arrives in M4 / T12.)*

## 8. For Sathvik (Dashboard & MCP status)
- **View tables:** **Dashboard → Table Editor → schema dropdown: `core`, `authsvc`, `aisync`**.
- **View schema diagram:** **Database → Schema Visualizer**.
- **MCP status:** `~/.gemini/config/mcp_config.json` is pinned to `project_ref=dkszezxfauafnuehaxnc&read_only=true`. Before any real ERP data enters Supabase, keep the MCP read-only or remove it.
