"""Local-only logical backup and isolated restore drill using Docker PostgreSQL 17.11."""

import argparse
import hashlib
import json
import os
import re
import secrets
import selectors
import shutil
import subprocess
import tempfile
import time
from contextlib import contextmanager, suppress
from pathlib import Path
from typing import Any, TextIO, cast

IMAGE = "postgres:17.11@sha256:ff87138949ad9a46f32ff23bd6852b52ce024a13dffe9b4087be98292cdd3b4f"


class Refused(RuntimeError):
    pass


def require_local():
    if os.environ.get("APP_ENV") not in {"local", "ci"}:
        raise Refused("APP_ENV must be local or ci")
    if not os.environ.get("DOCKER_HOST", "unix://").startswith("unix://"):
        raise Refused("Only a local Docker socket is permitted")


def require_local_docker():
    require_local()
    endpoint = (
        docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
        .decode()
        .strip()
    )
    if not endpoint.startswith("unix://"):
        raise Refused("Docker context must use a local Unix socket")


def container_name(value):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", value):
        raise Refused("Invalid container name")
    return value


def require_empty(table_count, allow_nonempty):
    if table_count and not allow_nonempty:
        raise Refused("Destination is non-empty; explicit --allow-nonempty is required")


@contextmanager
def archive_lock(target):
    lock = target.with_name(target.name + ".lock")
    try:
        fd = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        raise Refused("A backup already owns this destination lock") from None
    try:
        os.close(fd)
        if target.exists():
            raise Refused("Backup destination already exists")
        yield
    finally:
        lock.unlink()


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def validate_archive(root):
    try:
        manifest_file = root / "manifest.json"
        if manifest_file.is_symlink() or manifest_file.stat().st_size > 1024 * 1024:
            raise Refused("Archive manifest exceeds the local drill limit")
        manifest = json.loads(manifest_file.read_text())
        if manifest["version"] != 1 or set(manifest["files"]) != {
            "database.dump",
            "roles.sql",
        }:
            raise Refused("Unrecognized archive manifest")
        for name, expected in manifest["files"].items():
            file = root / name
            if file.is_symlink() or digest(file) != expected:
                raise Refused("Archive integrity check failed")
        return manifest
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise Refused("Archive manifest is missing or malformed") from None


def docker(*args, input_data=None, timeout=180):
    result = subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
        ["docker", *args],  # noqa: S607  Operator's local Docker CLI.
        input=input_data,
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if result.returncode:
        raise Refused(f"Docker {args[0]} failed with exit {result.returncode}")
    return result.stdout


def exec_sql(container, statement):
    # Local socket inside the isolated container.
    data = docker(
        "exec",
        "-i",
        container,
        "psql",
        "-XqAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        "-d",
        database_name(container),
        input_data=statement.encode(),
    )
    return json.loads(data)


def database_name(container):
    info = json.loads(docker("inspect", container))[0]
    env = dict(entry.split("=", 1) for entry in info["Config"]["Env"] if "=" in entry)
    name = env.get("POSTGRES_DB", "postgres")
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}", name):
        raise Refused("Unexpected database name")
    return name


def verify_source(container):
    require_local()
    container_name(container)
    endpoint = (
        docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
        .decode()
        .strip()
    )
    if not endpoint.startswith("unix://"):
        raise Refused("Docker context must use a local Unix socket")
    info = json.loads(docker("inspect", container))[0]
    labels = info["Config"].get("Labels") or {}
    compose = (
        labels.get("com.docker.compose.project") == "isolutions"
        and labels.get("com.docker.compose.service") == "postgres"
    )
    if not compose and labels.get("isolutions.cx3.fixture") != "true":
        raise Refused(
            "Source must be this project's PostgreSQL or an explicitly labelled CX3 fixture"
        )
    if (
        exec_sql(
            container, "SELECT to_json(current_setting('server_version_num')::int)"
        )
        != 170011
    ):
        raise Refused("PostgreSQL 17.11 is required")


