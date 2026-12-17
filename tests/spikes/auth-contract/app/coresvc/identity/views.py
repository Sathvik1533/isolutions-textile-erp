"""Spike endpoints: a tenant-scoped business API plus the internal identity contract used by the auth service."""
import hmac

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from . import runtime
from .models import Grant, IdentityOutbox, IdentityUser, Membership, ProcessedEvent, Report, Tenant
from .problems import Problem, request_id_of


# ---------- business API (user JWT) ----------
class CoreAPIView(APIView):
    def finalize_response(self, request, response, *args, **kwargs):
        user = getattr(request, "user", None)
        if isinstance(user, IdentityUser):
            # Clients compare this with their copy and refresh affected screens (F04). Never a substitute for checks.
            response["X-Permission-Epoch"] = str(IdentityUser.objects.filter(pk=user.pk)
                                                 .values_list("permission_epoch", flat=True).first())
        return super().finalize_response(request, response, *args, **kwargs)


def require_grant(request, permission: str) -> None:
    if not Grant.objects.filter(user=request.user, tenant_id=request.tenant_id, permission=permission).exists():
        raise Problem(403, "PERMISSION_DENIED")


class ReportList(CoreAPIView):
    def get(self, request):
        require_grant(request, "reports.view")  # tenant from the token; any X-Tenant-ID header is ignored
        names = list(Report.objects.filter(tenant_id=request.tenant_id).values_list("name", flat=True))
        return Response({"tenant_id": str(request.tenant_id), "reports": names})


class TenantReportList(CoreAPIView):
    def get(self, request, tenant_id):
        if tenant_id != request.tenant_id:
            raise Problem(403, "TENANT_ACCESS_DENIED")
        require_grant(request, "reports.view")
        return Response({"reports": list(Report.objects.filter(tenant_id=tenant_id).values_list("name", flat=True))})


class SyncStatus(CoreAPIView):
    background = True  # polling: does not count as user activity, never extends the 15-minute idle timer

    def get(self, request):
        return Response({"status": "ok"})


# ---------- internal identity contract (service credential, no user JWT) ----------
class ServiceCredential(BasePermission):
    def has_permission(self, request, view):
        given = request.headers.get("X-Service-Token", "")
        expected = settings.AUTH_CONTRACT["SERVICE_TOKEN"]
        if not expected or not hmac.compare_digest(given.encode(), expected.encode()):
            raise Problem(401, "SERVICE_UNAUTHORIZED")
        return True


class InternalView(APIView):
    authentication_classes: list = []
    permission_classes = [ServiceCredential]


class IdentityResolve(InternalView):
    def post(self, request):
        ref, site = request.data.get("erp_user_ref"), request.data.get("site")
        if not isinstance(ref, str) or not isinstance(site, str):
            raise Problem(400, "VALIDATION_ERROR")
        user = IdentityUser.objects.filter(erp_user_ref=ref, site=site, is_active=True, is_deleted=False).first()
        tenant = Tenant.objects.filter(site=site).first()
        if user is None or tenant is None or not Membership.objects.filter(user=user, tenant=tenant,
                                                                           is_active=True).exists():
            raise Problem(404, "NOT_FOUND")
        return Response({"user_id": str(user.pk), "tenant_id": str(tenant.pk),
                         "cep": user.credential_epoch, "pep": user.permission_epoch})


class IdentityState(InternalView):
    def get(self, request, user_id):
        tenant = request.query_params.get("tenant")
        user = IdentityUser.objects.filter(pk=user_id).first()
        active = bool(user and user.is_active and not user.is_deleted and tenant and
                      Membership.objects.filter(user=user, tenant_id=tenant, is_active=True).exists())
        if not active:
            return Response({"active": False})
        return Response({"active": True, "cep": user.credential_epoch, "pep": user.permission_epoch})


class IdentityEvent(InternalView):
    """ERP identity events delivered by sync ingestion: credential_changed | deactivated. Idempotent by event_id."""

    def post(self, request):
        event_id, kind = request.data.get("event_id"), request.data.get("type")
        ref, site = request.data.get("erp_user_ref"), request.data.get("site")
        if kind not in ("credential_changed", "deactivated") or not all(isinstance(v, str) for v in (event_id, ref, site)):
            raise Problem(400, "VALIDATION_ERROR")
        with transaction.atomic():
            _, created = ProcessedEvent.objects.get_or_create(event_id=event_id)
            if created:
                user = IdentityUser.objects.select_for_update().filter(erp_user_ref=ref, site=site).first()
                if user is not None:
                    updates = {"credential_epoch": F("credential_epoch") + 1}
                    if kind == "deactivated":
                        updates["is_active"] = False
                    IdentityUser.objects.filter(pk=user.pk).update(**updates)
                    IdentityOutbox.objects.create(user_id=user.pk, reason=kind, event_id=event_id)
        deliver_outbox(request_id_of(request))  # Django's epoch already blocks old tokens even if this fails
        return Response({"accepted": True, "duplicate": not created})


def deliver_outbox(request_id: str) -> int:
    """Send pending revoke-all requests (production: Celery task with exponential backoff and jitter)."""
    delivered = 0
    for item in IdentityOutbox.objects.filter(delivered_at__isnull=True).order_by("id")[:100]:
        IdentityOutbox.objects.filter(pk=item.pk).update(attempts=F("attempts") + 1)
        try:
            runtime.call_auth("POST", f"/internal/v1/users/{item.user_id}/revoke-all", request_id,
                              json={"reason": item.reason, "event_id": item.event_id})
        except Problem:
            break  # auth service unavailable: stop now, retry later
        IdentityOutbox.objects.filter(pk=item.pk).update(delivered_at=timezone.now())
        delivered += 1
    return delivered
