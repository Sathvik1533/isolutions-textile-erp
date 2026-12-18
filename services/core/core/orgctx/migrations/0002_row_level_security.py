"""Row-level security for organization tables (T06.3, ADR-61): the tenant boundary enforced by PostgreSQL itself.

Every row carries `tenant_id`; a policy lets a session see and write only rows whose tenant equals the
transaction-local setting `app.tenant_id`. With no setting, nothing matches (fail closed). FORCE applies the policy
to the table owner too. Superusers and roles with BYPASSRLS ignore RLS by design, so application roles must have
neither (see tests/test_rls.py).
"""

from typing import ClassVar

from django.db import migrations
from django.db.migrations.operations.base import Operation

TABLES = (
    "orgctx_company",
    "orgctx_branch",
    "orgctx_outlet",
    "orgctx_financialyear",
    "orgctx_contextgrant",
    "orgctx_contextselection",
)
PREDICATE = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"


def _forward() -> str:
    parts = []
    for table in TABLES:
        parts += [
            f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;",
            f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY;",
            f"CREATE POLICY tenant_isolation ON {table} USING ({PREDICATE}) WITH CHECK ({PREDICATE});",
        ]
    return "\n".join(parts)


def _reverse() -> str:
    parts = []
    for table in TABLES:
        parts += [
            f"DROP POLICY IF EXISTS tenant_isolation ON {table};",
            f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;",
            f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;",
        ]
    return "\n".join(parts)


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [("orgctx", "0001_initial")]

    operations: ClassVar[list[Operation]] = [migrations.RunSQL(sql=_forward(), reverse_sql=_reverse())]
