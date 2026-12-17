"""Throw-away settings for the auth-contract spike (not production settings)."""
import os

SECRET_KEY = "spike-only-placeholder-not-a-real-secret-0000-long-enough"
DEBUG = False
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1", "core"]
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "coresvc.identity",
]
MIDDLEWARE = [
    "coresvc.identity.middleware.RequestIdMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "coresvc.urls"
TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "DIRS": [],
    "APP_DIRS": True,
    "OPTIONS": {"context_processors": [
        "django.template.context_processors.request",
        "django.contrib.auth.context_processors.auth",
        "django.contrib.messages.context_processors.messages",
    ]},
}]
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("SPIKE_DB_NAME", "spike"),
        "USER": os.environ.get("SPIKE_DB_USER", os.environ.get("USER", "postgres")),
        "HOST": os.environ.get("SPIKE_DB_HOST", "127.0.0.1"),
        "PORT": os.environ.get("SPIKE_DB_PORT", "54329"),
        "OPTIONS": {"pool": True},
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
TIME_ZONE = "UTC"
STATIC_URL = "static/"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["coresvc.identity.authn.AuthServiceJWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "EXCEPTION_HANDLER": "coresvc.identity.problems.exception_handler",
    "UNAUTHENTICATED_USER": None,
}
# Verification-only contract: Django holds no private key and never issues tokens.
AUTH_CONTRACT = {
    "ISSUER": "isolutions-auth",
    "AUDIENCE": "isolutions-core",
    "LEEWAY": 30,
    "JWKS_TTL": 60,
    "JWKS_MIN_REFETCH": 30,
    "VALKEY_URL": os.environ.get("SPIKE_VALKEY_URL", "redis://127.0.0.1:63799/0"),
    "SERVICE_TOKEN": "",  # set by the environment; spike tests set a random value
}
