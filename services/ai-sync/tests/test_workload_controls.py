"""CX6 isolated control tests. No broker or service network required."""

import unittest

from aisync.config import ConfigError
from aisync.workload.controls import (
    Budget,
    FairQueue,
    Overloaded,
    PressureController,
    WorkClass,
    read_budgets,
)


class WorkloadTests(unittest.TestCase):
    def test_required_configuration_refuses_bad_values(self):
        values = {
            f"AISYNC_{category.value.upper()}_{key}": value
            for category in WorkClass
            for key, value in (("GLOBAL_LIMIT", "12"), ("TENANT_LIMIT", "4"))
        }
        self.assertEqual(read_budgets(values)[WorkClass.AI], Budget(12, 4))
        for bad in ("", "0", "-3", "100000", "\u0661", "1\n", "false"):
            with self.subTest(value=bad), self.assertRaises(ConfigError):
                read_budgets(values | {"AISYNC_AI_GLOBAL_LIMIT": bad})
        del values["AISYNC_AUTH_TENANT_LIMIT"]
        with self.assertRaises(ConfigError):
            read_budgets(values)

    def test_light_tenant_runs_while_heavy_tenant_still_has_work(self):
        queue = FairQueue[int](global_limit=1100, tenant_limit=1000)
        for index in range(1000):
            queue.offer("heavy-tenant", index)
        for index in range(5):
            queue.offer("light-tenant", index)
        with self.assertRaises(Overloaded):
            queue.offer("heavy-tenant", 1000)
        expected = [(tenant, index) for index in range(5) for tenant in ("heavy-tenant", "light-tenant")]
        self.assertEqual([queue.take() for _ in range(10)], expected)
        self.assertEqual(queue.take(), ("heavy-tenant", 5))

    def test_throttle_and_recovery_use_dwell_and_protect_auth(self):
        now = [0.0]
        budgets = {kind: Budget(8, 2) for kind in WorkClass}
        controller = PressureController(budgets, enter=80, exit=60, dwell=5, clock=lambda: now[0])
        first = controller.observe(WorkClass.AI, 95)
        self.assertIsNotNone(first)
        self.assertEqual(controller.cap(WorkClass.AI), 4)
        self.assertIsNone(controller.observe(WorkClass.AUTH, 100))
        self.assertEqual(controller.cap(WorkClass.AUTH), 8)
        for instant, pressure in ((1, 59), (2, 81), (3, 61), (4, 59), (5, 61)):
            now[0] = instant
            self.assertIsNone(controller.observe(WorkClass.AI, pressure))
        for instant, expected in ((6, 5), (11, 6), (16, 7), (21, 8)):
            now[0] = instant
            self.assertIsNotNone(controller.observe(WorkClass.AI, 59))
            self.assertEqual(controller.cap(WorkClass.AI), expected)


class AdmissionFallbackTests(unittest.TestCase):
    def test_outage_sheds_heavy_work_and_reserves_bounded_auth(self):
        from unittest.mock import Mock

        from redis.exceptions import ConnectionError

        from aisync.workload.admission import Admission

        redis = Mock()
        redis.eval.side_effect = ConnectionError("should never appear in logs")
        now = [0.0]
        budgets = {kind: Budget(8, 4) for kind in WorkClass}
        gate = Admission(redis, budgets, workers=2, lease_seconds=2, clock=lambda: now[0])
        with self.assertRaises(Overloaded):
            gate.acquire(WorkClass.AI, "heavy-tenant")
        auth = gate.acquire(WorkClass.AUTH, "light-tenant")
        with self.assertRaises(Overloaded):
            gate.acquire(WorkClass.AUTH, "light-tenant")
        gate.release(auth)
        gate.release(auth)
        auth = gate.acquire(WorkClass.AUTH, "light-tenant")
        gate.release(auth)
        redis.eval.assert_called_once()
        now[0] = 10
        redis.eval.side_effect = None
        redis.eval.return_value = 1
        gate.release(gate.acquire(WorkClass.AI, "heavy-tenant"))
