"""One-line JSON logs. The request ID travels in a contextvar so every log line of a request carries it."""

import json
import logging
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
_STANDARD = frozenset(vars(logging.makeLogRecord({}))) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        extras = {k: v for k, v in vars(record).items() if k not in _STANDARD}
        # Django logs 4xx/5xx after our middleware has finished, so the contextvar is empty then. It attaches the
        # request object instead: take the ID from it and never print the object itself.
        request = extras.pop("request", None)
        request_id = request_id_var.get()
        if request_id == "-":
            request_id = getattr(request, "request_id", "-")
        data = {
            **extras,
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "request_id": request_id,
        }
        if record.exc_info:
            data["exc"] = self.formatException(record.exc_info)
        return json.dumps(data, default=str)
