"""Test-only URLconf adding temporary grant and cross-tenant routes without adding business models to core."""

from __future__ import annotations

import uuid

from django.urls import path
from rest_framework.request import Request
from rest_framework.response import Response

from core.identity.models import Grant
from core.identity.views import CoreAPIView
from core.orgctx.service import require_context
from core.problems import Problem
from core.urls import handler404, handler500
from core.urls import urlpatterns as core_urlpatterns

__all__ = ["handler404", "handler500", "urlpatterns"]


def require_grant(request: Request, permission: str) -> None:
    tenant_id = getattr(request, "tenant_id", None)
    if not Grant.objects.filter(user=request.user, tenant_id=tenant_id, permission=permission).exists():
        raise Problem(403, "PERMISSION_DENIED")


class TestGrantProtectedView(CoreAPIView):
    def get(self, request: Request) -> Response:
        require_grant(request, "reports.view")
        return Response({"tenant_id": str(request.tenant_id), "ok": True})


class TestTenantScopedView(CoreAPIView):
    def get(self, request: Request, tenant_id: uuid.UUID) -> Response:
        if tenant_id != getattr(request, "tenant_id", None):
            raise Problem(403, "TENANT_ACCESS_DENIED")
        require_grant(request, "reports.view")
        return Response({"tenant_id": str(tenant_id), "ok": True})


class TestContextProtectedView(CoreAPIView):
    """Stands in for every later business endpoint: it must call require_context, which revalidates live."""

    def get(self, request: Request) -> Response:
        ctx = require_context(request)
        return Response({"company": str(ctx.company_id), "branch": str(ctx.branch_id), "ok": True})


urlpatterns = [
    *core_urlpatterns,
    path("api/v1/test-grants/", TestGrantProtectedView.as_view()),
    path("api/v1/test-context/", TestContextProtectedView.as_view()),
    path("api/v1/test-tenants/<uuid:tenant_id>/grants/", TestTenantScopedView.as_view()),
]
