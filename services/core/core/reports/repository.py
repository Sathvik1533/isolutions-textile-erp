"""Database access for reports. The ONLY module that queries reports tables.

Reads run as the tenant's runtime role inside `tenant_scope` (row-level security). Definitions and pieces are
read-only for it; snapshots are inserted and deleted, never updated. Publishing and retiring are operator actions on
the tenant's admin alias, still with app.tenant_id set so FORCE RLS holds. Search queries are ORM only: field names
come from the code-owned source registry, values are bound parameters (DECISIONS #63, never SQL text).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import psycopg
from django.db import IntegrityError, OperationalError, connections, transaction
from django.db.models import Count, Lookup, Max, Min, Model, Q, QuerySet, Sum
from django.utils import timezone

from core import tenancy
from core.identity.models import Tenant
from core.orgctx.models import ContextSelection
from core.orgctx.repository import tenant_scope
from core.reports.models import Favourite, Piece, Preference, Recent, ReportDefinition, Snapshot


class VersionConflict(Exception):
    pass


class UnknownReport(Exception):
    pass


class SearchTimeout(Exception):
    pass


class Superseded(Exception):
    pass


MODELS: dict[str, type[Model]] = {"piece_stock": Piece}  # source name -> its vetted backing table


def current_definitions(tenant_id: uuid.UUID) -> list[dict[str, Any]]:
    """The highest version of every report that is not retired. Bounded by the tenant's report count."""
    with tenant_scope(tenant_id) as db:
        rows = list(
            ReportDefinition.objects.using(db)
            .filter(tenant_id=tenant_id)
            .order_by("report_id", "-version")
            .distinct("report_id")
            .values("report_id", "manifest", "retired_at")
        )
    return [r for r in rows if r["retired_at"] is None]


def current_definition(tenant_id: uuid.UUID, report_id: str) -> dict[str, Any] | None:
    with tenant_scope(tenant_id) as db:
        row = (
            ReportDefinition.objects.using(db)
            .filter(tenant_id=tenant_id, report_id=report_id)
            .order_by("-version")
            .values("report_id", "manifest", "retired_at")
            .first()
        )
    return row if row is not None and row["retired_at"] is None else None


@contextmanager
def _admin_scope(tenant: Tenant) -> Iterator[str]:
    alias = tenancy.admin_alias(str(tenant.db_name))
    try:
        with transaction.atomic(using=alias), connections[alias].cursor() as cursor:
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant.pk)])
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext('reports_publish'))")  # one publisher at a time
            yield alias
    finally:
        connections[alias].close()


def publish(tenant: Tenant, manifest: dict[str, Any]) -> None:
    """Store a validated manifest. The version must be above every existing version of that report, retired or not."""
    with _admin_scope(tenant) as db:
        rows = ReportDefinition.objects.using(db).filter(tenant_id=tenant.pk, report_id=manifest["id"])
        top = rows.aggregate(top=Max("version"))["top"] or 0
        if manifest["version"] <= top:
            raise VersionConflict
        try:
            ReportDefinition.objects.using(db).create(
                tenant_id=tenant.pk,
                report_id=manifest["id"],
                version=manifest["version"],
                permission=manifest["permission"],
                manifest=manifest,
            )
        except IntegrityError:
            raise VersionConflict from None


def retire(tenant: Tenant, report_id: str) -> None:
    with _admin_scope(tenant) as db:
        rows = ReportDefinition.objects.using(db).filter(tenant_id=tenant.pk, report_id=report_id)
        if not rows.exists():
            raise UnknownReport
        rows.filter(retired_at__isnull=True).update(retired_at=timezone.now())


def decimal_places(source: str, field: str) -> int:
    return int(MODELS[source]._meta.get_field(field).decimal_places)


def _rows_query(
    db: str, source: str, tenant_id: uuid.UUID, sel: ContextSelection, conditions: list[Q]
) -> QuerySet[Any]:
    """Rows of the selected company and branch (and outlet when one is selected), narrowed by validated filters."""
    scope = Q(tenant_id=tenant_id, company_id=sel.company_id, branch_id=sel.branch_id)
    if sel.outlet_id is not None:
        scope &= Q(outlet_id=sel.outlet_id)
    return MODELS[source].objects.using(db).filter(scope, *conditions)


