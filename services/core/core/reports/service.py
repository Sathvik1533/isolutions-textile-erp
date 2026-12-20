"""Report catalogue rules (T07): live grants decide visibility; every stored manifest is revalidated on read."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from core.identity.models import Grant, IdentityUser
from core.reports import manifest as mf
from core.reports import repository

log = logging.getLogger("core.reports")
RECENT_MAX = 10  # Mama: the last ten unique reports, per user and company


class NotFound(Exception):
    pass


def _granted(user: IdentityUser, tenant_id: uuid.UUID) -> set[str]:
    return set(Grant.objects.filter(user=user, tenant_id=tenant_id).values_list("permission", flat=True))


def _valid(row: dict[str, Any]) -> dict[str, Any] | None:
    """A stored manifest that no longer validates against the current registry is hidden (fail closed)."""
    try:
        m = mf.validate(row["manifest"])
    except mf.ManifestError as exc:
        log.warning("stored report manifest hidden", extra={"report_id": row["report_id"], "reason": str(exc)})
        return None
    return m if m["id"] == row["report_id"] else None


def catalogue(user: IdentityUser, tenant_id: uuid.UUID, company_id: uuid.UUID) -> dict[str, Any]:
    """Report groups, plus the user's favourites and recents in this company (T11), all by the same live check.

    A stored favourite or recent whose report is retired or no longer granted is hidden, not deleted (Mama).
    """
    granted = _granted(user, tenant_id)
    visible = [
        m for m in (_valid(r) for r in repository.current_definitions(tenant_id)) if m and m["permission"] in granted
    ]
    visible.sort(key=lambda m: (m["group"]["name"], m["group"]["id"], m["sort_order"], m["name"], m["id"]))
    groups: dict[str, dict[str, Any]] = {}
    for m in visible:
        g = groups.setdefault(m["group"]["id"], {**m["group"], "reports": []})
        g["reports"].append({"id": m["id"], "name": m["name"], "version": m["version"]})
    entry = {
        m["id"]: {"id": m["id"], "name": m["name"], "version": m["version"], "group_id": m["group"]["id"]}
        for m in visible
    }
    favourites, recents = repository.shortcuts(tenant_id, user.pk, company_id)
    return {
        "groups": list(groups.values()),
        "favourites": [entry[r] for r in favourites if r in entry],
        "recents": [entry[r] for r in recents if r in entry],
    }


def star(user: IdentityUser, tenant_id: uuid.UUID, company_id: uuid.UUID, report_id: str) -> None:
    visible_manifest(user, tenant_id, report_id)  # only a report the user may open now
    repository.star(tenant_id, user.pk, company_id, report_id)


def unstar(user: IdentityUser, tenant_id: uuid.UUID, company_id: uuid.UUID, report_id: str) -> None:
    """Allowed for hidden reports too: removing your own star reveals nothing."""
    if not mf.REPORT_ID.fullmatch(report_id):
        raise NotFound
    repository.unstar(tenant_id, user.pk, company_id, report_id)


def opened(user: IdentityUser, tenant_id: uuid.UUID, company_id: uuid.UUID, report_id: str) -> None:
    visible_manifest(user, tenant_id, report_id)
    repository.record_opened(tenant_id, user.pk, company_id, report_id, keep=RECENT_MAX)


def visible_manifest(user: IdentityUser, tenant_id: uuid.UUID, report_id: str) -> dict[str, Any]:
    """The full validated manifest, only if this user holds its permission now. Server-side use only."""
    if not mf.REPORT_ID.fullmatch(report_id):
        raise NotFound
    row = repository.current_definition(tenant_id, report_id)
    m = _valid(row) if row else None
    if m is None or m["permission"] not in _granted(user, tenant_id):
        raise NotFound  # unknown, retired, stale and unauthorised look the same
    return m


def manifest_for(user: IdentityUser, tenant_id: uuid.UUID, report_id: str) -> dict[str, Any]:
    return mf.client_view(visible_manifest(user, tenant_id, report_id))
