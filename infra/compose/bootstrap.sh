#!/bin/sh
set -eu
for role in postgres_admin core_app core_migrator auth_app auth_migrator aisync_app aisync_migrator; do
    test -s "/run/secrets/$role" || { echo "Missing or empty secret for $role" >&2; exit 1; }
done
PGPASSWORD=$(cat /run/secrets/postgres_admin)
export PGPASSWORD
# Provision only this project's local database. A failed transaction is safe to retry.
{
cat <<'SQL'
BEGIN;
REVOKE ALL ON DATABASE :"DBNAME" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
SQL
for service in core auth aisync; do
    schema=${service}
    if [ "${service}" = "auth" ]; then schema=authsvc; fi
    for kind in app migrator; do
        role=${service}_${kind}
        cat <<SQL
\set password \`cat /run/secrets/${role}\`
SELECT format('CREATE ROLE %I', '${role}') WHERE NOT EXISTS
    (SELECT FROM pg_roles WHERE rolname = '${role}') \gexec
ALTER ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'password';
GRANT CONNECT ON DATABASE :"DBNAME" TO ${role};
ALTER ROLE ${role} IN DATABASE :"DBNAME" SET search_path TO ${schema};
SQL
    done
    cat <<SQL
CREATE SCHEMA IF NOT EXISTS ${schema} AUTHORIZATION ${service}_migrator;
ALTER SCHEMA ${schema} OWNER TO ${service}_migrator;
GRANT USAGE ON SCHEMA ${schema} TO ${service}_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ${service}_migrator IN SCHEMA ${schema}
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${service}_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ${service}_migrator IN SCHEMA ${schema}
    GRANT USAGE, SELECT ON SEQUENCES TO ${service}_app;
SQL
done
echo 'COMMIT;'
} | psql -X -v ON_ERROR_STOP=1
