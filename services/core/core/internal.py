"""Internal service-to-service endpoints protected by per-caller service credentials."""

import hmac

from django.conf import settings
from rest_framework.exceptions import APIException, MethodNotAllowed
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from core.problems import problem_response


class ServiceUnauthorized(APIException):
    status_code = 401
    default_code = "SERVICE_UNAUTHORIZED"
    default_detail = "Service authentication failed."


class ServiceCredential(BasePermission):
    """Verify X-Service-Token in constant time. Never accepts user bearer tokens."""

    def has_permission(self, request: Request, view: APIView) -> bool:
        given = request.headers.get("X-Service-Token", "")
        expected = getattr(settings, "SERVICE_TOKEN_FROM_AUTH", "")
        if not expected or not given or not hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8")):
            raise ServiceUnauthorized()
        return True


class InternalView(APIView):
    """Base view for /internal/v1/* endpoints: service credential only, problem+json errors."""

    authentication_classes: tuple[type, ...] = ()
    permission_classes: tuple[type[BasePermission], ...] = (ServiceCredential,)

    def handle_exception(self, exc: Exception) -> Response:
        if isinstance(exc, ServiceUnauthorized):
            return problem_response(self.request._request, 401, "SERVICE_UNAUTHORIZED")
        if isinstance(exc, MethodNotAllowed):
            return problem_response(self.request._request, 405, "METHOD_NOT_ALLOWED")
        return super().handle_exception(exc)


# shortcut: T01 Slice 6 proof endpoint for auth -> core service credential;
# remove when T04 replaces it with /internal/v1/identity/resolve and /internal/v1/identity/events.
class ServiceCheckView(InternalView):
    """T01 Slice 6 proof endpoint for auth -> core service-credential verification."""

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"}, headers={"Cache-Control": "no-store"})
