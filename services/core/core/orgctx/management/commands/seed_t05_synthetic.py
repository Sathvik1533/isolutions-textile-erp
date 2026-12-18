"""Seed deterministic PROVISIONAL synthetic organizations (local and ci ONLY). Not the Desktop ERP schema (#63, #64)."""

from __future__ import annotations

import os
import uuid
from typing import Any

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

ALLOWED_ENVS = frozenset({"local", "ci"})
_NS = uuid.UUID("5a1c0de5-0000-4000-8000-000000000005")

# (tenant site, company code, name, financial-year start month). Months differ on purpose: the definition is data.
COMPANIES = (
    ("site-a", "SURAT-TEX", "Surat Textiles Pvt Ltd", 4),
    ("site-a", "ERODE-WEAVES", "Erode Weaves Ltd", 4),
    ("site-a", "CBE-MILLS", "Coimbatore Mills", 1),
    ("site-b", "ORG-B-CO", "Synthetic Other Org Co", 4),
)
# (site, company code, branch code, branch name, outlets as (code, name))
BRANCHES = (
    ("site-a", "SURAT-TEX", "SUR", "Surat", (("S1", "Surat Ring Road"), ("S2", "Surat Varachha"))),
    ("site-a", "SURAT-TEX", "AHM", "Ahmedabad", (("A1", "Ahmedabad CG Road"),)),
    ("site-a", "ERODE-WEAVES", "ERO", "Erode", (("E1", "Erode Main"),)),
    ("site-a", "CBE-MILLS", "CBE", "Coimbatore", (("C1", "Coimbatore RS Puram"),)),
    ("site-b", "ORG-B-CO", "BB", "Other Branch", (("BO", "Other Outlet"),)),
)
# (site, ERP user reference, company code, branch code or None, outlet code or None)
GRANTS: tuple[tuple[str, str, str, str | None, str | None], ...] = (
    ("site-a", "U4", "SURAT-TEX", None, None),  # admin: every company
    ("site-a", "U4", "ERODE-WEAVES", None, None),
    ("site-a", "U4", "CBE-MILLS", None, None),
    ("site-a", "U3", "SURAT-TEX", None, None),  # manager: one company, every branch
    ("site-a", "U1", "SURAT-TEX", "SUR", "S1"),  # clerk: one outlet, everything auto-selects but the year
    ("site-b", "U9", "ORG-B-CO", None, None),
)  # U2 (viewer) and U5 (locked) intentionally have none: the "no company access" state


def _id(*parts: str) -> uuid.UUID:
    return uuid.uuid5(_NS, "/".join(parts))


class Command(BaseCommand):
    help = "Seed deterministic provisional organization data for T05 (APP_ENV in local/ci only). Idempotent."

    def handle(self, *args: Any, **options: Any) -> None:
        app_env = os.environ.get("APP_ENV", "").strip()
        if app_env not in ALLOWED_ENVS:
            raise CommandError(
                "seed_t05_synthetic refused: APP_ENV must be one of "
                f"{sorted(ALLOWED_ENVS)} (got {app_env or 'unset'!r})"
            )
        from core.identity.models import IdentityUser, Tenant
        from core.orgctx import service
        from core.orgctx.models import Branch, Company, ContextGrant, Outlet

        with transaction.atomic():
            tenants = {t.site: t for t in Tenant.objects.filter(site__in={c[0] for c in COMPANIES})}
            if len(tenants) < 2:
                raise CommandError("run seed_t04_synthetic first: the synthetic tenants do not exist")
            companies: dict[tuple[str, str], Company] = {}
            for site, code, name, month in COMPANIES:
                companies[(site, code)], _ = Company.objects.update_or_create(
                    tenant=tenants[site],
                    code=code,
                    defaults={"id": _id(site, code), "name": name, "fy_start_month": month, "is_active": True},
                )
                service.generate_financial_years(companies[(site, code)], 2025, 2026)
            branches: dict[tuple[str, str, str], Branch] = {}
            outlets: dict[tuple[str, str, str, str], Outlet] = {}
            for site, ccode, bcode, bname, outs in BRANCHES:
                branches[(site, ccode, bcode)], _ = Branch.objects.update_or_create(
                    company=companies[(site, ccode)],
                    code=bcode,
                    defaults={"id": _id(site, ccode, bcode), "tenant": tenants[site], "name": bname, "is_active": True},
                )
                for ocode, oname in outs:
                    outlets[(site, ccode, bcode, ocode)], _ = Outlet.objects.update_or_create(
                        branch=branches[(site, ccode, bcode)],
                        code=ocode,
                        defaults={
                            "id": _id(site, ccode, bcode, ocode),
                            "tenant": tenants[site],
                            "name": oname,
                            "is_active": True,
                        },
                    )
            for g_site, g_ref, g_company, g_branch, g_outlet in GRANTS:
                user = IdentityUser.objects.get(site=g_site, erp_user_ref=g_ref)
                ContextGrant.objects.get_or_create(
                    tenant=tenants[g_site],
                    user=user,
                    company=companies[(g_site, g_company)],
                    branch=branches[(g_site, g_company, g_branch)] if g_branch else None,
                    outlet=outlets[(g_site, g_company, g_branch, g_outlet)] if g_outlet and g_branch else None,
                )
        self.stdout.write(self.style.SUCCESS("Seeded T05 provisional synthetic organizations."))