@contextmanager
def _deadline_scope(tenant_id: uuid.UUID, timeout_ms: int) -> Iterator[str]:
    """tenant_scope with a transaction-local statement deadline; an overrun becomes SearchTimeout."""
    try:
        with tenant_scope(tenant_id) as db:
            with connections[db].cursor() as cursor:
                cursor.execute("SELECT set_config('statement_timeout', %s, true)", [f"{timeout_ms}ms"])
            yield db
    except OperationalError as exc:
        if isinstance(exc.__cause__, psycopg.errors.QueryCanceled):
            raise SearchTimeout from None
        raise


class _AnyUUID(Lookup):  # type: ignore[misc]  # Django is untyped here
    """`id__any=[...]`: `id = ANY(%s::uuid[])` with the whole list as ONE array parameter (an IN list needs one per id,
    and PostgreSQL allows at most 65,535). Values stay bound parameters; no SQL text is built from input."""

    lookup_name = "any"
    prepare_rhs = False

    def as_sql(self, compiler: Any, connection: Any) -> tuple[str, list[Any]]:
        lhs, lhs_params = self.process_lhs(compiler, connection)
        return f"{lhs} = ANY(%s::uuid[])", [*lhs_params, list(self.rhs)]


for _model in MODELS.values():
    _model._meta.get_field("id").register_lookup(_AnyUUID)


def _in_ids(ids: list[uuid.UUID]) -> Q:
    return Q(id__any=ids)


@dataclass(frozen=True)
class Found:
    rows: list[dict[str, Any]]  # id plus the summary fields, in result order, at most limit + 1
    page: list[dict[str, Any]]  # id plus the page fields for the first page_size rows, same order
    watermark: datetime


def search(
    tenant_id: uuid.UUID,
    source: str,
    sel: ContextSelection,
    conditions: list[Q],
    *,
    order_by: list[str],
    summary_fields: list[str],
    page_fields: list[str],
    page_size: int,
    limit: int,
    timeout_ms: int,
) -> Found:
    """One read transaction under a statement deadline: ordered ids with the summary fields, then the first page."""
    with _deadline_scope(tenant_id, timeout_ms) as db, connections[db].cursor() as cursor:
        cursor.execute("SELECT now()")
        watermark = cursor.fetchone()[0]
        qs = _rows_query(db, source, tenant_id, sel, conditions)
        rows = list(qs.order_by(*order_by, "id").values("id", *summary_fields)[: limit + 1])
        first = [r["id"] for r in rows[:page_size]]
        by_id = {r["id"]: r for r in MODELS[source].objects.using(db).filter(id__in=first).values("id", *page_fields)}
    return Found(rows=rows, page=[by_id[i] for i in first if i in by_id], watermark=watermark)


def option_values(
    tenant_id: uuid.UUID, source: str, sel: ContextSelection, field: str, conditions: list[Q], limit: int
) -> list[Any]:
    """Distinct values of one field in scope, sorted, at most limit + 1 (the caller reports truncation)."""
    with tenant_scope(tenant_id) as db:
        qs = _rows_query(db, source, tenant_id, sel, conditions)
        return list(qs.order_by(field).values_list(field, flat=True).distinct()[: limit + 1])