class Snapshot:
    """Keep the exported source snapshot alive while pg_dump reads it."""

    def __init__(self, container, *, local_socket=False):
        self.process = subprocess.Popen(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
            [  # noqa: S607  Operator's local Docker CLI.
                "docker",
                "exec",
                "-i",
                container,
                "sh",
                "-ec",
                'export PGPASSWORD="$(cat /run/secrets/postgres_admin)"; export PGCONNECT_TIMEOUT=2; '
                'exec psql -h "$1" -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$POSTGRES_DB"',
                "sh",
                "/var/run/postgresql" if local_socket else "127.0.0.1",
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            bufsize=1,
        )
        self.writer = cast(TextIO, self.process.stdin)
        self.reader = cast(TextIO, self.process.stdout)
        self.selector = selectors.DefaultSelector()
        self.selector.register(self.reader, selectors.EVENT_READ)
        self.writer.write(
            "SET timezone='UTC'; SET statement_timeout='60s'; SET idle_in_transaction_session_timeout='120s'; "
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n"
        )
        self.writer.flush()

    def query(self, statement):
        framed = (
            "SELECT encode(convert_to(q.value::text,'UTF8'),'hex') FROM ("  # noqa: S608  Internal SQL; catalog names validated and identifiers quoted.
            + statement
            + ") q(value)"
        )
        self.writer.write(framed + ";\n")
        self.writer.flush()
        deadline = time.monotonic() + 75
        buffer = bytearray()
        while b"\n" not in buffer:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not self.selector.select(timeout=remaining):
                raise Refused("Snapshot query timed out")
            chunk = os.read(self.reader.fileno(), 65536)
            if not chunk:
                raise Refused("Snapshot query failed or database became unavailable")
            buffer.extend(chunk)
            if len(buffer) > 2 * 1024 * 1024:
                raise Refused("Snapshot metadata exceeds the local drill limit")
        try:
            return json.loads(bytes.fromhex(buffer.decode().strip()))
        except ValueError:
            raise Refused("Malformed snapshot response") from None

    def close(self):
        self.selector.close()
        try:
            with suppress(BrokenPipeError):
                self.writer.close()
            self.process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait(timeout=3)
        self.reader.close()


def quoted(value):
    return '"' + value.replace('"', '""') + '"'


def fingerprint(snapshot):
    tables = snapshot.query("""
        SELECT coalesce(json_agg(json_build_array(table_schema,table_name) ORDER BY table_schema,table_name),'[]')
        FROM information_schema.tables
        WHERE table_type='BASE TABLE' AND table_schema IN ('core','authsvc','aisync','temp_synthetic')
    """)
    result: dict[str, Any] = {"tables": {}}
    for schema, table in tables:
        if not all(
            re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}", name)
            for name in (schema, table)
        ):
            raise Refused("Unexpected catalog identifier in the synthetic fixture")
        identifier = quoted(schema) + "." + quoted(table)
        has_tenant = snapshot.query(
            "SELECT to_json(count(*)>0) FROM information_schema.columns "  # noqa: S608  Internal SQL; catalog names validated and identifiers quoted.
            "WHERE table_schema='"
            + schema
            + "' AND table_name='"
            + table.replace("'", "''")
            + "' AND column_name='tenant_id'"
        )
        partition = "tenant_id::text" if has_tenant else "'_global'::text"
        result["tables"][schema + "." + table] = snapshot.query(f"""
            SELECT coalesce(json_agg(x ORDER BY tenant),'[]') FROM (
              SELECT {partition} AS tenant, count(*) AS rows,
                sum(('x'||substr(md5(to_jsonb(t)::text),1,16))::bit(64)::bigint::numeric)::text AS checksum_low,
                sum(('x'||substr(md5(to_jsonb(t)::text),17,16))::bit(64)::bigint::numeric)::text AS checksum_high
              FROM {identifier} t GROUP BY 1
            ) x
        """)  # noqa: S608  Catalog identifiers are validated and quoted.
    result["columns"] = snapshot.query("""
        SELECT coalesce(json_agg(x ORDER BY table_schema,table_name,ordinal_position),'[]')
        FROM (SELECT table_schema,table_name,column_name,ordinal_position,data_type,is_nullable,column_default
              FROM information_schema.columns WHERE table_schema IN ('core','authsvc','aisync','temp_synthetic')) x
    """)
    result["grants"] = snapshot.query("""
        SELECT coalesce(json_agg(x ORDER BY table_schema,table_name,grantee,privilege_type),'[]')
        FROM (SELECT table_schema,table_name,grantee,privilege_type FROM information_schema.role_table_grants
              WHERE table_schema IN ('core','authsvc','aisync','temp_synthetic')) x
    """)
    result["roles"] = snapshot.query("""
        SELECT coalesce(json_agg(x ORDER BY rolname),'[]') FROM (
          SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,
                 rolbypassrls,rolconnlimit,rolvaliduntil,md5(coalesce(rolpassword,'')) AS password_digest
          FROM pg_authid WHERE rolname !~ '^pg_'
        ) x
    """)
    result["database_owner"] = snapshot.query(
        "SELECT to_json(pg_get_userbyid(datdba)) FROM pg_database WHERE datname=current_database()"
    )
    result["database_acl"] = snapshot.query("""
        SELECT json_agg(x ORDER BY role_name,privilege_type,is_grantable) FROM (
          SELECT coalesce(r.rolname,'PUBLIC') AS role_name,a.grantee=0 AS is_public,a.privilege_type,a.is_grantable
          FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
          LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE d.datname=current_database()
        ) x
    """)
    result["role_settings"] = snapshot.query("""
        SELECT coalesce(json_agg(x ORDER BY role_name),'[]') FROM (
          SELECT coalesce(r.rolname,'') AS role_name,s.setconfig
          FROM pg_db_role_setting s LEFT JOIN pg_roles r ON r.oid=s.setrole
          JOIN pg_database d ON d.oid=s.setdatabase WHERE d.datname=current_database()
        ) x
    """)
    result["sequences"] = snapshot.query("""
        SELECT coalesce(json_agg(x ORDER BY schemaname,sequencename),'[]') FROM (
          SELECT schemaname,sequencename,start_value,min_value,max_value,increment_by,cycle,cache_size,last_value
          FROM pg_sequences WHERE schemaname IN ('core','authsvc','aisync','temp_synthetic')
        ) x
    """)
    result["claim_permissions"] = snapshot.query("""
        SELECT json_build_array(
          has_table_privilege('aisync_app','aisync.idempotency_claims','SELECT'),
          has_table_privilege('aisync_app','aisync.idempotency_claims','INSERT'),
          has_table_privilege('aisync_app','aisync.idempotency_claims','UPDATE'),
          has_table_privilege('aisync_app','aisync.idempotency_claims','DELETE'),
          has_table_privilege('aisync_app','aisync.idempotency_claims','TRUNCATE'))
    """)
    if result["claim_permissions"] != [True, True, False, False, False]:
        raise Refused(
            "Claims table permissions do not match the approved runtime boundary"
        )
    result["fixture"] = snapshot.query("""
        SELECT json_build_array(count(*),sum(quantity)::text) FROM temp_synthetic.temp_piece
        WHERE tenant_id='ten_syn_0001' AND lot_code='00534'
    """)
    pieces = result["tables"].get("temp_synthetic.temp_piece", [])
    if (
        len(pieces) != 10
        or sum(row["rows"] for row in pieces) != 1000000
        or result["fixture"] != [5, "534.25"]
    ):
        raise Refused("Expected the approved 1M-row, ten-tenant synthetic fixture")
    return result


