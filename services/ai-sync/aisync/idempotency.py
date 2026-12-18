"""Idempotency foundation. Celery with late acknowledgement can deliver a task twice (a worker dying after the
business effect but before the ack), so every task that causes an effect carries a caller-supplied key.

Slice 7 adds the durable, tenant-aware claim: the key is inserted under a composite PRIMARY KEY
(tenant_id, task_name, idempotency_key) in PostgreSQL in the same transaction as the business effect,
so a re-delivery finds the key and does nothing.
"""

import hashlib
import re

import psycopg

from aisync.db import DB_CONNECT_TIMEOUT_SECONDS

KEY_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{16,128}$")
TENANT_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
PAYLOAD_HASH_PATTERN = re.compile(r"^[0-9a-f]{64}$")  # sha256 hex


class IdempotencyKeyReuseError(ValueError):
    """The same key came back with a DIFFERENT payload: a client bug. Never retried, never silently skipped."""


def payload_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def require_idempotency_key(key: object) -> str:
    if not isinstance(key, str) or not KEY_PATTERN.match(key):
        raise ValueError("idempotency_key must be 16-128 characters of letters, digits, dot, dash, colon or underscore")
    return key


def require_tenant_id(tenant_id: object) -> str:
    if not isinstance(tenant_id, str) or not TENANT_PATTERN.match(tenant_id):
        raise ValueError("tenant_id must be 1-64 characters of letters, digits, dot, dash, colon or underscore")
    return tenant_id


def claim_and_record_effect(
    database_url: str,
    *,
    tenant_id: str,
    task_name: str,
    idempotency_key: str,
    payload_hash: str,
) -> bool:
    """Atomically claim (tenant_id, task_name, idempotency_key) and record one business effect.

    Returns True if this call claimed the key and recorded the effect, False if the SAME request was already claimed.
    Raises IdempotencyKeyReuseError if the key was claimed for a DIFFERENT payload (the second operation is not
    applied).
    """
    clean_tenant = require_tenant_id(tenant_id)
    clean_key = require_idempotency_key(idempotency_key)
    if not isinstance(payload_hash, str) or not PAYLOAD_HASH_PATTERN.match(payload_hash):
        raise ValueError("payload_hash must be a 64-character lowercase sha256 hex digest")
    with (
        psycopg.connect(database_url, connect_timeout=DB_CONNECT_TIMEOUT_SECONDS) as conn,
        conn.transaction(),
    ):
        row = conn.execute(
            """
            INSERT INTO aisync.idempotency_claims (tenant_id, task_name, idempotency_key, payload_hash)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (tenant_id, task_name, idempotency_key) DO NOTHING
            RETURNING idempotency_key
            """,
            (clean_tenant, task_name, clean_key, payload_hash),
        ).fetchone()
        if row is None:
            stored = conn.execute(
                """
                SELECT payload_hash FROM aisync.idempotency_claims
                WHERE tenant_id = %s AND task_name = %s AND idempotency_key = %s
                """,
                (clean_tenant, task_name, clean_key),
            ).fetchone()
            if stored is not None and stored[0] != payload_hash:
                raise IdempotencyKeyReuseError("idempotency_key was already used for a different payload")
            return False
        conn.execute(
            """
            INSERT INTO aisync.mock_effects (tenant_id, idempotency_key, effect_count)
            VALUES (%s, %s, 1)
            """,
            (clean_tenant, clean_key),
        )
        return True
