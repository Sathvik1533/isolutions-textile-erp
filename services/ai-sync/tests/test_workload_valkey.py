"""Real Valkey admission acceptance using a fresh key namespace per test."""

import os
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
import redis

from aisync.workload.admission import Admission, Lease
from aisync.workload.controls import Budget, Overloaded, WorkClass


@pytest.fixture
def valkey():
    explicit = os.environ.get("CX6_TEST_VALKEY_URL")
    if not explicit and os.environ.get("CI") != "true":
        pytest.skip("Real Valkey test requires CX6_TEST_VALKEY_URL or CI")
    client = redis.Redis.from_url(explicit or "redis://127.0.0.1:6379/12", socket_connect_timeout=1, socket_timeout=2)
    assert client.ping()
    namespace = "aisync:admission:v1:" + uuid4().hex
    try:
        yield client, namespace
    finally:
        keys = list(client.scan_iter(namespace + ":*"))
        if keys:
            client.delete(*keys)
        client.close()


def gate(client: redis.Redis, namespace: str, lease_seconds: int = 2) -> Admission:
    return Admission(
        client,
        {kind: Budget(8, 2) for kind in WorkClass if kind != WorkClass.AUTH} | {WorkClass.AUTH: Budget(8, 4)},
        workers=2,
        lease_seconds=lease_seconds,
        namespace=namespace,
    )


def wait_ready(admission: Admission) -> None:
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        try:
            lease = admission.acquire(WorkClass.AI, "ready-control")
        except Overloaded:
            time.sleep(0.05)
        else:
            admission.release(lease)
            return
    pytest.fail("Valkey admission did not finish its lease-loss quarantine")


@pytest.mark.parametrize("attempts", [50, 200])
def test_concurrent_admission_obeys_both_caps(valkey, attempts):
    client, namespace = valkey
    admission = gate(client, namespace)
    with pytest.raises(Overloaded):
        admission.acquire(WorkClass.AI, "warmup")
    wait_ready(admission)

    def attempt(index):
        tenant = "tenant-" + str(index % 5)
        try:
            return tenant, admission.acquire(WorkClass.AI, tenant)
        except Overloaded:
            return tenant, None

    with ThreadPoolExecutor(max_workers=24) as workers:
        results = list(workers.map(attempt, range(attempts)))
    counts = Counter(tenant for tenant, lease in results if lease is not None)
    assert sum(counts.values()) == 8
    assert max(counts.values()) == 2
    for _, lease in results:
        if isinstance(lease, Lease):
            admission.release(lease)
            admission.release(lease)
    admission.release(admission.acquire(WorkClass.AI, "tenant-0"))


def test_data_loss_quarantines_new_leases_then_recovers(valkey):
    client, namespace = valkey
    admission = gate(client, namespace)
    wait_ready(admission)
    old = admission.acquire(WorkClass.AI, "tenant-a")
    # All keys in the owned namespace disappear, equivalent to losing this gate's state.
    client.delete(*client.scan_iter(namespace + ":*"))
    with pytest.raises(Overloaded):
        admission.acquire(WorkClass.AI, "tenant-a")
    wait_ready(admission)
    new = admission.acquire(WorkClass.AI, "tenant-a")
    admission.release(old)
    assert client.zcard(namespace + ":ai:leases") == 1
    admission.release(new)


def test_killed_holder_does_not_need_a_release_to_recover(valkey):
    import subprocess
    import sys

    client, namespace = valkey
    admission = gate(client, namespace, lease_seconds=3)
    wait_ready(admission)

    script = """
import os,time
from redis import Redis
from aisync.workload.admission import Admission
from aisync.workload.controls import Budget, WorkClass
client = Redis.from_url(os.environ['CX6_TEST_VALKEY_URL'], socket_connect_timeout=1, socket_timeout=2)
budgets = dict.fromkeys(WorkClass, Budget(8, 4))
gate = Admission(client, budgets, workers=2, lease_seconds=3, namespace=os.environ['CX6_TEST_NAMESPACE'])
gate.acquire(WorkClass.AI, 'crash-tenant')
time.sleep(30)
"""
    connection_url = os.environ.get("CX6_TEST_VALKEY_URL", "redis://127.0.0.1:6379/12")
    process = subprocess.Popen(  # noqa: S603  Fixed local test process; credentials are not in argv.
        [sys.executable, "-c", script],
        env={**os.environ, "CX6_TEST_VALKEY_URL": connection_url, "CX6_TEST_NAMESPACE": namespace},
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        deadline = time.monotonic() + 3
        while client.zcard(namespace + ":ai:leases") != 1:
            assert process.poll() is None
            if time.monotonic() >= deadline:
                pytest.fail("Child did not take a lease")
            time.sleep(0.02)
        process.kill()
        process.wait(timeout=2)
        remaining = admission.acquire(WorkClass.AI, "crash-tenant")
        with pytest.raises(Overloaded):
            admission.acquire(WorkClass.AI, "crash-tenant")
        admission.release(remaining)
        time.sleep(3.1)
        first = admission.acquire(WorkClass.AI, "crash-tenant")
        second = admission.acquire(WorkClass.AI, "crash-tenant")
        admission.release(first)
        admission.release(second)
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=2)