def replace_snapshot(snapshot: Snapshot, *, purge: int) -> None:
    """Store the snapshot unless a search with an equal or higher search_seq already stored one (late response).

    Serialised per user, session, report and context (T11: each context keeps its own result); also deletes up to
    `purge` expired snapshots of the tenant.
    """
    slot = {
        "user_id": snapshot.user_id,
        "session_id": snapshot.session_id,
        "report_id": snapshot.report_id,
        "company_id": snapshot.company_id,
        "branch_id": snapshot.branch_id,
        "outlet_id": snapshot.outlet_id,
        "financial_year_id": snapshot.financial_year_id,
    }
    with tenant_scope(snapshot.tenant_id) as db, connections[db].cursor() as cursor:
        cursor.execute(
            "SELECT pg_advisory_xact_lock(hashtext(%s))", ["report-snapshot:" + ":".join(map(str, slot.values()))]
        )
        mine = Snapshot.objects.using(db).filter(**slot)  # outlet_id=None matches IS NULL
        stored = mine.values_list("search_seq", flat=True).first()
        if stored is not None and stored >= snapshot.search_seq:
            raise Superseded
        mine.delete()
        expired = Snapshot.objects.using(db).filter(expires_at__lt=snapshot.watermark).values("id")[:purge]
        Snapshot.objects.using(db).filter(id__in=expired).delete()
        snapshot.save(using=db, force_insert=True)


def load_snapshot(
    tenant_id: uuid.UUID, snapshot_id: uuid.UUID, user_id: uuid.UUID, session_id: uuid.UUID
) -> Snapshot | None:
    """Only the owner's snapshot, in the same device session; anything else is None (callers answer 404)."""
    with tenant_scope(tenant_id) as db:
        found: Snapshot | None = (
            Snapshot.objects.using(db).filter(pk=snapshot_id, user_id=user_id, session_id=session_id).first()
        )
    return found


def live_rows(
    tenant_id: uuid.UUID,
    source: str,
    sel: ContextSelection,
    conditions: list[Q],
    ids: list[uuid.UUID],
    fields: list[str],
) -> list[dict[str, Any]]:
    """The rows among `ids` that still exist, are in scope and still match, in the order of `ids`."""
    with tenant_scope(tenant_id) as db:
        qs = _rows_query(db, source, tenant_id, sel, conditions).filter(id__in=ids)
        by_id = {r["id"]: r for r in qs.values("id", *fields)}
    return [by_id[i] for i in ids if i in by_id]


def nearest_live(
    tenant_id: uuid.UUID,
    source: str,
    sel: ContextSelection,
    conditions: list[Q],
    ids: list[uuid.UUID],
    index: int,
    chunk: int,
) -> int | None:
    """Position of ids[index] if still valid, else of the next valid row after it, else the previous one before it."""
    with tenant_scope(tenant_id) as db:
        qs = _rows_query(db, source, tenant_id, sel, conditions)

        def live(part: list[uuid.UUID]) -> set[uuid.UUID]:
            return set(qs.filter(id__in=part).values_list("id", flat=True))

        for start in range(index, len(ids), chunk):
            part = ids[start : start + chunk]
            ok = live(part)
            for j, row_id in enumerate(part):
                if row_id in ok:
                    return start + j
        for end in range(index, 0, -chunk):
            start = max(0, end - chunk)
            part = ids[start:end]
            ok = live(part)
            for j in range(len(part) - 1, -1, -1):
                if part[j] in ok:
                    return start + j
    return None


def load_preferences(tenant_id: uuid.UUID, user_id: uuid.UUID, report_id: str) -> dict[str, Any]:
    with tenant_scope(tenant_id) as db:
        saved = (
            Preference.objects.using(db).filter(user_id=user_id, report_id=report_id).values_list("saved", flat=True)
        )
        return dict(saved.first() or {})


def update_preferences(
    tenant_id: uuid.UUID, user_id: uuid.UUID, report_id: str, change: Callable[[dict[str, Any]], dict[str, Any]]
) -> dict[str, Any]:
    """Read, change and store in one transaction, one writer per user and report. `change` may raise: nothing stored."""
    with tenant_scope(tenant_id) as db, connections[db].cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [f"report-preference:{user_id}:{report_id}"])
        row = Preference.objects.using(db).filter(user_id=user_id, report_id=report_id).first()
        saved = change(dict(row.saved) if row else {})
        if row is None:
            Preference.objects.using(db).create(tenant_id=tenant_id, user_id=user_id, report_id=report_id, saved=saved)
        else:
            row.saved = saved
            row.save(using=db, update_fields=["saved", "updated_at"])
    return saved


