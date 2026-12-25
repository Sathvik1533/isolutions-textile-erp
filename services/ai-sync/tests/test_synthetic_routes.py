"""FastAPI route tests for the TEMP synthetic feed, plus source-selection tests."""

from __future__ import annotations

import unittest
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.testclient import TestClient

from aisync.sources.base import ChangeSource
from aisync.sources.registry import SourceConfigError, select_source
from aisync.sources.synthetic import InMemorySource
from aisync.synthetic.feed import generate_dataset
from aisync.synthetic.routes import build_changes_router

START = datetime(2026, 1, 1, tzinfo=timezone.utc)
TENANT_A = "tenant-alpha"


def _client() -> TestClient:
    records = generate_dataset(7, [TENANT_A, "tenant-beta"], 15, START)
    app = FastAPI()
    app.include_router(build_changes_router(InMemorySource(records)))
    return TestClient(app)


class RouteTests(unittest.TestCase):
    def test_get_returns_200_json_with_schema_and_records(self) -> None:
        response = _client().get("/synthetic/v1/changes", params={"tenant_id": TENANT_A})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("application/json"))
        body = response.json()
        self.assertEqual(body["schema"], "TEMP-SYNTHETIC-v1")
        self.assertTrue(body["records"])
        self.assertTrue(all(r["tenant_id"] == TENANT_A for r in body["records"]))

    def test_pagination_works_end_to_end_over_http(self) -> None:
        client = _client()
        seen: list[str] = []
        params = {"tenant_id": TENANT_A, "page_size": "9"}
        for _ in range(200):
            body = client.get("/synthetic/v1/changes", params=params).json()
            seen.extend(r["record_id"] for r in body["records"])
            if not body["has_more"]:
                break
            params = {"tenant_id": TENANT_A, "page_size": "9", "cursor": body["next_cursor"]}
        self.assertEqual(len(seen), len(set(seen)))
        self.assertGreater(len(seen), 9)

    def test_missing_tenant_returns_problem_json_400(self) -> None:
        response = _client().get("/synthetic/v1/changes")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.headers["content-type"], "application/problem+json")
        self.assertEqual(response.json()["code"], "VALIDATION_ERROR")

    def test_unknown_parameter_returns_400(self) -> None:
        response = _client().get("/synthetic/v1/changes", params={"tenant_id": TENANT_A, "sort": "x"})
        self.assertEqual(response.status_code, 400)

    def test_request_id_header_is_echoed_when_valid(self) -> None:
        response = _client().get(
            "/synthetic/v1/changes",
            params={"tenant_id": "bad tenant"},
            headers={"x-request-id": "req-20261225-0002"},
        )
        self.assertEqual(response.json()["request_id"], "req-20261225-0002")

    def test_request_id_header_with_markup_is_replaced(self) -> None:
        response = _client().get(
            "/synthetic/v1/changes",
            params={"tenant_id": "bad tenant"},
            headers={"x-request-id": "<b>x</b>"},
        )
        self.assertEqual(response.json()["request_id"], "req-invalid")

    def test_other_methods_are_refused(self) -> None:
        response = _client().post("/synthetic/v1/changes", params={"tenant_id": TENANT_A})
        self.assertEqual(response.status_code, 405)


class SourceSelectionTests(unittest.TestCase):
    def _builders(self) -> dict:
        records = generate_dataset(1, [TENANT_A], 2, START)
        return {"synthetic": lambda: InMemorySource(records)}

    def test_defaults_to_synthetic_in_local(self) -> None:
        source = select_source({}, "local", self._builders())
        self.assertIsInstance(source, ChangeSource)
        self.assertEqual(source.name, "synthetic")

    def test_synthetic_is_refused_in_staging_and_production(self) -> None:
        for env in ("staging", "production"):
            with self.subTest(app_env=env), self.assertRaises(SourceConfigError):
                select_source({"SYNC_SOURCE": "synthetic"}, env, self._builders())

    def test_unknown_source_name_is_refused(self) -> None:
        for bad in ("erp_mssql", "", "SYNTHETIC", "synthetic; drop", "../x"):
            with self.subTest(source=bad), self.assertRaises(SourceConfigError):
                select_source({"SYNC_SOURCE": bad}, "local", self._builders())

    def test_real_source_not_registered_cannot_be_selected(self) -> None:
        with self.assertRaises(SourceConfigError):
            select_source({"SYNC_SOURCE": "erp_mssql"}, "production", self._builders())


if __name__ == "__main__":
    unittest.main()


class MountGuardTests(unittest.TestCase):
    def test_route_mounts_in_local_and_ci(self) -> None:
        from aisync.synthetic.routes import mount_changes_route

        records = generate_dataset(1, [TENANT_A], 2, START)
        for env in ("local", "ci"):
            with self.subTest(app_env=env):
                app = FastAPI()
                mount_changes_route(app, InMemorySource(records), env)
                self.assertEqual(TestClient(app).get("/synthetic/v1/changes", params={"tenant_id": TENANT_A}).status_code, 200)

    def test_route_is_refused_in_staging_and_production(self) -> None:
        from aisync.synthetic.routes import mount_changes_route

        records = generate_dataset(1, [TENANT_A], 2, START)
        for env in ("staging", "production", ""):
            with self.subTest(app_env=env), self.assertRaises(SourceConfigError):
                mount_changes_route(FastAPI(), InMemorySource(records), env)
