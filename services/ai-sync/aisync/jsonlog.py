"""One-line JSON logs, same shape as services/core and services/auth. The request ID travels in a contextvar."""

import json
import logging
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
_STANDARD = frozenset(vars(logging.makeLogRecord({}))) | {
    "message",
    "asctime",
    "color_message",
}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        extras = {k: v for k, v in vars(record).items() if k not in _STANDARD}
        data: dict[str, Any] = {
            **extras,
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "request_id": request_id_var.get(),
        }
        if record.exc_info:
            data["exc"] = self.formatException(record.exc_info)
        return json.dumps(data, default=str)


def logging_config(level: str) -> dict[str, Any]:
    handler = {
        "class": "logging.StreamHandler",
        "formatter": "json",
        "stream": "ext://sys.stderr",
    }
    return {
        "version": 1,
        "disable_existing_loggers": False,
        "formatters": {"json": {"()": "aisync.jsonlog.JsonFormatter"}},
        "handlers": {"console": handler},
        "root": {"handlers": ["console"], "level": level},
        # uvicorn's own loggers use the same JSON format; its access log is replaced by our request line
        "loggers": {
            "uvicorn": {"handlers": ["console"], "level": level, "propagate": False},
            "uvicorn.error": {
                "handlers": ["console"],
                "level": level,
                "propagate": False,
            },
            "uvicorn.access": {"handlers": [], "level": "WARNING", "propagate": False},
            # Celery's own task lines print arguments and results at INFO. For an AI service those are prompts
            # and answers that may hold customer data, so they are switched off; aisync.tasks logs a safe line.
            "celery.app.trace": {
                "handlers": ["console"],
                "level": "CRITICAL",
                "propagate": False,
            },
            "celery.worker.strategy": {
                "handlers": ["console"],
                "level": "CRITICAL",
                "propagate": False,
            },
        },
    }
