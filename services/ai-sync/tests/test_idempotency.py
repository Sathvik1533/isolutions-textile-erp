from unittest import mock

import pytest

from aisync.idempotency import claim_and_record_effect, require_idempotency_key, require_tenant_id


@pytest.mark.parametrize("tenant", ["", "has space", "x" * 65, "semi;colon", None, 123])
def test_bad_tenant_id_refused(tenant):
    with pytest.raises(ValueError, match="tenant_id"):
        require_tenant_id(tenant)


def test_good_tenant_id_accepted():
    assert require_tenant_id("tenant_01-a") == "tenant_01-a"


def test_claim_validates_inputs_before_connecting():
    with pytest.raises(ValueError, match="tenant_id"):
        claim_and_record_effect(
            "postgresql://u:p@127.0.0.1:1/db",
            tenant_id="",
            task_name="aisync.mock_ai",
            idempotency_key="test-idempotency-key-0001",
        )
    with pytest.raises(ValueError, match="idempotency_key"):
        claim_and_record_effect(
            "postgresql://u:p@127.0.0.1:1/db",
            tenant_id="tenant-a",
            task_name="aisync.mock_ai",
            idempotency_key="short",
        )
    assert require_idempotency_key("test-idempotency-key-0001") == "test-idempotency-key-0001"


class _FakeTx:
    def __init__(self, state: dict[str, object]) -> None:
        self.state = state

    def __enter__(self) -> "_FakeTx":
        self.state["in_tx"] = True
        return self

    def __exit__(self, exc_type: object, *_: object) -> None:
        self.state["in_tx"] = False
        self.state["rolled_back"] = exc_type is not None


class _FakeCursor:
    def __init__(self, row: tuple[str] | None) -> None:
        self._row = row

    def fetchone(self) -> tuple[str] | None:
        return self._row


class _FakeConn:
    def __init__(self, *, first_claim: bool, fail_effect: bool = False) -> None:
        self.first_claim = first_claim
        self.fail_effect = fail_effect
        self.queries: list[tuple[str, tuple[object, ...]]] = []
        self.tx_state: dict[str, object] = {"in_tx": False, "rolled_back": False}

    def __enter__(self) -> "_FakeConn":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def transaction(self) -> _FakeTx:
        return _FakeTx(self.tx_state)

    def execute(self, sql: str, params: tuple[object, ...]) -> _FakeCursor:
        assert self.tx_state["in_tx"] is True
        self.queries.append((sql, params))
        if "idempotency_claims" in sql:
            return _FakeCursor((str(params[2]),) if self.first_claim else None)
        if self.fail_effect:
            raise RuntimeError("simulated db write error")
        return _FakeCursor(None)


def test_claim_and_record_effect_commits_claim_and_effect_together():
    conn = _FakeConn(first_claim=True)
    with mock.patch("aisync.idempotency.psycopg.connect", return_value=conn):
        claimed = claim_and_record_effect(
            "postgresql://u:p@127.0.0.1:1/db",
            tenant_id="tenant-a",
            task_name="aisync.mock_ai",
            idempotency_key="test-idempotency-key-0001",
        )
    assert claimed is True
    assert len(conn.queries) == 2
    assert "idempotency_claims" in conn.queries[0][0]
    assert "mock_effects" in conn.queries[1][0]
    assert conn.tx_state["rolled_back"] is False


def test_claim_and_record_effect_skips_effect_on_duplicate():
    conn = _FakeConn(first_claim=False)
    with mock.patch("aisync.idempotency.psycopg.connect", return_value=conn):
        claimed = claim_and_record_effect(
            "postgresql://u:p@127.0.0.1:1/db",
            tenant_id="tenant-a",
            task_name="aisync.mock_ai",
            idempotency_key="test-idempotency-key-0001",
        )
    assert claimed is False
    assert len(conn.queries) == 1
    assert "idempotency_claims" in conn.queries[0][0]


def test_claim_and_record_effect_rolls_back_when_effect_fails():
    conn = _FakeConn(first_claim=True, fail_effect=True)
    with (
        mock.patch("aisync.idempotency.psycopg.connect", return_value=conn),
        pytest.raises(RuntimeError, match="simulated db write error"),
    ):
        claim_and_record_effect(
            "postgresql://u:p@127.0.0.1:1/db",
            tenant_id="tenant-a",
            task_name="aisync.mock_ai",
            idempotency_key="test-idempotency-key-0001",
        )
    assert conn.tx_state["rolled_back"] is True