def restore_metadata(container, manifest):
    db = quoted(manifest["database"])
    expected = manifest["expected"]
    statements = [
        "SET standard_conforming_strings=on",
        f"ALTER DATABASE {db} OWNER TO {quoted(expected['database_owner'])}",
        f"REVOKE ALL ON DATABASE {db} FROM PUBLIC",
    ]
    for grant in expected["database_acl"]:
        privilege = grant["privilege_type"]
        if privilege not in {"CONNECT", "CREATE", "TEMPORARY"}:
            raise Refused("Unknown database privilege")
        role = "PUBLIC" if grant["is_public"] else quoted(grant["role_name"])
        option = " WITH GRANT OPTION" if grant["is_grantable"] else ""
        statements.append(f"GRANT {privilege} ON DATABASE {db} TO {role}{option}")
    for role in expected["role_settings"]:
        for setting in role["setconfig"]:
            key, value = setting.split("=", 1)
            literal = "'" + value.replace("'", "''") + "'"
            if role["role_name"]:
                statements.append(
                    f"ALTER ROLE {quoted(role['role_name'])} IN DATABASE {db} SET {quoted(key)} TO {literal}"
                )
            else:
                statements.append(f"ALTER DATABASE {db} SET {quoted(key)} TO {literal}")
    docker(
        "exec",
        "-i",
        container,
        "psql",
        "-Xq",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        "-d",
        manifest["database"],
        input_data=(";\n".join(statements) + ";\n").encode(),
    )


