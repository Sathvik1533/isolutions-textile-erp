"""Seed synthetic T04 identity rows matching MockErpVerifier (local and ci ONLY)."""

from __future__ import annotations

import os
import uuid
from typing import Any

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

ALLOWED_ENVS = frozenset({"local", "ci"})

SYNTHETIC_TENANTS: tuple[tuple[str, str, str], ...] = (
    ("11111111-1111-4111-8111-111111111111", "site-a", "Synthetic Site A"),
    ("22222222-2222-4222-8222-222222222222", "site-b", "Synthetic Site B"),
)

SYNTHETIC_USERS: tuple[tuple[str, str, str, str, bool], ...] = (
    ("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", "site-a", "U1", "Synthetic Clerk", True),
    ("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", "site-a", "U2", "Synthetic Viewer", True),
    ("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", "site-a", "U3", "Synthetic Manager", True),
    ("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4", "site-a", "U4", "Synthetic Admin", True),
    ("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5", "site-a", "U5", "Synthetic Locked User", False),
    ("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9", "site-b", "U9", "Synthetic Other", True),
)


class Command(BaseCommand):
    help = "Seed deterministic T04 synthetic identity rows (APP_ENV in local/ci only)."

    def handle(self, *args: Any, **options: Any) -> None:
        app_env = os.environ.get("APP_ENV", "").strip()
        if app_env not in ALLOWED_ENVS:
            raise CommandError(
                f"seed_t04_synthetic refused: APP_ENV must be one of {sorted(ALLOWED_ENVS)} "
                f"(got {app_env or 'unset'!r})"
            )

        from core.identity.models import IdentityUser, Membership, Tenant

        with transaction.atomic():
            tenants_by_site: dict[str, Tenant] = {}
            for tid, site, name in SYNTHETIC_TENANTS:
                tenant, _ = Tenant.objects.update_or_create(
                    site=site,
                    defaults={"id": uuid.UUID(tid), "name": name},
                )
                tenants_by_site[site] = tenant

            for uid, site, ref, display_name, is_active in SYNTHETIC_USERS:
                user, _ = IdentityUser.objects.update_or_create(
                    site=site,
                    erp_user_ref=ref,
                    defaults={
                        "id": uuid.UUID(uid),
                        "display_name": display_name,
                        "is_active": is_active,
                        "is_deleted": False,
                    },
                )
                Membership.objects.update_or_create(
                    user=user,
                    tenant=tenants_by_site[site],
                    defaults={"is_active": is_active},
                )

        self.stdout.write(self.style.SUCCESS("Seeded T04 synthetic identity fixtures."))
