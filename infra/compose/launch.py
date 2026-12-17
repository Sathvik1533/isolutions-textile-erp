"""Adapt mounted Compose secrets to the existing service executables at process start."""

import os
import sys
from pathlib import Path
from urllib.parse import quote


def secret(name: str) -> str:
    value = Path("/run/secrets", name).read_text().rstrip("\n")
    if not value:
        raise SystemExit(f"Empty secret file: {name}")
    return value


def main() -> None:
    role = os.environ.get("DB_ROLE")
    if role:
        password = quote(secret("db_password"), safe="")
        database = quote(os.environ["POSTGRES_DB"], safe="")
        os.environ["DATABASE_URL"] = (
            f"postgresql://{role}:{password}@postgres:5432/{database}"
        )
    if role in {"core_app", "core_migrator"}:
        os.environ["DJANGO_SECRET_KEY"] = secret("django_key")
    if Path("/run/secrets/service_token_from_auth").exists():
        os.environ["SERVICE_TOKEN_FROM_AUTH"] = secret("service_token_from_auth")
    if Path("/run/secrets/broker_password").exists():
        password = quote(secret("broker_password"), safe="")
        os.environ["VALKEY_BROKER_URL"] = f"redis://:{password}@broker:6379/0"
    os.execvp(sys.argv[1], sys.argv[1:])


if __name__ == "__main__":
    main()