def backup(container, destination):
    verify_source(container)
    destination = destination.absolute()
    with archive_lock(destination):
        temporary = Path(
            tempfile.mkdtemp(prefix=".cx3-partial-", dir=destination.parent)
        )
        snapshot = None
        started = time.perf_counter()
        try:
            snapshot = Snapshot(container)
            token = snapshot.query("SELECT to_json(pg_export_snapshot())")
            expected = fingerprint(snapshot)
            for name, command in (
                (
                    "database.dump",
                    [
                        "pg_dump",
                        "-Fc",
                        "--snapshot=" + token,
                        "-d",
                        database_name(container),
                    ],
                ),
                ("roles.sql", ["pg_dumpall", "--roles-only"]),
            ):
                with (temporary / name).open("xb") as stream:
                    os.chmod(temporary / name, 0o600)
                    proc = subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
                        [  # noqa: S607  Operator's local Docker CLI.
                            "docker",
                            "exec",
                            container,
                            "sh",
                            "-ec",
                            'export PGPASSWORD="$(cat /run/secrets/postgres_admin)"; export PGCONNECT_TIMEOUT=2; '
                            'exec "$@" -h 127.0.0.1 -U postgres',
                            "sh",
                            *command,
                        ],
                        stdout=stream,
                        stderr=subprocess.DEVNULL,
                        timeout=180,
                        check=False,
                    )
                    if proc.returncode:
                        raise Refused("Dump failed; partial archive removed")
            manifest = {
                "version": 1,
                "database": database_name(container),
                "expected": expected,
                "files": {
                    name: digest(temporary / name)
                    for name in ("database.dump", "roles.sql")
                },
                "backup_seconds": time.perf_counter() - started,
            }
            (temporary / "manifest.json").write_text(
                json.dumps(manifest, sort_keys=True)
            )
            os.chmod(temporary / "manifest.json", 0o600)
            validate_archive(temporary)
            if destination.exists():
                raise Refused("Destination appeared during backup")
            temporary.rename(destination)
            print(
                json.dumps(
                    {
                        "bytes": (destination / "database.dump").stat().st_size,
                        "backup_seconds": manifest["backup_seconds"],
                    }
                )
            )
        finally:
            if snapshot is not None:
                snapshot.close()
            if temporary.exists():
                shutil.rmtree(temporary)


@contextmanager
def isolated_postgres(database, secret_dir):
    require_local_docker()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}", database):
        raise Refused("Invalid throwaway database name")
    name = "cx3-" + secrets.token_hex(8)
    password = secret_dir / "postgres_admin"
    password.write_text(secrets.token_hex(32))
    password.chmod(
        0o444
    )  # enclosing directory is private; container postgres has a different UID
    mounts = []
    for file in secret_dir.iterdir():
        if file.is_file():
            mounts.extend(["-v", str(file) + ":/run/secrets/" + file.name + ":ro"])
    try:
        docker(
            "run",
            "-d",
            "--rm",
            "--name",
            name,
            "--network",
            "none",
            "--label",
            "isolutions.cx3.fixture=true",
            "--user",
            "postgres",
            "--read-only",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
            "--memory",
            "384m",
            "--cpus",
            "1",
            "--pids-limit",
            "128",
            "--tmpfs",
            "/var/run/postgresql:size=1m,uid=999,gid=999,mode=0700",
            "--tmpfs",
            "/tmp:size=16m,mode=1777",  # noqa: S108  Path is inside the private container tmpfs.
            *mounts,
            "-e",
            "POSTGRES_PASSWORD_FILE=/run/secrets/postgres_admin",
            "-e",
            "POSTGRES_DB=" + database,
            "--entrypoint",
            "timeout",
            IMAGE,
            "--signal=INT",
            "--kill-after=20s",
            "600",
            "docker-entrypoint.sh",
            "postgres",
        )
        deadline = time.monotonic() + 45
        while True:
            ready = subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
                [  # noqa: S607  Operator's local Docker CLI.
                    "docker",
                    "exec",
                    name,
                    "pg_isready",
                    "-h",
                    "127.0.0.1",
                    "-U",
                    "postgres",
                    "-d",
                    database,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
                timeout=5,
            )
            if ready.returncode == 0:
                break
            if time.monotonic() >= deadline:
                raise Refused("Throwaway PostgreSQL failed to start")
            time.sleep(0.25)
        yield name
    finally:
        subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
            ["docker", "rm", "-f", "-v", name],  # noqa: S607  Only this drill's owned throwaway container and anonymous volumes.
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
            timeout=30,
        )