def group_totals(
    tenant_id: uuid.UUID,
    source: str,
    sel: ContextSelection,
    conditions: list[Q],
    ids: list[uuid.UUID],
    dims: list[str],
    *,
    sums: list[str],
    mins: list[str],
    maxs: list[str],
    timeout_ms: int,
) -> list[dict[str, Any]]:
    """GROUP BY the dimensions over the snapshot's still-valid rows: row_count and sum_, min_, max_<column>."""
    aggregates: dict[str, Any] = {"row_count": Count("id")}
    aggregates |= {f"sum_{c}": Sum(c) for c in sums} | {f"min_{c}": Min(c) for c in mins}
    aggregates |= {f"max_{c}": Max(c) for c in maxs}
    with _deadline_scope(tenant_id, timeout_ms) as db:
        qs = _rows_query(db, source, tenant_id, sel, [*conditions, _in_ids(ids)])
        return list(qs.values(*dims).annotate(**aggregates).order_by(*dims))


def group_rows(
    tenant_id: uuid.UUID,
    source: str,
    sel: ContextSelection,
    conditions: list[Q],
    ids: list[uuid.UUID],
    groups: list[dict[str, str]],
    fields: list[str],
) -> list[dict[str, Any]]:
    """The still-valid snapshot rows belonging to any of the given groups (dimension values), unordered."""
    if not groups:
        return []
    in_groups = Q()
    for values in groups:
        in_groups |= Q(**values)
    with tenant_scope(tenant_id) as db:
        qs = _rows_query(db, source, tenant_id, sel, [*conditions, _in_ids(ids), in_groups])
        return list(qs.values("id", *dict.fromkeys(fields)))


def star(tenant_id: uuid.UUID, user_id: uuid.UUID, company_id: uuid.UUID, report_id: str) -> None:
    """Idempotent: starring again keeps the first place (ON CONFLICT DO NOTHING, safe under concurrent taps)."""
    row = Favourite(tenant_id=tenant_id, user_id=user_id, company_id=company_id, report_id=report_id)
    with tenant_scope(tenant_id) as db:
        Favourite.objects.using(db).bulk_create([row], ignore_conflicts=True)


def unstar(tenant_id: uuid.UUID, user_id: uuid.UUID, company_id: uuid.UUID, report_id: str) -> None:
    with tenant_scope(tenant_id) as db:
        Favourite.objects.using(db).filter(user_id=user_id, company_id=company_id, report_id=report_id).delete()


def record_opened(tenant_id: uuid.UUID, user_id: uuid.UUID, company_id: uuid.UUID, report_id: str, keep: int) -> None:
    """Move the report to the top of the user's recents in this company; keep only the newest `keep`."""
    with tenant_scope(tenant_id) as db, connections[db].cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [f"report-recent:{user_id}:{company_id}"])
        now = timezone.now()
        Recent.objects.using(db).update_or_create(
            user_id=user_id,
            company_id=company_id,
            report_id=report_id,
            defaults={"opened_at": now},
            create_defaults={"tenant_id": tenant_id, "opened_at": now},
        )
        mine = Recent.objects.using(db).filter(user_id=user_id, company_id=company_id)
        newest = mine.order_by("-opened_at", "-id").values("id")[:keep]
        mine.exclude(id__in=newest).delete()


def shortcuts(tenant_id: uuid.UUID, user_id: uuid.UUID, company_id: uuid.UUID) -> tuple[list[str], list[str]]:
    """Stored favourite ids (starred order) and recent ids (newest first), before any permission filter."""
    with tenant_scope(tenant_id) as db:
        favourites = Favourite.objects.using(db).filter(user_id=user_id, company_id=company_id)
        recents = Recent.objects.using(db).filter(user_id=user_id, company_id=company_id)
        return (
            list(favourites.order_by("created_at", "id").values_list("report_id", flat=True)),
            list(recents.order_by("-opened_at", "-id").values_list("report_id", flat=True)),
        )
