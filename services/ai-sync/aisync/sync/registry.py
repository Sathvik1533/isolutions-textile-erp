"""Mapper registry keyed by (source, schema_version). An unknown version is refused, never mapped by a guess."""

from aisync.sync.contracts import Mapper


class UnknownMappingError(LookupError):
    """No mapping is registered for this source and schema version: synchronization stops before the record."""


class MapperRegistry:
    def __init__(self) -> None:
        self._mappers: dict[tuple[str, int], Mapper] = {}

    def register(self, mapper: Mapper) -> None:
        key = (mapper.source, mapper.schema_version)
        if key in self._mappers:
            raise ValueError(f"a mapper is already registered for {key}")
        self._mappers[key] = mapper

    def get(self, source: str, schema_version: int) -> Mapper:
        try:
            return self._mappers[(source, schema_version)]
        except KeyError:
            raise UnknownMappingError(f"no mapping for source {source!r} schema version {schema_version}") from None
