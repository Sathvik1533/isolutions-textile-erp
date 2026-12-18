"""gunicorn runtime config. Logs use the same JSON formatter as the application."""

import os

bind = "0.0.0.0:8000"
workers = int(os.environ.get("WEB_CONCURRENCY", "2"))
graceful_timeout = 25  # finish in-flight requests on SIGTERM; Compose stop_grace_period must be longer
timeout = 30
preload_app = True  # load once in the master: a bad config fails once and cleanly, and workers share memory
worker_tmp_dir = "/dev/shm"  # noqa: S108  heartbeat files in memory, so a read-only root filesystem works
control_socket_disable = True  # unauthenticated runtime-management socket we do not use; also needs a writable $HOME
accesslog = None  # core.middleware writes one JSON line per request instead
logconfig_dict = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "core.jsonlog.JsonFormatter"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "json", "stream": "ext://sys.stderr"}},
    "loggers": {"gunicorn.error": {"handlers": ["console"], "level": "INFO", "propagate": False}},
}
