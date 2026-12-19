"""Environment loading that fails fast.

Pure functions that take a mapping, so tests can pass a fake environment and settings.py stays thin.
A missing or empty required value stops the process at start-up. A value starting "change-me" is a
template placeholder: accepted only in local and ci, refused in staging and production.
Error messages name the variable, never its value.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any
from urllib.parse import unquote, urlsplit

from django.core.exceptions import ImproperlyConfigured

LOCAL_ENVS = frozenset({"local", "ci"})
APP_ENVS = LOCAL_ENVS | {"staging", "production"}
LOG_LEVELS = frozenset({"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"})
PLACEHOLDER_PREFIX = "change-me"
DEFAULT_AUTH_BASE_URL = "http://auth:8000"
# shortcut: one fixed pool size and timeouts for every environment, make configurable when T32 load tests need it.
DB_CONNECT_TIMEOUT_SECONDS = 2
DB_POOL = {"min_size": 1, "max_size": 4, "timeout": 2}


@dataclass(frozen=True)
class Config:
    app_env: str
    secret_key: str
    allowed_hosts: list[str]
    database: dict[str, Any]
    log_level: str
    service_token_from_auth: str
    service_token_from_core: str
    auth_base_url: str
    tenant_routing: dict[str, Any]


def _require(environ: Mapping[str, str], name: str, app_env: str) -> str:
    value = environ.get(name, "").strip()
    if not value:
        raise ImproperlyConfigured(f"{name} is required and was missing or empty")
    if value.startswith(PLACEHOLDER_PREFIX) and app_env not in LOCAL_ENVS:
        raise ImproperlyConfigured(f"{name} still holds a template placeholder, which {app_env} refuses")
    return value


def _database(url: str, app_env: str) -> dict[str, Any]:
    parts = urlsplit(url)
    name = parts.path.lstrip("/")
    if parts.scheme not in {"postgres", "postgresql"} or not (parts.hostname and parts.username and name):
        raise ImproperlyConfigured("DATABASE_URL must look like postgresql://user:password@host:port/dbname")
    password = unquote(parts.password or "")
    if not password:
        raise ImproperlyConfigured("DATABASE_URL must include a password")
    if password.startswith(PLACEHOLDER_PREFIX) and app_env not in LOCAL_ENVS:
        raise ImproperlyConfigured(f"DATABASE_URL still holds a template placeholder, which {app_env} refuses")
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": name,
        "USER": unquote(parts.username),
        "PASSWORD": password,
        "HOST": parts.hostname,
        "PORT": str(parts.port or 5432),
        "CONN_MAX_AGE": 0,  # the psycopg pool owns connection reuse
        "OPTIONS": {"connect_timeout": DB_CONNECT_TIMEOUT_SECONDS, "pool": dict(DB_POOL)},
    }


def _auth_base_url(environ: Mapping[str, str]) -> str:
    raw = environ.get("AUTH_BASE_URL", "").strip() or DEFAULT_AUTH_BASE_URL
    parts = urlsplit(raw)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise ImproperlyConfigured("AUTH_BASE_URL must be a valid http:// or https:// URL")
    return raw.rstrip("/")


def _service_token_from_core(environ: Mapping[str, str], app_env: str, fallback: str) -> str:
    if app_env not in LOCAL_ENVS:
        return _require(environ, "SERVICE_TOKEN_FROM_CORE", app_env)
    value = environ.get("SERVICE_TOKEN_FROM_CORE", "").strip()
    return value or fallback


def _tenant_routing(environ: Mapping[str, str]) -> dict[str, Any]:
    """T06.2 budget (DECISIONS #73): PG_MAX_CONNECTIONS is the server's real limit, WEB_WORKERS the processes."""
    from core.tenancy import connection_budget

    try:
        max_connections = int(environ.get("PG_MAX_CONNECTIONS", "50"))
        workers = int(environ.get("WEB_WORKERS", "1"))
        budget = connection_budget(max_connections, workers)
    except ValueError:
        raise ImproperlyConfigured(
            "PG_MAX_CONNECTIONS and WEB_WORKERS must leave at least one tenant connection"
        ) from None
    secrets_dir = environ.get("TENANT_DB_SECRETS_DIR", "").strip() or "/run/secrets/tenant-db"
    return {"SECRETS_DIR": secrets_dir, "BUDGET": budget, "PER_TENANT": 3, "IDLE_SECONDS": 1.0}


def read_config(environ: Mapping[str, str]) -> Config:
    app_env = environ.get("APP_ENV", "").strip()
    if app_env not in APP_ENVS:
        raise ImproperlyConfigured(f"APP_ENV must be one of {sorted(APP_ENVS)}")
    log_level = environ.get("LOG_LEVEL", "INFO").strip().upper()
    if log_level not in LOG_LEVELS:
        raise ImproperlyConfigured(f"LOG_LEVEL must be one of {sorted(LOG_LEVELS)}")
    hosts = [h.strip() for h in _require(environ, "DJANGO_ALLOWED_HOSTS", app_env).split(",") if h.strip()]
    if "*" in hosts:
        raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must list explicit hosts, never *")
    service_token_from_auth = _require(environ, "SERVICE_TOKEN_FROM_AUTH", app_env)
    return Config(
        app_env=app_env,
        secret_key=_require(environ, "DJANGO_SECRET_KEY", app_env),
        allowed_hosts=hosts,
        database=_database(_require(environ, "DATABASE_URL", app_env), app_env),
        log_level=log_level,
        service_token_from_auth=service_token_from_auth,
        service_token_from_core=_service_token_from_core(environ, app_env, service_token_from_auth),
        auth_base_url=_auth_base_url(environ),
        tenant_routing=_tenant_routing(environ),
    )
