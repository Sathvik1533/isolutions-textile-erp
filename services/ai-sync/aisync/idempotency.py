"""Idempotency foundation. Celery with late acknowledgement can deliver a task twice (a worker dying after the
business effect but before the ack), so every task that causes an effect carries a caller-supplied key.

T01 slice 4 only validates the key. Slice 7 adds the durable claim: the key is inserted under a UNIQUE constraint
in PostgreSQL in the same transaction as the business effect, so a re-delivery finds the key and does nothing.
"""

import re

KEY_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{16,128}$")


def require_idempotency_key(key: object) -> str:
    if not isinstance(key, str) or not KEY_PATTERN.match(key):
        raise ValueError("idempotency_key must be 16-128 characters of letters, digits, dot, dash, colon or underscore")
    return key
