"""Change-source interface. Synthetic data and the real ERP source implement the same shape.

Anything that serves changes to the mobile client goes through this interface, so replacing
the synthetic source with the real one changes one registered builder, not the routes or the client.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from aisync.synthetic.feed import FeedPage


@runtime_checkable
class ChangeSource(Protocol):
    name: str
    schema_version: str

    def changes_since(self, tenant_id: str, cursor: str | None, page_size: int) -> FeedPage:
        """One page of changes for one tenant. Raises FeedError for refused input."""
        ...
