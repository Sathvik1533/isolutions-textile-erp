"""Internal service-to-service base view protected by per-caller service credentials."""

from __future__ import annotations

import hmac
from typing import ClassVar

from django.conf import settings
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView

from core.problems import Problem


class ServiceCredential(BasePermission):
    """Verify X-Service-Token in constant time. Never accepts user bearer tokens."""

    def has_permission(self, request: Request, view: APIView) -> bool:
        given = request.headers.get("X-Service-Token", "")
        expected = getattr(settings, "SERVICE_TOKEN_FROM_AUTH", "")
        if not expected or not given or not hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8")):
            raise Problem(401, "SERVICE_UNAUTHORIZED")
        return True


class InternalView(APIView):
    """Base view for /internal/v1/* endpoints: service credential only, problem+json errors."""

    authentication_classes: ClassVar[tuple[type, ...]] = ()
    permission_classes: ClassVar[tuple[type[BasePermission], ...]] = (ServiceCredential,)
