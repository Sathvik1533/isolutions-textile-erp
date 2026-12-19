"""T13a slice 1 rows that need no database: mapper registry (row 1), record validation, retries (row 5)."""

import random

import psycopg
import pytest

from aisync.sync.contracts import CanonicalRecord, validate_record
from aisync.sync.registry import MapperRegistry, UnknownMappingError
from aisync.sync.retry import SyncGaveUp, backoff_delays, run_with_retries
from tests.sync_fake import SOURCE, MapperV1, MapperV2


def test_known_version_maps_and_unknown_version_is_refused() -> None:
    registry = MapperRegistry()
    registry.register(MapperV1())
    assert registry.get(SOURCE, 1).mapping_version == "fake-v1"
    with pytest.raises(UnknownMappingError):
        registry.get(SOURCE, 2)  # fail closed: no guessing with the v1 mapping
    with pytest.raises(UnknownMappingError):
        registry.get("other-erp", 1)
    registry.register(MapperV2())  # control: once registered, v2 maps
    assert registry.get(SOURCE, 2).mapping_version == "fake-v2"


def test_registering_the_same_source_and_version_twice_is_refused() -> None:
    registry = MapperRegistry()
    registry.register(MapperV1())
    with pytest.raises(ValueError):
        registry.register(MapperV1())


def _record(key: str = "INV-0001", **overrides: object) -> CanonicalRecord:
    values: dict[str, object] = {
        "entity": "invoice",
        "record_key": key,
        "version": 1,
        "deleted": False,
        "fields": {"amount": "10.00"},
    }
    values.update(overrides)
    return CanonicalRecord(**values)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "record",
    [
        _record("INV-١٢٣"),  # Arabic-Indic digits look like digits to str.isdigit and \d
        _record("INV-0001\n"),  # a trailing newline passes a naive `$` regex
        _record(""),
        _record("x" * 129),
        _record(version=0),
        _record(entity="Invoice Table"),
        _record(fields={"amount": 10}),
    ],
)
def test_invalid_canonical_records_are_named_not_accepted(record: CanonicalRecord) -> None:
    assert validate_record(record) is not None


def test_a_valid_record_passes_validation() -> None:
    assert validate_record(_record()) is None  # control for the rejections above


def test_backoff_is_capped_exponential_with_jitter() -> None:
    delays = backoff_delays(8, base=0.5, cap=4.0, rng=random.Random(7))
    assert len(delays) == 8
    assert all(0 <= d <= min(4.0, 0.5 * 2**i) for i, d in enumerate(delays))
    assert len(set(delays)) == len(delays)  # jittered, not a fixed schedule
    assert backoff_delays(8, base=0.5, cap=4.0, rng=random.Random(7)) == delays  # deterministic for a seed


def test_retries_stop_at_the_cap_and_report_it() -> None:
    slept: list[float] = []
    calls = 0

    def always_down() -> None:
        nonlocal calls
        calls += 1
        raise psycopg.OperationalError("database down")

    with pytest.raises(SyncGaveUp):
        run_with_retries(always_down, max_attempts=4, sleep=slept.append, rng=random.Random(1))
    assert calls == 4 and len(slept) == 3  # no sleep after the last attempt, no endless loop


def test_retries_recover_when_the_fault_clears_and_do_not_retry_other_errors() -> None:
    attempts = iter([psycopg.OperationalError("blip"), None])

    def flaky() -> str:
        error = next(attempts)
        if error:
            raise error
        return "done"

    assert run_with_retries(flaky, max_attempts=3, sleep=lambda _s: None, rng=random.Random(1)) == "done"
    with pytest.raises(ValueError):  # a programming error is not retried
        run_with_retries(lambda: int("x"), max_attempts=3, sleep=lambda _s: None, rng=random.Random(1))
