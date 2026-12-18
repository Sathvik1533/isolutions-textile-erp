"""Database access for organization context. The ONLY module that queries orgctx tables.

This is the swap point for per-tenant database routing (ADR-61, T06.2): callers pass a tenant id and get plain objects.
Bounded work: four queries per call (grants, companies, branches and outlets, years), sized by the user's own grants.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date

from django.db import connection, transaction

from core.orgctx.models import Branch, Company, ContextGrant, ContextSelection, FinancialYear, Outlet


@contextmanager
def tenant_scope(tenant_id: uuid.UUID) -> Iterator[None]:
    """Run queries in ONE transaction with `app.tenant_id` set for that transaction only (row-level security, ADR-61).

    Transaction-local on purpose: the psycopg pool reuses connections, and a transaction-mode pooler would too, so a
    session-level setting could leak into the next request. Without this scope the policies match no row (fail closed).
    """
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant_id)])
        yield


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
    with tenant_scope(tenant_id):
        grants = list(
            ContextGrant.objects.filter(user_id=user_id, tenant_id=tenant_id).values_list(
                "company_id", "branch_id", "outlet_id"
            )
        )
        if not grants:
            return ()
        companies = {
            c.id: c for c in Company.objects.filter(tenant_id=tenant_id, id__in={g[0] for g in grants}, is_active=True)
        }
        branches = list(Branch.objects.filter(tenant_id=tenant_id, company_id__in=list(companies), is_active=True))
        outlets_by_branch: dict[uuid.UUID, list[Outlet]] = {}
        if outlets_enabled:
            for o in Outlet.objects.filter(tenant_id=tenant_id, branch_id__in=[b.id for b in branches], is_active=True):
                outlets_by_branch.setdefault(o.branch_id, []).append(o)
        years_by_company: dict[uuid.UUID, list[FinancialYear]] = {}
        for y in FinancialYear.objects.filter(tenant_id=tenant_id, company_id__in=list(companies)).order_by(
            "start_date"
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
    with tenant_scope(tenant_id):
        selection, _ = ContextSelection.objects.update_or_create(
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
    with tenant_scope(tenant_id):
        found: ContextSelection | None = ContextSelection.objects.filter(user_id=user_id, session_id=session_id).first()
    return found


def delete_selection(user_id: uuid.UUID, tenant_id: uuid.UUID, session_id: uuid.UUID) -> None:
    with tenant_scope(tenant_id):
        ContextSelection.objects.filter(user_id=user_id, session_id=session_id).delete()


def ensure_financial_year(company: Company, label: str, start: date, end: date) -> FinancialYear:
    """Create the year if absent (idempotent), inside the company's tenant scope."""
    with tenant_scope(company.tenant_id):
        year, _ = FinancialYear.objects.get_or_create(
            company=company,
            label=label,
            defaults={"tenant_id": company.tenant_id, "start_date": start, "end_date": end},
        )
    result: FinancialYear = year
    return result
