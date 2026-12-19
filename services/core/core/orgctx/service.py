"""Business rules for organization context: options with auto-select and skip rules, validated selection, live checks.

Every decision comes from `repository.visible_tree` (live grants), so options, selection and the per-request check
can never disagree. Nothing here trusts a client identifier on its own (DECISIONS #43).
"""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any

from rest_framework.request import Request

from core.identity.models import IdentityUser, Tenant
from core.orgctx import repository
from core.orgctx.models import Company, ContextSelection, FinancialYear
from core.orgctx.repository import BranchNode, CompanyNode
from core.problems import Problem


class NotFound(Exception):
    pass


class ContextNoAccess(Exception):
    pass


class ContextRevoked(Exception):
    pass


def permission_epoch(user: IdentityUser, tenant_id: uuid.UUID) -> int:
    """The epoch the API reports (DECISIONS #73): control-plane epoch + the tenant database's epoch for this user.

    Both parts only increase, so any grant or structure change anywhere moves the sum. Raises TenantBusy or
    TenantUnavailable when the tenant database cannot be read: a smaller, stale number is never reported.
    """
    return int(user.permission_epoch) + repository.tenant_epoch(user.pk, tenant_id)


def outlets_enabled(tenant_id: uuid.UUID) -> bool:
    return bool(Tenant.objects.filter(pk=tenant_id).values_list("outlets_enabled", flat=True).first())


def generate_financial_years(company: Company, first_year: int, last_year: int) -> list[FinancialYear]:
    """Create the company's years from ITS definition (start month). Idempotent. No month is hardcoded."""
    month = company.fy_start_month
    if not isinstance(month, int) or not 1 <= month <= 12:
        raise ValueError("fy_start_month must be 1 to 12")
    years: list[FinancialYear] = []
    for year in range(first_year, last_year + 1):
        start = date(year, month, 1)
        end = date(year + 1, month, 1) - timedelta(days=1)
        label = str(year) if month == 1 else f"{year}-{str(year + 1)[-2:]}"
        years.append(repository.ensure_financial_year(company, label, start, end))
    return years


def _item(obj: Any) -> dict[str, str]:
    return {"id": str(obj.pk), "code": obj.code, "name": obj.name}


def _year(y: FinancialYear) -> dict[str, str]:
    return {
        "id": str(y.pk),
        "label": y.label,
        "start_date": y.start_date.isoformat(),
        "end_date": y.end_date.isoformat(),
    }


def _find_company(tree: tuple[CompanyNode, ...], company_id: uuid.UUID) -> CompanyNode:
    for node in tree:
        if node.company.pk == company_id:
            return node
    raise NotFound


def _find_branch(node: CompanyNode, branch_id: uuid.UUID) -> BranchNode:
    for b in node.branches:
        if b.branch.pk == branch_id:
            return b
    raise NotFound


def options(
    user: IdentityUser,
    tenant_id: uuid.UUID,
    company: uuid.UUID | None = None,
    branch: uuid.UUID | None = None,
    outlet: uuid.UUID | None = None,
    financial_year: uuid.UUID | None = None,
) -> dict[str, Any]:
    """Walk company, branch, outlet, financial year; auto-select single options; skip outlets when disabled."""
    enabled = outlets_enabled(tenant_id)
    if outlet is not None and not enabled:
        raise NotFound
    tree = repository.visible_tree(user.pk, tenant_id, outlets_enabled=enabled)
    selected: dict[str, str | None] = {"company": None, "branch": None, "outlet": None, "financial_year": None}
    auto: list[str] = []
    skipped: list[str] = []

    def result(state: str, level: str, opts: list[dict[str, str]]) -> dict[str, Any]:
        return {
            "state": state,
            "level": level,
            "selected": selected,
            "auto_selected": auto,
            "skipped": skipped,
            "options": opts,
        }

    if not tree:
        return result("no_access", "company", [])

    if company is not None:
        cnode = _find_company(tree, company)
    elif len(tree) == 1:
        cnode = tree[0]
        auto.append("company")
    else:
        return result("ok", "company", [_item(n.company) for n in tree])
    selected["company"] = str(cnode.company.pk)

    if branch is not None:
        bnode = _find_branch(cnode, branch)
    elif len(cnode.branches) == 1:
        bnode = cnode.branches[0]
        auto.append("branch")
    else:
        return result("ok", "branch", [_item(b.branch) for b in cnode.branches])
    selected["branch"] = str(bnode.branch.pk)

    if not enabled:
        skipped.append("outlet")
    else:
        if outlet is not None:
            match = [o for o in bnode.outlets if o.pk == outlet]
            if not match:
                raise NotFound
            selected["outlet"] = str(match[0].pk)
        elif len(bnode.outlets) == 1:
            selected["outlet"] = str(bnode.outlets[0].pk)
            auto.append("outlet")
        else:
            return result("ok", "outlet", [_item(o) for o in bnode.outlets])

    if financial_year is not None:
        match_y = [y for y in cnode.years if y.pk == financial_year]
        if not match_y:
            raise NotFound
        selected["financial_year"] = str(match_y[0].pk)
        return result("ok", "complete", [])
    if len(cnode.years) == 1:
        selected["financial_year"] = str(cnode.years[0].pk)
        auto.append("financial_year")
        return result("ok", "complete", [])
    return result("ok", "financial_year", [_year(y) for y in cnode.years])


