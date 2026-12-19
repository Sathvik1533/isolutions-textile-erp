"""TRUNCATE of a grant table must move permission epochs (review finding on PR #51), per database since T06.2."""

from types import SimpleNamespace

import pytest
from django.db import connection, connections

from core.identity.models import IdentityUser
from tests.test_permission_epochs import pep


def test_truncate_of_report_grants_moves_every_users_epoch(org: SimpleNamespace) -> None:
    users = list(IdentityUser.objects.all())
    before = {u.pk: pep(u) for u in users}
    with connection.cursor() as cursor:  # control plane
        cursor.execute("TRUNCATE identity_grant")
    assert all(pep(u) > before[u.pk] for u in users)


@pytest.mark.parametrize("tenant", ["a", "b"])
def test_truncate_of_scope_grants_moves_only_that_tenants_users(org: SimpleNamespace, tenant: str) -> None:
    inside, outside = (org.clerk, org.other) if tenant == "a" else (org.other, org.clerk)
    before_in, before_out = pep(inside), pep(outside)
    with connections[org.db if tenant == "a" else org.db_b].cursor() as cursor:
        cursor.execute("TRUNCATE orgctx_contextgrant")
    assert pep(inside) > before_in
    assert pep(outside) == before_out
