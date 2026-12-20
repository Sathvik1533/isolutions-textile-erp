"""Database access for organization context. The ONLY module that queries orgctx tables.

Per-tenant database routing (ADR-61, T06.2) happens here and only here: callers pass a tenant id and get plain objects;
`tenant_scope` leases the tenant's database (core.tenancy) and every query names that alias explicitly.
Bounded work: four queries per call (grants, companies, branches and outlets, years), sized by the user's own grants.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date

from django.db import connections, transaction

from core import tenancy
from core.orgctx.models import Branch, Company, ContextGrant, ContextSelection, FinancialYear, Outlet

TENANT_WIDE = uuid.UUID(int=0)


@contextmanager
def tenant_scope(tenant_id: uuid.UUID) -> Iterator[str]:
    """Run queries in ONE transaction with `app.tenant_id` set for that transaction only (row-level security, ADR-61).

    Transaction-local on purpose: the psycopg pool reuses connections, and a transaction-mode pooler would too, so a
    session-level setting could leak into the next request. Without this scope the policies match no row (fail closed).
    """
    with (
        tenancy.lease(tenant_id) as alias,
        transaction.atomic(using=alias),
        connections[alias].cursor() as cursor,
    ):
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant_id)])
        yield alias


@dataclass(frozen=True)
class BranchNode:
    branch: Branch
    outlets: tuple[Outlet, ...]


@dataclass(frozen=True)
class CompanyNode:
    company: Company
    branches: tuple[BranchNode, ...]
    years: tuple[FinancialYear, ...]


def visible_tree(user_id: uuid.UUID, tenant_id: uuid.UUID, *, outlets_enabled: bool) -> tuple[CompanyNode, ...]:
    """Everything this user may choose, from live grants. One source of truth for options and validation.

    A branch is offered only if it has an offered outlet (when outlets apply); a company only if it has an offered
    branch and at least one financial year. Grants whose branch or outlet do not belong to the granted company are
    ignored.
    """
    with tenant_scope(tenant_id) as db:
        grants = list(
            ContextGrant.objects.using(db)
            .filter(user_id=user_id, tenant_id=tenant_id)
            .values_list("company_id", "branch_id", "outlet_id")
        )
        if not grants:
            return ()
        companies = {
            c.id: c
            for c in Company.objects.using(db).filter(
                tenant_id=tenant_id, id__in={g[0] for g in grants}, is_active=True
            )
        }
        branches = list(
            Branch.objects.using(db).filter(tenant_id=tenant_id, company_id__in=list(companies), is_active=True)
        )
        outlets_by_branch: dict[uuid.UUID, list[Outlet]] = {}
        if outlets_enabled:
            for o in Outlet.objects.using(db).filter(
                tenant_id=tenant_id, branch_id__in=[b.id for b in branches], is_active=True
            ):
                outlets_by_branch.setdefault(o.branch_id, []).append(o)
        years_by_company: dict[uuid.UUID, list[FinancialYear]] = {}
        for y in (
            FinancialYear.objects.using(db)
            .filter(tenant_id=tenant_id, company_id__in=list(companies))
            .order_by("start_date")
        ):
            years_by_company.setdefault(y.company_id, []).append(y)

        def branch_allowed(b: Branch) -> bool:
            return any(g[0] == b.company_id and g[1] in (None, b.id) for g in grants)

        def outlet_allowed(o: Outlet, b: Branch) -> bool:
            return any(g[0] == b.company_id and g[1] in (None, b.id) and g[2] in (None, o.id) for g in grants)

        nodes: list[CompanyNode] = []
        for company in sorted(companies.values(), key=lambda c: c.code):
            branch_nodes: list[BranchNode] = []
            for b in sorted(
                (b for b in branches if b.company_id == company.id and branch_allowed(b)), key=lambda b: b.code
            ):
                outs = tuple(
                    sorted((o for o in outlets_by_branch.get(b.id, []) if outlet_allowed(o, b)), key=lambda o: o.code)
                )
                if outlets_enabled and not outs:
                    continue
                branch_nodes.append(BranchNode(b, outs))
            years = tuple(years_by_company.get(company.id, ()))
            if branch_nodes and years:
                nodes.append(CompanyNode(company, tuple(branch_nodes), years))
        return tuple(nodes)


def save_selection(
    user_id: uuid.UUID,
    tenant_id: uuid.UUID,
    session_id: uuid.UUID,
    company_id: uuid.UUID,
    branch_id: uuid.UUID,
    outlet_id: uuid.UUID | None,
    financial_year_id: uuid.UUID,
) -> ContextSelection:
    """Upsert the one selection of a user session; safe under concurrent calls (unique user and session)."""
    selection: ContextSelection
    with tenant_scope(tenant_id) as db:
        selection, _ = ContextSelection.objects.using(db).update_or_create(
            user_id=user_id,
            session_id=session_id,
            defaults={
                "tenant_id": tenant_id,
                "company_id": company_id,
                "branch_id": branch_id,
                "outlet_id": outlet_id,
                "financial_year_id": financial_year_id,
            },
        )
    result: ContextSelection = selection
    return result


def load_selection(user_id: uuid.UUID, tenant_id: uuid.UUID, session_id: uuid.UUID) -> ContextSelection | None:
    with tenant_scope(tenant_id) as db:
        found: ContextSelection | None = (
            ContextSelection.objects.using(db)
            .select_related("financial_year")  # report quick ranges need its dates (T08)
            .filter(user_id=user_id, session_id=session_id)
            .first()
        )
    return found


def delete_selection(user_id: uuid.UUID, tenant_id: uuid.UUID, session_id: uuid.UUID) -> None:
    with tenant_scope(tenant_id) as db:
        ContextSelection.objects.using(db).filter(user_id=user_id, session_id=session_id).delete()


def ensure_financial_year(company: Company, label: str, start: date, end: date) -> FinancialYear:
    """Create the year if absent (idempotent), inside the company's tenant scope."""
    with tenant_scope(company.tenant_id) as db:
        year, _ = FinancialYear.objects.using(db).get_or_create(
            company=company,
            label=label,
            defaults={"tenant_id": company.tenant_id, "start_date": start, "end_date": end},
        )
    result: FinancialYear = year
    return result


def tenant_epoch(user_id: uuid.UUID, tenant_id: uuid.UUID) -> int:
    """The tenant database's share of the reported permission epoch: the user's row plus the tenant-wide row (#73).

    A tenant still provisioning has no database, so no grants and a share of 0; any other state goes through routing.
    """
    from core.identity.models import Tenant

    if Tenant.objects.filter(pk=tenant_id, routing_state="provisioning", db_name__isnull=True).exists():
        return 0
    with tenant_scope(tenant_id) as db, connections[db].cursor() as cursor:
        cursor.execute(
            "SELECT coalesce(sum(epoch), 0) FROM orgctx_userepoch WHERE user_id = ANY(%s)", [[user_id, TENANT_WIDE]]
        )
        row = cursor.fetchone()
    return int(row[0]) if row else 0
