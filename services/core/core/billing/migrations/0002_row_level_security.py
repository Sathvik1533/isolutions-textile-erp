"""Row-level security for the credit ledger (T19): the same tenant boundary as orgctx 0002, enforced by PostgreSQL.

With no `app.tenant_id` set nothing matches (fail closed); FORCE applies the policy to the table owner too.
"""

from typing import ClassVar

from django.db import migrations
from django.db.migrations.operations.base import Operation

TABLES = ("billing_creditentry", "billing_reservation")
PREDICATE = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"

FORWARD = "\n".join(
    f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY; ALTER TABLE {t} FORCE ROW LEVEL SECURITY; "
    f"CREATE POLICY tenant_isolation ON {t} USING ({PREDICATE}) WITH CHECK ({PREDICATE});"
    for t in TABLES
)
REVERSE = "\n".join(
    f"DROP POLICY IF EXISTS tenant_isolation ON {t}; ALTER TABLE {t} NO FORCE ROW LEVEL SECURITY; "
    f"ALTER TABLE {t} DISABLE ROW LEVEL SECURITY;"
    for t in TABLES
)


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [("billing", "0001_initial")]

    operations: ClassVar[list[Operation]] = [migrations.RunSQL(sql=FORWARD, reverse_sql=REVERSE)]
