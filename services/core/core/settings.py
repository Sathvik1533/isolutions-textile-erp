"""Django settings. Everything environment-specific comes from core.config.read_config (fails fast)."""

import os

from core.config import LOCAL_ENVS, read_config

_cfg = read_config(os.environ)

SECRET_KEY = _cfg.secret_key
SERVICE_TOKEN_FROM_AUTH = _cfg.service_token_from_auth
SERVICE_TOKEN_FROM_CORE = _cfg.service_token_from_core
AUTH_BASE_URL = _cfg.auth_base_url
DEBUG = False  # never enabled by configuration; tracebacks go to the JSON log, not the browser
ALLOWED_HOSTS = _cfg.allowed_hosts
DATABASES = {"default": _cfg.database}
# Tenant databases are added at run time by core.tenancy from the control-plane registry (T06.2, ADR-61).
DATABASE_ROUTERS = ["core.tenancy.TenantRouter"]
TENANT_ROUTING = _cfg.tenant_routing

# Minimal on purpose: no admin, sessions or django.contrib.auth apps (less attack surface).
INSTALLED_APPS = ["django.contrib.postgres", "rest_framework", "core.identity", "core.orgctx", "core.reports"]
MIDDLEWARE = [
    "core.middleware.RequestIdMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "core.urls"
WSGI_APPLICATION = "core.wsgi.application"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
TIME_ZONE = "UTC"
# Business day for report quick ranges ("today", "this_month"); storage stays UTC. Per company later if needed.
REPORT_TIME_ZONE = "Asia/Kolkata"

# Deny by default: a DRF view that forgets its permission class is refused, never open (ADR-37 verifier).
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["core.identity.authn.AuthServiceJWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "EXCEPTION_HANDLER": "core.problems.drf_exception_handler",
    "UNAUTHENTICATED_USER": None,
}

# Verification-only contract: Django holds no private key and never issues tokens.
AUTH_CONTRACT = {
    "ISSUER": "isolutions-auth",
    "AUDIENCE": "isolutions-core",
    "LEEWAY": 30,
    "JWKS_TTL": 60,
    "JWKS_MIN_REFETCH": 30,
    "ACCESS_TTL": 300,
}

# Deliberately silenced, each with a reason (revisit if the reason changes):
#  W003 CSRF middleware: bearer-token API, no cookies or sessions. Re-enable if cookie auth is ever added.
#  W021 HSTS preload: a public, hard-to-undo commitment for a domain. Needs owner approval in the deployment task (M7).
SILENCED_SYSTEM_CHECKS = ["security.W003", "security.W021"]

if _cfg.app_env not in LOCAL_ENVS:
    # TLS ends at the reverse proxy (planned for M7). Probes arrive over plain HTTP inside the network.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_REDIRECT_EXEMPT = [r"^healthz$", r"^readyz$"]
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "core.jsonlog.JsonFormatter"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "json"}},
    "root": {"handlers": ["console"], "level": _cfg.log_level},
}
