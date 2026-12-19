"""Tenant-database half of permission epochs (T06.1 rewritten for T06.2, DECISIONS #73; DG1 row D6).

This migration runs inside each tenant database (core.tenancy.TenantRouter), where no control-plane table exists,
so epochs are kept locally in `orgctx_userepoch`: one row per user plus one tenant-wide row (the nil UUID). The API
reports control-plane `permission_epoch` + the user's row + the tenant-wide row; every part only increases.

- ContextGrant inserted, changed or deleted: that user's row (old and new user on a reassign)
- company, branch or outlet deactivated, moved or deleted, or a financial year deleted: the tenant-wide row

SECURITY DEFINER with a pinned search_path: the bump runs even when the writer is the tenant's runtime role, which
may read but never write `orgctx_userepoch` (core.tenancy.migrate_tenant revokes it), so nobody can lower an epoch.
Rewritten in place (first version merged hours earlier in #51, never deployed): the first version updated
control-plane tables, which a tenant database cannot reach.
"""

from typing import ClassVar

from django.db import migrations
from django.db.migrations.operations.base import Operation

FORWARD = """
CREATE TABLE orgctx_userepoch (user_id uuid PRIMARY KEY, epoch bigint NOT NULL CHECK (epoch >= 0));

CREATE FUNCTION orgctx_bump_epoch(target uuid) RETURNS void LANGUAGE sql
SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO orgctx_userepoch (user_id, epoch) VALUES (target, 1)
  ON CONFLICT (user_id) DO UPDATE SET epoch = orgctx_userepoch.epoch + 1;
$$;

CREATE FUNCTION orgctx_bump_user_epoch() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM orgctx_bump_epoch(OLD.user_id);
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    PERFORM orgctx_bump_epoch(NEW.user_id);
  END IF;
  RETURN NULL;
END $$;

-- the nil UUID row is the tenant-wide epoch
CREATE FUNCTION orgctx_bump_tenant_epoch() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM orgctx_bump_epoch('00000000-0000-0000-0000-000000000000'::uuid);
  RETURN NULL;
END $$;

CREATE TRIGGER pep_bump_ins_del AFTER INSERT OR DELETE ON orgctx_contextgrant
  FOR EACH ROW EXECUTE FUNCTION orgctx_bump_user_epoch();
CREATE TRIGGER pep_bump_upd AFTER UPDATE ON orgctx_contextgrant FOR EACH ROW
  WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION orgctx_bump_user_epoch();
"""

# table -> columns whose change alters access (renames and other edits do not move epochs)
STRUCTURE = {
    "orgctx_company": "is_active",
    "orgctx_branch": "is_active, company_id",
    "orgctx_outlet": "is_active, branch_id",
}


def _forward() -> str:
    parts = [FORWARD]
    for table, cols in STRUCTURE.items():
        changed = " OR ".join(f"OLD.{c} IS DISTINCT FROM NEW.{c}" for c in cols.split(", "))
        parts += [
            f"CREATE TRIGGER pep_bump_upd AFTER UPDATE OF {cols} ON {table} FOR EACH ROW "
            f"WHEN ({changed}) EXECUTE FUNCTION orgctx_bump_tenant_epoch();",
            f"CREATE TRIGGER pep_bump_del AFTER DELETE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION orgctx_bump_tenant_epoch();",
        ]
    parts.append(
        "CREATE TRIGGER pep_bump_del AFTER DELETE ON orgctx_financialyear "
        "FOR EACH ROW EXECUTE FUNCTION orgctx_bump_tenant_epoch();"
    )
    return "\n".join(parts)


def _reverse() -> str:
    triggers = [("orgctx_contextgrant", "pep_bump_ins_del"), ("orgctx_contextgrant", "pep_bump_upd")]
    triggers += [(t, n) for t in STRUCTURE for n in ("pep_bump_upd", "pep_bump_del")]
    triggers += [("orgctx_financialyear", "pep_bump_del")]
    parts = [f"DROP TRIGGER IF EXISTS {n} ON {t};" for t, n in triggers]
    parts += [
        "DROP FUNCTION IF EXISTS orgctx_bump_tenant_epoch();",
        "DROP FUNCTION IF EXISTS orgctx_bump_user_epoch();",
        "DROP FUNCTION IF EXISTS orgctx_bump_epoch(uuid);",
        "DROP TABLE IF EXISTS orgctx_userepoch;",
    ]
    return "\n".join(parts)


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("orgctx", "0002_row_level_security"),
        ("identity", "0002_tenant_outlets_enabled"),
    ]

    operations: ClassVar[list[Operation]] = [migrations.RunSQL(sql=_forward(), reverse_sql=_reverse())]
