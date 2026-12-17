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
