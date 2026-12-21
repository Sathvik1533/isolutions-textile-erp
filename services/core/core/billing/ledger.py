"""T19 credit ledger: hold credits before an AI task, then commit (one charge) or release (docs/briefs/T19.md).

Every write runs in the tenant's database inside `tenant_scope` and first takes a transaction-level advisory lock for
that tenant, so parallel reservations see each other's holds and parallel commits charge once. Transaction-level on
purpose: pooled connections are reused, so a session-level lock could outlive the request (T06.2).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db import connections
from django.db.models import Sum
from django.utils import timezone

from core.billing.models import GRANT_KINDS, CreditEntry, Reservation
from core.contracts import OPAQUE_ID_RE
from core.orgctx.repository import tenant_scope

MAX_RESERVATION = 10_000
MAX_GRANT = 1_000_000
DEFAULT_TTL = timedelta(minutes=15)


class InsufficientCredits(Exception):
    """Available credits (balance minus held) are fewer than asked; nothing was held."""


class ReservationConflict(Exception):
    """The task's reservation exists with other credits, or is already settled the other way."""


class ReservationNotFound(Exception):
    pass


@dataclass(frozen=True)
class Balance:
    credits: int
    reserved: int

    @property
    def available(self) -> int:
        return self.credits - self.reserved


def _opaque(value: object, name: str) -> str:
    if not isinstance(value, str) or not OPAQUE_ID_RE.fullmatch(value):
        raise ValueError(f"{name} must be 4 to 64 letters, digits, '.', '_', ':' or '-'")
    return value


def _lock(db: str, tenant_id: uuid.UUID) -> None:
    with connections[db].cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", ["billing:" + str(tenant_id)])


def _balance(db: str, tenant_id: uuid.UUID) -> Balance:
    credits = CreditEntry.objects.using(db).filter(tenant_id=tenant_id).aggregate(t=Sum("credits"))["t"]
    held = Reservation.objects.using(db).filter(tenant_id=tenant_id, state="held").aggregate(t=Sum("credits"))["t"]
    return Balance(credits or 0, held or 0)


def balance(tenant_id: uuid.UUID) -> Balance:
    with tenant_scope(tenant_id) as db:
        return _balance(db, tenant_id)


def grant(tenant_id: uuid.UUID, kind: str, credits: int, reference: str) -> bool:
    """Add credits once per (kind, reference). Returns False when that grant was already stored."""
    if kind not in GRANT_KINDS:
        raise ValueError(f"kind must be one of {', '.join(GRANT_KINDS)}")
    if type(credits) is not int or credits == 0 or abs(credits) > MAX_GRANT or (credits < 0 and kind != "adjustment"):
        raise ValueError("credits must be a whole number; only an adjustment may be negative")
    _opaque(reference, "reference")
    with tenant_scope(tenant_id) as db:
        _lock(db, tenant_id)
        entry, created = CreditEntry.objects.using(db).get_or_create(
            tenant_id=tenant_id, kind=kind, reference=reference, defaults={"credits": credits}
        )
        if entry.credits != credits:
            raise ValueError("this grant was already stored with other credits")
    return bool(created)


def reserve(
    tenant_id: uuid.UUID, task_id: str, credits: int, *, user_id: uuid.UUID, ttl: timedelta = DEFAULT_TTL
) -> Reservation:
    _opaque(task_id, "task_id")
    if type(credits) is not int or not 1 <= credits <= MAX_RESERVATION:
        raise ValueError(f"credits must be a whole number from 1 to {MAX_RESERVATION}")
    with tenant_scope(tenant_id) as db:
        _lock(db, tenant_id)
        found: Reservation | None = Reservation.objects.using(db).filter(tenant_id=tenant_id, task_id=task_id).first()
        if found is not None:
            if found.credits != credits:
                raise ReservationConflict(task_id)
            return found  # a retried reserve gets the same reservation, whatever happened to it since
        if _balance(db, tenant_id).available < credits:
            raise InsufficientCredits(task_id)
        held: Reservation = Reservation.objects.using(db).create(
            tenant_id=tenant_id, task_id=task_id, user_id=user_id, credits=credits, expires_at=timezone.now() + ttl
        )
        return held


def _settle(tenant_id: uuid.UUID, task_id: str, to: str) -> Reservation:
    _opaque(task_id, "task_id")
    with tenant_scope(tenant_id) as db:
        _lock(db, tenant_id)
        found: Reservation | None = Reservation.objects.using(db).filter(tenant_id=tenant_id, task_id=task_id).first()
        if found is None:
            raise ReservationNotFound(task_id)
        if found.state == to:
            return found
        if found.state != "held":
            raise ReservationConflict(task_id)
        if to == "committed":
            CreditEntry.objects.using(db).create(
                tenant_id=tenant_id, kind="charge", credits=-found.credits, reference=task_id
            )
        found.state, found.settled_at = to, timezone.now()
        found.save(using=db, update_fields=["state", "settled_at"])
        return found


def commit(tenant_id: uuid.UUID, task_id: str) -> Reservation:
    """The task produced a usable result: charge its held credits once."""
    return _settle(tenant_id, task_id, "committed")


def release(tenant_id: uuid.UUID, task_id: str) -> Reservation:
    """The task failed, was cancelled or was unusable: give its held credits back."""
    return _settle(tenant_id, task_id, "released")


def release_expired(tenant_id: uuid.UUID, *, now: datetime) -> int:
    """Release abandoned holds. A held reservation can still be committed until this releases it."""
    with tenant_scope(tenant_id) as db:
        _lock(db, tenant_id)
        released: int = (
            Reservation.objects.using(db)
            .filter(tenant_id=tenant_id, state="held", expires_at__lt=now)
            .update(state="released", settled_at=now)
        )
        return released
