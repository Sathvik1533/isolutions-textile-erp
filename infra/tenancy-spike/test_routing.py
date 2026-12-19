"""Safety contracts for the isolated CX5 prototype."""

import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import UUID

from routing import BudgetExhausted, Route, TenantPools, resolve_route

TENANT = "abcdef00-0000-4000-8000-000000000001"
OTHER = "abcdef00-0000-4000-8000-000000000002"


class Connection:
    closed = False
    broken = False

    def __init__(self):
        self.commands = []
        self.fail_reset = False

    def rollback(self):
        self.commands.append("ROLLBACK")

    def execute(self, sql):
        if self.fail_reset:
            raise RuntimeError("reset failed")
        self.commands.append(sql)

    def close(self):
        self.closed = True


class RoutingTests(unittest.TestCase):
    def test_only_verified_tid_selects_the_registry_route(self):
        route = Route(UUID(TENANT), "active")
        self.assertEqual(
            resolve_route(
                {
                    "tid": TENANT,
                    "tenant_id": OTHER,
                    "host": "forged",
                    "database": "forged",
                },
                {route.tenant: route},
            ),
            route,
        )
        for invalid in (
            "",
            TENANT.upper(),
            TENANT + "\n",
            "\u0661" * 36,
            "a" * 65,
            OTHER,
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                resolve_route({"tid": invalid}, {route.tenant: route})
        with self.assertRaises(ValueError):
            resolve_route(
                {"tid": TENANT}, {route.tenant: Route(route.tenant, "disabled")}
            )

    def test_budget_counts_idle_and_active_and_reserves_a_light_slot(self):
        ticks = [0.0]
        pool = TenantPools(lambda _: Connection(), 2, 1, 5, lambda: ticks[0])
        heavy = Route(UUID(TENANT), "active")
        light = Route(UUID(OTHER), "active")
        with pool.lease(heavy) as heavy_connection:
            with self.assertRaises(BudgetExhausted), pool.lease(heavy):
                self.fail("heavy tenant exceeded its cap")
            with pool.lease(light):
                self.assertEqual(pool.counts(), (2, 0))
        self.assertEqual(pool.counts(), (0, 2))
        ticks[0] = 5
        pool.evict_idle()
        self.assertEqual(pool.counts(), (0, 0))
        self.assertTrue(heavy_connection.closed)

    def test_reset_before_reuse_and_discard_if_reset_fails(self):
        pool = TenantPools(lambda _: Connection(), 2, 1, 5)
        route = Route(UUID(TENANT), "active")
        with pool.lease(route) as connection:
            pass
        self.assertEqual(connection.commands, ["ROLLBACK", "DISCARD ALL"])
        with pool.lease(route) as reused:
            self.assertIs(reused, connection)
            reused.fail_reset = True
        self.assertTrue(connection.closed)
        with pool.lease(route) as replacement:
            self.assertIsNot(replacement, connection)

    def test_inflight_connect_reserves_global_capacity_and_connect_failure_releases_it(
        self,
    ):
        entered = Event()
        release = Event()

        def connect(_):
            entered.set()
            if not release.wait(2):
                raise RuntimeError("test wait expired")
            raise OSError("injected database failure")

        pool = TenantPools(connect, 1, 1, 5)
        first = Route(UUID(TENANT), "active")
        second = Route(UUID(OTHER), "active")

        def checkout():
            with pool.lease(first):
                self.fail("failed connection unexpectedly leased")

        with ThreadPoolExecutor(max_workers=1) as executor:
            pending = executor.submit(checkout)
            try:
                self.assertTrue(entered.wait(2))
                with (
                    self.assertRaisesRegex(BudgetExhausted, "Shared"),
                    pool.lease(second),
                ):
                    self.fail("second connection exceeded the shared budget")
            finally:
                release.set()
            with self.assertRaises(OSError):
                pending.result(timeout=2)
        self.assertEqual(pool.counts(), (0, 0))
