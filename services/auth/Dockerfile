# syntax=docker/dockerfile:1
# Multi-stage: Poetry lives only in the builder. The runtime image gets the locked .venv and our code.
# Base pinned by digest (multi-arch index: linux/arm64 and linux/amd64). Update by reviewed PR only.
# The signing key is NEVER copied into the image: it is mounted at run time (AUTH_SIGNING_KEY_FILE, file secret).
ARG PYTHON_IMAGE=python:3.13.16-slim@sha256:cf50a4f6ac4f026458b08d5222023d700ac806410dff5e9ca8728fa44f2b850f

FROM ${PYTHON_IMAGE} AS builder
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 PIP_NO_CACHE_DIR=1 POETRY_VIRTUALENVS_IN_PROJECT=true POETRY_NO_INTERACTION=1
RUN pip install "poetry==2.5.1"
WORKDIR /app
COPY pyproject.toml poetry.lock ./
RUN poetry install --only main --no-root
# The app never runs pip. Poetry seeds a copy into the venv; remove it so it cannot ship (and so its vendored libraries are not scanned).
RUN /app/.venv/bin/python -m pip uninstall -y pip setuptools wheel

FROM ${PYTHON_IMAGE} AS runtime
# Debian security fixes released after the pinned base image was built (Trivy CRITICAL/HIGH, fix available). This makes
# the result depend on build day: the digest pins the base, not the patch level. Review the trade-off in docs/PROGRESS.md.
# pip is removed because the app installs nothing at run time and pip's vendored libraries carried every Python finding.
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/* \
 && python -m pip uninstall -y pip
ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
# Real group entry for the numeric gid: USER 10001:10001 alone leaves a gid that /etc/group does not know,
# which libraries (Celery's privilege check) misread as root.
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
COPY alembic.ini ./alembic.ini
COPY alembic ./alembic
COPY authsvc ./authsvc
# Build fails here, not at first deploy, if a runtime dependency is missing from the locked main group.
RUN python -c "import jwt, redis, alembic, httpx, authsvc.app, authsvc.core_client, authsvc.store, authsvc.rate_limiter, authsvc.verifier, authsvc.breaker, authsvc.__main__"
USER 10001:10001
EXPOSE 8000
# Exec form: python (uvicorn) is PID 1 and receives SIGTERM directly, so `docker stop` drains gracefully.
CMD ["python", "-m", "authsvc"]
