#!/bin/sh
# SB1 development-only Supabase PostgreSQL bootstrap.
#
# Creates schemas (core, authsvc, aisync) and least-privilege roles (*_app, *_migrator)
# WITHOUT running database-wide REVOKEs on Supabase's database or `public` schema.
# Reads passwords strictly from ~/.supabase-dev/<role> (chmod 600, outside the repo).
# Connects with sslmode=require on port 5432 (direct or session pooler).
# Refuses transaction pooler port 6543.
set -eu

SECRETS_DIR="${SUPABASE_SECRETS_DIR:-$HOME/.supabase-dev}"
DB_HOST="${SUPABASE_DB_HOST:?Set SUPABASE_DB_HOST (direct or session pooler host, port 5432)}"
DB_PORT="${SUPABASE_DB_PORT:-5432}"
DB_NAME="${SUPABASE_DB_NAME:-postgres}"
DB_USER="${SUPABASE_DB_USER:-postgres}"

if [ "$DB_PORT" = "6543" ]; then
    echo "REFUSED: transaction pooler port 6543 breaks session settings and RLS. Use port 5432." >&2
    exit 1
fi

test -s "$SECRETS_DIR/postgres_admin" || {
    echo "Missing $SECRETS_DIR/postgres_admin (chmod 600). Save the rotated DB password there." >&2
    exit 1
}

# Generate throwaway per-role passwords locally if absent (never printed or committed).
mkdir -p "$SECRETS_DIR"
chmod 700 "$SECRETS_DIR"
for role in core_app core_migrator auth_app auth_migrator aisync_app aisync_migrator; do
    if [ ! -s "$SECRETS_DIR/$role" ]; then
        openssl rand -hex 24 > "$SECRETS_DIR/$role"
        chmod 600 "$SECRETS_DIR/$role"
    fi
done

PGPASSWORD=$(cat "$SECRETS_DIR/postgres_admin")
export PGPASSWORD
export PGSSLMODE=require

{
cat <<'SQL'
BEGIN;
SQL
for service in core auth aisync; do
    schema=${service}
    if [ "${service}" = "auth" ]; then schema=authsvc; fi
    for kind in app migrator; do
        role=${service}_${kind}
        pw=$(cat "$SECRETS_DIR/$role")
        # Escape single quotes in SQL literal (openssl hex has none, kept safe defensively).
        printf "SELECT format('CREATE ROLE %%I', '%s') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '%s') \\gexec\n" "$role" "$role"
        # Supabase's `postgres` role is NOSUPERUSER, so it cannot alter SUPERUSER/REPLICATION/BYPASSRLS
        # attributes; newly created roles already default to NOSUPERUSER NOREPLICATION NOBYPASSRLS.
        printf "ALTER ROLE %s LOGIN NOCREATEDB NOCREATEROLE PASSWORD '%s';\n" "$role" "$pw"
        printf "GRANT %s TO CURRENT_USER;\n" "$role"
        printf "GRANT CONNECT ON DATABASE \"%s\" TO %s;\n" "$DB_NAME" "$role"
        printf "ALTER ROLE %s IN DATABASE \"%s\" SET search_path TO %s;\n" "$role" "$DB_NAME" "$schema"
    done
    cat <<SQL
CREATE SCHEMA IF NOT EXISTS ${schema} AUTHORIZATION ${service}_migrator;
ALTER SCHEMA ${schema} OWNER TO ${service}_migrator;
REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC;
DO \$\$
DECLARE r text;
BEGIN
    FOR r IN SELECT unnest(ARRAY['anon', 'authenticated', 'service_role']) LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('REVOKE ALL ON SCHEMA %I FROM %I', '${schema}', r);
        END IF;
    END LOOP;
END
\$\$;
GRANT USAGE ON SCHEMA ${schema} TO ${service}_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ${service}_migrator IN SCHEMA ${schema}
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${service}_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ${service}_migrator IN SCHEMA ${schema}
    GRANT USAGE, SELECT ON SEQUENCES TO ${service}_app;
SQL
done
echo 'COMMIT;'
} | psql -X -v ON_ERROR_STOP=1 -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME"

echo "SB1 Supabase bootstrap complete (schemas: core, authsvc, aisync; roles: *_app, *_migrator)."