def verify_claim_boundary(container, dbname):
    operations = (
        "UPDATE aisync.idempotency_claims SET task_name='cx3_denied'",
        "DELETE FROM aisync.idempotency_claims",
        "TRUNCATE aisync.idempotency_claims",
    )
    command = [
        "docker",
        "exec",
        "-i",
        container,
        "psql",
        "-Xq",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        "VERBOSITY=sqlstate",
        "-U",
        "postgres",
        "-d",
        dbname,
    ]
    for operation in operations:
        denied = subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
            command,
            input=(
                "BEGIN; SET LOCAL ROLE aisync_app; " + operation + "; ROLLBACK;"
            ).encode(),
            capture_output=True,
            check=False,
            timeout=15,
        )
        if denied.returncode == 0 or b"42501" not in denied.stderr:
            raise Refused("Restored runtime role did not refuse the forbidden SQL")
        control = subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
            command,
            input=(
                "BEGIN; GRANT UPDATE,DELETE,TRUNCATE ON aisync.idempotency_claims TO aisync_app; "
                "SET LOCAL ROLE aisync_app; " + operation + "; ROLLBACK;"
            ).encode(),
            capture_output=True,
            check=False,
            timeout=15,
        )
        if control.returncode:
            raise Refused(
                "Unsafe-grant permission control did not execute successfully"
            )


def restore(archive, *, allow_nonempty=False):
    require_local()
    manifest = validate_archive(archive)  # before container creation
    dbname = manifest.get("database", "")
    if not isinstance(dbname, str) or not re.fullmatch(
        r"[A-Za-z_][A-Za-z0-9_]{0,62}", dbname
    ):
        raise Refused("Invalid database name in archive")
    expected = manifest.get("expected")
    required = {
        "tables",
        "columns",
        "grants",
        "roles",
        "sequences",
        "database_owner",
        "database_acl",
        "role_settings",
        "claim_permissions",
        "fixture",
    }
    if not isinstance(expected, dict) or not required.issubset(expected):
        raise Refused("Missing verification manifest")
    if (archive / "roles.sql").stat().st_size > 16 * 1024 * 1024:
        raise Refused("Role dump exceeds the local drill limit")
    started = time.perf_counter()
    with (
        tempfile.TemporaryDirectory(prefix="cx3-restore-") as directory,
        isolated_postgres(dbname, Path(directory)) as container,
    ):
        count = exec_sql(
            container,
            "SELECT to_json(count(*)) FROM pg_class c JOIN pg_namespace n "
            "ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') "
            "AND n.nspname !~ '^pg_toast' AND c.relkind IN ('r','p')",
        )
        require_empty(count, allow_nonempty)
        roles = (
            (archive / "roles.sql")
            .read_bytes()
            .replace(b"CREATE ROLE postgres;\n", b"")
        )
        docker(
            "exec",
            "-i",
            container,
            "psql",
            "-Xq",
            "-v",
            "ON_ERROR_STOP=1",
            "-U",
            "postgres",
            "-d",
            dbname,
            input_data=roles,
        )
        with (archive / "database.dump").open("rb") as stream:
            proc = subprocess.run(  # noqa: S603  Fixed Docker argv; source identifiers validated, SQL uses stdin.
                [  # noqa: S607  Operator's local Docker CLI.
                    "docker",
                    "exec",
                    "-i",
                    container,
                    "pg_restore",
                    "--single-transaction",
                    "--exit-on-error",
                    "-U",
                    "postgres",
                    "-d",
                    dbname,
                ],
                stdin=stream,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
                timeout=240,
            )
            if proc.returncode:
                raise Refused("Restore failed; throwaway database removed")
        restore_metadata(container, manifest)
        snap = Snapshot(container, local_socket=True)
        try:
            actual = fingerprint(snap)
        finally:
            snap.close()
        if actual != manifest["expected"]:
            raise Refused(
                "Restored data, schema or permissions differ from the exported snapshot"
            )
        verify_claim_boundary(container, dbname)
    print(
        json.dumps({"restore_seconds": time.perf_counter() - started, "verified": True})
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    dump = commands.add_parser("backup")
    dump.add_argument("container")
    dump.add_argument("destination", type=Path)
    recover = commands.add_parser("restore")
    recover.add_argument("archive", type=Path)
    recover.add_argument("--allow-nonempty", action="store_true")
    args = parser.parse_args()
    try:
        if args.action == "backup":
            backup(args.container, args.destination)
        else:
            restore(args.archive, allow_nonempty=args.allow_nonempty)
    except Refused as exc:
        raise SystemExit(str(exc)) from None
    except (OSError, subprocess.TimeoutExpired):
        raise SystemExit(
            "Local I/O failed or timed out; the drill did not verify"
        ) from None


if __name__ == "__main__":
    main()
