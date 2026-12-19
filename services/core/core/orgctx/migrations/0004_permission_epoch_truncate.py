"""TRUNCATE skips row triggers, so a bulk wipe of scope grants moved no permission epoch (T06.1 review finding).

Inside a tenant database (T06.2, DECISIONS #73) a statement-level AFTER TRUNCATE trigger on orgctx_contextgrant
bumps the tenant-wide epoch row, which moves every user of that tenant. The control-plane half (identity_grant)
lives in identity 0003. Rewritten in place for T06.2 (first version merged in #51, never deployed): it updated a
control-plane table that a tenant database cannot reach.
"""

from typing import ClassVar

from django.db import migrations
from django.db.migrations.operations.base import Operation

FORWARD = """
CREATE TRIGGER pep_bump_truncate AFTER TRUNCATE ON orgctx_contextgrant
  FOR EACH STATEMENT EXECUTE FUNCTION orgctx_bump_tenant_epoch();
"""

REVERSE = "DROP TRIGGER IF EXISTS pep_bump_truncate ON orgctx_contextgrant;"


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [("orgctx", "0003_permission_epoch_triggers")]

    operations: ClassVar[list[Operation]] = [migrations.RunSQL(sql=FORWARD, reverse_sql=REVERSE)]
