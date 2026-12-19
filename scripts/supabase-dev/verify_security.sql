-- Read-only security verification queries for SB1 (run after bootstrap & migrations).
-- Expected:
--   1. Supabase roles (anon, authenticated, service_role) have has_usage = false
--      on core, authsvc, and aisync.
--   2. Our 6 roles are all LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS.

SELECT
    r.rolname AS role_name,
    s.nspname AS schema_name,
    has_schema_privilege(r.rolname, s.nspname, 'USAGE') AS has_usage
FROM pg_roles r
CROSS JOIN pg_namespace s
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
  AND s.nspname IN ('core', 'authsvc', 'aisync')
ORDER BY r.rolname, s.nspname;

SELECT
    rolname,
    rolcanlogin,
    rolsuper,
    rolcreatedb,
    rolcreaterole,
    rolbypassrls
FROM pg_roles
WHERE rolname IN (
    'core_app', 'core_migrator',
    'auth_app', 'auth_migrator',
    'aisync_app', 'aisync_migrator'
)
ORDER BY rolname;
