"""Core protected endpoints (/api/v1/me, /api/v1/sync-status/) and internal identity contract."""

from __future__ import annotations

import uuid
from typing import Any

import psycopg
import psycopg_pool
from django.db import DatabaseError, transaction
from django.db.models import F
from django.http import HttpResponseBase
from django.utils import timezone
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from core.identity import runtime
from core.identity.models import IdentityOutbox, IdentityUser, Membership, ProcessedEvent, Tenant
from core.internal import InternalView
from core.problems import Problem, request_id_of

AUTH_DB_ERRORS = (DatabaseError, psycopg.OperationalError, psycopg_pool.PoolTimeout)
NO_STORE = {"Cache-Control": "no-store"}


def _valid_ref(value: Any, *, max_len: int) -> str | None:
    if not isinstance(value, str) or not value or len(value) > max_len:
        return None
    if any(ch.isspace() for ch in value):
        return None
    return value


def _reported_epoch(user: IdentityUser, tenant_id: Any) -> int:
    from core.orgctx.service import permission_epoch

    fresh = IdentityUser.objects.get(pk=user.pk)  # live control-plane value, not the copy loaded at authentication
    return permission_epoch(fresh, tenant_id)


class CoreAPIView(APIView):
    """Base view for user-authenticated core APIs: attaches the live X-Permission-Epoch header (DECISIONS #73)."""

    def finalize_response(self, request: Request, response: Response, *args: Any, **kwargs: Any) -> HttpResponseBase:
        from core.tenancy import TenantBusy, TenantUnavailable

        user = getattr(request, "user", None)
        tenant_id = getattr(request, "tenant_id", None)
        if isinstance(user, IdentityUser) and tenant_id is not None and "X-Permission-Epoch" not in response:
            try:
                pep = _reported_epoch(user, tenant_id)
            except (*AUTH_DB_ERRORS, IdentityUser.DoesNotExist, TenantBusy, TenantUnavailable):
                pep = None  # never report a smaller, stale epoch; the client keeps its last value
            raw_request = getattr(request, "_request", None)
            if pep is not None:
                response["X-Permission-Epoch"] = str(pep)
            if raw_request is not None:
                raw_request._identity_permission_epoch = pep
        return super().finalize_response(request, response, *args, **kwargs)


class MeView(CoreAPIView):
    """Foreground activity endpoint returning the authenticated user, tenant and live permission epoch."""

    def get(self, request: Request) -> Response:
        user = request.user
        if not isinstance(user, IdentityUser):
            raise Problem(401, "AUTH_REQUIRED")
        tenant_id = getattr(request, "tenant_id", None)
        try:
            pep = _reported_epoch(user, tenant_id)
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        response = Response(
            {
                "user_id": str(user.pk),
                "tenant_id": str(tenant_id),
                "display_name": user.display_name,
                "permission_epoch": pep,
            },
            headers=NO_STORE,
        )
        response["X-Permission-Epoch"] = str(pep)  # the same number as the body
        return response


class SyncStatusView(CoreAPIView):
    """Background polling endpoint: does not extend the 15-minute idle session timer."""

    background = True

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"}, headers=NO_STORE)


class IdentityResolveView(InternalView):
    """Resolve an ERP (site, erp_user_ref) pair to an active cloud IdentityUser + Tenant."""

    def post(self, request: Request) -> Response:
        data = request.data if isinstance(request.data, dict) else {}
        ref = _valid_ref(data.get("erp_user_ref"), max_len=64)
        site = _valid_ref(data.get("site"), max_len=64)
        if ref is None or site is None:
            raise Problem(400, "VALIDATION_ERROR")
        try:
            user = IdentityUser.objects.filter(erp_user_ref=ref, site=site, is_active=True, is_deleted=False).first()
            tenant = Tenant.objects.filter(site=site).first()
            if (
                user is None
                or tenant is None
                or not Membership.objects.filter(user=user, tenant=tenant, is_active=True).exists()
            ):
                raise Problem(404, "NOT_FOUND")
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        return Response(
            {
                "user_id": str(user.pk),
                "tenant_id": str(tenant.pk),
                "cep": user.credential_epoch,
                "pep": user.permission_epoch,
            },
            headers=NO_STORE,
        )


class IdentityStateView(InternalView):
    """Check whether a user remains active with an active membership for the given tenant."""

    def get(self, request: Request, user_id: uuid.UUID) -> Response:
        tenant_raw = request.query_params.get("tenant")
        try:
            tenant_uuid = uuid.UUID(tenant_raw) if isinstance(tenant_raw, str) and tenant_raw else None
        except ValueError:
            tenant_uuid = None
        if tenant_uuid is None:
            return Response({"active": False}, headers=NO_STORE)
        try:
            user = IdentityUser.objects.filter(pk=user_id).first()
            active = bool(
                user
                and user.is_active
                and not user.is_deleted
                and Membership.objects.filter(user=user, tenant_id=tenant_uuid, is_active=True).exists()
            )
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None
        if not active or user is None:
            return Response({"active": False}, headers=NO_STORE)
        return Response(
            {"active": True, "cep": user.credential_epoch, "pep": user.permission_epoch},
            headers=NO_STORE,
        )


class IdentityEventView(InternalView):
    """ERP identity events: credential_changed | deactivated. Idempotent by event_id."""

    def post(self, request: Request) -> Response:
        data = request.data if isinstance(request.data, dict) else {}
        event_id = _valid_ref(data.get("event_id"), max_len=100)
        kind = data.get("type")
        ref = _valid_ref(data.get("erp_user_ref"), max_len=64)
        site = _valid_ref(data.get("site"), max_len=64)
        if kind not in ("credential_changed", "deactivated") or event_id is None or ref is None or site is None:
            raise Problem(400, "VALIDATION_ERROR")

        try:
            with transaction.atomic():
                _, created = ProcessedEvent.objects.get_or_create(event_id=event_id)
                if created:
                    user = IdentityUser.objects.select_for_update().filter(erp_user_ref=ref, site=site).first()
                    if user is not None:
                        updates: dict[str, Any] = {"credential_epoch": F("credential_epoch") + 1}
                        if kind == "deactivated":
                            updates["is_active"] = False
                        IdentityUser.objects.filter(pk=user.pk).update(**updates)
                        IdentityOutbox.objects.create(user_id=user.pk, reason=kind, event_id=event_id)
        except AUTH_DB_ERRORS:
            raise Problem(503, "AUTH_UNAVAILABLE") from None

        # Epoch bump is committed; outbox delivery is best-effort and retried if auth is unavailable.
        deliver_outbox(request_id_of(request))
        return Response({"accepted": True, "duplicate": not created}, headers=NO_STORE)


def deliver_outbox(request_id: str) -> int:
    """Deliver pending revoke-all requests to services/auth (stops on first auth outage)."""
    delivered = 0
    for item in IdentityOutbox.objects.filter(delivered_at__isnull=True).order_by("id")[:100]:
        IdentityOutbox.objects.filter(pk=item.pk).update(attempts=F("attempts") + 1)
        try:
            response = runtime.call_auth(
                "POST",
                f"/internal/v1/users/{item.user_id}/revoke-all",
                request_id,
                json={"reason": item.reason, "event_id": item.event_id},
            )
            if response.status_code != 200:
                break
        except Problem:
            break
        IdentityOutbox.objects.filter(pk=item.pk).update(delivered_at=timezone.now())
        delivered += 1
    return delivered
