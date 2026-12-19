"""Report and feature permission check every business endpoint calls (T06.1). Deny by default, read live.

The tenant comes from the verified token (request.tenant_id), never from the client. No caching: a revoked grant is
refused on the very next request; the token's `pep` claim is only a hint for clients and is never consulted here.
"""

from __future__ import annotations

import psycopg
import psycopg_pool
from django.db import DatabaseError
from rest_framework.request import Request

from core.identity.models import Grant, IdentityUser
from core.problems import Problem

AUTH_DB_ERRORS = (DatabaseError, psycopg.OperationalError, psycopg_pool.PoolTimeout)


def require_permission(request: Request, permission: str) -> None:
    user = request.user
    tenant_id = getattr(request, "tenant_id", None)
    if tenant_id is None or not isinstance(user, IdentityUser):
        raise Problem(403, "PERMISSION_DENIED")
    try:
        allowed = Grant.objects.filter(user=user, tenant_id=tenant_id, permission=permission).exists()
    except AUTH_DB_ERRORS:
        raise Problem(503, "AUTH_UNAVAILABLE") from None
    if not allowed:
        raise Problem(403, "PERMISSION_DENIED")
