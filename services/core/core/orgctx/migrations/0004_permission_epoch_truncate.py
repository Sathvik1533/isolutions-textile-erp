"""TRUNCATE skips row triggers, so a bulk wipe of grants moved no permission epoch (T06.1 review finding).

A statement-level AFTER TRUNCATE trigger on both grant tables bumps every user's epoch. TRUNCATE is not
tenant-scoped, so every user is affected. Same SECURITY DEFINER and pinned search_path as 0003.
"""

from typing import ClassVar

from django.db import migrations
from django.db.migrations.operations.base import Operation

GRANT_TABLES = ("identity_grant", "orgctx_contextgrant")

FORWARD = "\n".join(
    [
        """
CREATE FUNCTION bump_all_permission_epochs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE identity_identityuser SET permission_epoch = permission_epoch + 1;
  RETURN NULL;
END $$;
"""
    ]
    + [
        f"CREATE TRIGGER pep_bump_truncate AFTER TRUNCATE ON {t} "
        "FOR EACH STATEMENT EXECUTE FUNCTION bump_all_permission_epochs();"
        for t in GRANT_TABLES
    ]
)

REVERSE = "\n".join(
    [f"DROP TRIGGER IF EXISTS pep_bump_truncate ON {t};" for t in GRANT_TABLES]
    + ["DROP FUNCTION IF EXISTS bump_all_permission_epochs();"]
)


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [("orgctx", "0003_permission_epoch_triggers")]

    operations: ClassVar[list[Operation]] = [migrations.RunSQL(sql=FORWARD, reverse_sql=REVERSE)]