def _validate(
    user_id: uuid.UUID,
    tenant_id: uuid.UUID,
    company_id: uuid.UUID,
    branch_id: uuid.UUID,
    outlet_id: uuid.UUID | None,
    financial_year_id: uuid.UUID,
) -> None:
    """Re-check all four values against live grants. Raises NotFound on any mismatch."""
    enabled = outlets_enabled(tenant_id)
    if (outlet_id is None) == enabled:
        raise NotFound
    tree = repository.visible_tree(user_id, tenant_id, outlets_enabled=enabled)
    cnode = _find_company(tree, company_id)
    bnode = _find_branch(cnode, branch_id)
    if enabled and not any(o.pk == outlet_id for o in bnode.outlets):
        raise NotFound
    if not any(y.pk == financial_year_id for y in cnode.years):
        raise NotFound


def select_context(
    user: IdentityUser,
    tenant_id: uuid.UUID,
    session_id: uuid.UUID,
    company_id: uuid.UUID,
    branch_id: uuid.UUID,
    outlet_id: uuid.UUID | None,
    financial_year_id: uuid.UUID,
) -> ContextSelection:
    if not repository.visible_tree(user.pk, tenant_id, outlets_enabled=outlets_enabled(tenant_id)):
        raise ContextNoAccess
    _validate(user.pk, tenant_id, company_id, branch_id, outlet_id, financial_year_id)
    return repository.save_selection(
        user.pk, tenant_id, session_id, company_id, branch_id, outlet_id, financial_year_id
    )


def current_context(user: IdentityUser, tenant_id: uuid.UUID, session_id: uuid.UUID) -> ContextSelection | None:
    """The stored selection, revalidated live. If it is no longer allowed it is deleted and ContextRevoked is raised."""
    sel = repository.load_selection(user.pk, tenant_id, session_id)
    if sel is None:
        return None
    try:
        if sel.tenant_id != tenant_id:
            raise NotFound
        _validate(user.pk, tenant_id, sel.company_id, sel.branch_id, sel.outlet_id, sel.financial_year_id)
    except NotFound:
        repository.delete_selection(user.pk, tenant_id, session_id)
        raise ContextRevoked from None
    return sel


def clear_context(user: IdentityUser, tenant_id: uuid.UUID, session_id: uuid.UUID) -> None:
    repository.delete_selection(user.pk, tenant_id, session_id)


def session_of(request: Request) -> uuid.UUID:
    claims = getattr(request, "auth", None)
    if not isinstance(claims, dict):
        raise Problem(401, "AUTH_REQUIRED")
    return uuid.UUID(str(claims["sid"]))


def require_context(request: Request) -> ContextSelection:
    """Every business endpoint calls this: the stored selection, validated against live grants on THIS request."""
    tenant_id = getattr(request, "tenant_id", None)
    user = request.user
    if tenant_id is None or not isinstance(user, IdentityUser):
        raise Problem(403, "CONTEXT_REQUIRED")
    try:
        sel = current_context(user, tenant_id, session_of(request))
    except ContextRevoked:
        raise Problem(403, "CONTEXT_REVOKED") from None
    if sel is None:
        raise Problem(403, "CONTEXT_REQUIRED")
    return sel
