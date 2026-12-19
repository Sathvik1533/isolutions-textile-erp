"""TRUNCATE of a grant table must move permission epochs (review finding on PR #51)."""

from types import SimpleNamespace

import pytest
from django.db import connection

from core.identity.models import IdentityUser


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("table", ["orgctx_contextgrant", "identity_grant"])
def test_truncate_of_a_grant_table_moves_every_users_epoch(org: SimpleNamespace, table: str) -> None:
    before = dict(IdentityUser.objects.values_list("id", "permission_epoch"))
    assert before
    with connection.cursor() as cursor:
        cursor.execute(f"TRUNCATE {table} CASCADE")
    after = dict(IdentityUser.objects.values_list("id", "permission_epoch"))
    assert all(after[user] > epoch for user, epoch in before.items())
