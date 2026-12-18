"""Idempotency against a REAL PostgreSQL. The fake-connection tests in test_idempotency.py prove the code's logic;
these prove what PostgreSQL actually does under concurrency, rollback and privileges.

In CI (GitHub sets CI=true) a missing database FAILS the job instead of skipping,
so these can never pass by not running.
"""

import os
import threading
import uuid
from collections.abc import Iterator

import psycopg
import pytest

from aisync.db import ensure_schema
from aisync.idempotency import IdempotencyKeyReuseError, claim_and_record_effect, payload_hash

URL = os.environ.get("DATABASE_URL", "")
TASK = "aisync.mock_ai"


def _key(label: str) -> str:
    return f"{label}-{uuid.uuid4().hex[:16]}"


def _count(url: str, sql: str, *params: object) -> int:
    with psycopg.connect(url) as conn:
        row = conn.execute(sql, params).fetchone()
    assert row is not None
    return int(row[0])


def _claims(url: str, tenant: str, key: str) -> int:
    return _count(
        url, "SELECT count(*) FROM aisync.idempotency_claims WHERE tenant_id=%s AND idempotency_key=%s", tenant, key
    )


def _effects(url: str, tenant: str, key: str) -> int:
    return _count(
        url, "SELECT count(*) FROM aisync.mock_effects WHERE tenant_id=%s AND idempotency_key=%s", tenant, key
    )


def _claim(url: str, tenant: str, key: str, text: str = "post 100 metres") -> bool:
    return claim_and_record_effect(
        url, tenant_id=tenant, task_name=TASK, idempotency_key=key, payload_hash=payload_hash(text)
    )


@pytest.fixture(scope="module")
def db() -> Iterator[str]:
    if not URL:
        message = "DATABASE_URL is not set"
        if os.environ.get("CI") == "true":
            pytest.fail(message + ": the real-database idempotency tests must run in CI")
        pytest.skip(message)
    try:
        with psycopg.connect(URL, connect_timeout=3, autocommit=True) as conn:
            conn.execute("CREATE SCHEMA IF NOT EXISTS aisync")
            stale = conn.execute(
                "SELECT to_regclass('aisync.idempotency_claims') IS NOT NULL AND NOT EXISTS ("
                "SELECT FROM information_schema.columns WHERE table_schema='aisync' "
                "AND table_name='idempotency_claims' AND column_name='payload_hash')"
            ).fetchone()
            if stale and stale[0]:  # a TEMP table from before payload_hash existed (TECH-DEBT D07: no migrations yet)
                conn.execute("DROP TABLE aisync.idempotency_claims, aisync.mock_effects")
    except psycopg.OperationalError as exc:
        if os.environ.get("CI") == "true":
            pytest.fail(f"PostgreSQL is required in CI: {type(exc).__name__}")
        pytest.skip(f"no PostgreSQL reachable: {type(exc).__name__}")
    ensure_schema(URL)
    yield URL


def test_twenty_parallel_claims_of_one_key_produce_exactly_one_effect(db: str) -> None:
    key, results = _key("conc"), []

    def work() -> None:
        results.append(_claim(db, "tenant-a", key))

    threads = [threading.Thread(target=work) for _ in range(20)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count(True) == 1 and results.count(False) == 19
    assert _claims(db, "tenant-a", key) == 1 and _effects(db, "tenant-a", key) == 1


def test_same_key_same_payload_is_a_noop_and_a_different_payload_is_refused(db: str) -> None:
    key = _key("reuse")
    assert _claim(db, "tenant-a", key, "post 100 metres") is True
    assert _claim(db, "tenant-a", key, "post 100 metres") is False  # a true redelivery: skipped quietly
    with pytest.raises(IdempotencyKeyReuseError):
        _claim(db, "tenant-a", key, "post 999 metres")  # a different operation under the same key: loud, not dropped
    assert _claims(db, "tenant-a", key) == 1 and _effects(db, "tenant-a", key) == 1  # nothing extra was applied


def test_the_same_key_in_two_tenants_is_two_independent_operations(db: str) -> None:
    key = _key("tenants")
    assert _claim(db, "tenant-a", key) is True
    assert _claim(db, "tenant-b", key) is True
    assert _effects(db, "tenant-a", key) == 1 and _effects(db, "tenant-b", key) == 1


def test_a_failing_effect_rolls_back_the_claim_so_a_redelivery_can_retry(db: str) -> None:
    key = _key("rollback")
    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(
            "CREATE OR REPLACE FUNCTION aisync.test_fail_effect() RETURNS trigger LANGUAGE plpgsql AS $$ "
            "BEGIN IF NEW.idempotency_key = TG_ARGV[0] THEN RAISE EXCEPTION 'simulated effect failure'; END IF; "
            "RETURN NEW; END $$"
        )
        conn.execute(
            f"CREATE TRIGGER test_fail_effect BEFORE INSERT ON aisync.mock_effects FOR EACH ROW "
            f"EXECUTE FUNCTION aisync.test_fail_effect('{key}')"
        )
    try:
        with pytest.raises(psycopg.errors.RaiseException):
            _claim(db, "tenant-a", key)
        # the claim was inserted first, then the effect failed: BOTH must be gone, or a retry would think it already ran
        assert _claims(db, "tenant-a", key) == 0 and _effects(db, "tenant-a", key) == 0
    finally:
        with psycopg.connect(db, autocommit=True) as conn:
            conn.execute("DROP TRIGGER test_fail_effect ON aisync.mock_effects")
            conn.execute("DROP FUNCTION aisync.test_fail_effect()")
    assert (
        _claim(db, "tenant-a", key) is True
    )  # control: with the fault removed, the same key now succeeds exactly once
    assert _effects(db, "tenant-a", key) == 1


def test_the_runtime_role_cannot_update_or_delete_claims(db: str) -> None:
    def can(privilege: str) -> bool:
        return bool(
            _count(db, "SELECT has_table_privilege('aisync_app', 'aisync.idempotency_claims', %s)::int", privilege)
        )

    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(
            "DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aisync_app') "
            "THEN CREATE ROLE aisync_app NOLOGIN; END IF; END $$"
        )
        conn.execute("GRANT USAGE ON SCHEMA aisync TO aisync_app")
        # simulate bootstrap.sh's default privileges: the app role gets full DML on every new table
        conn.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON aisync.idempotency_claims TO aisync_app")
    assert can("UPDATE") and can("DELETE")  # control: before the fix the role really could erase claims

    ensure_schema(db)  # runs on every service start, as the table owner

    assert can("SELECT") and can("INSERT")  # it can still claim and look up
    assert not can("UPDATE") and not can("DELETE") and not can("TRUNCATE")
