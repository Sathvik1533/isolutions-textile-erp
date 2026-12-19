"""Permission epochs moved by PostgreSQL itself (T06.1, AUTH-ARCHITECTURE F04, DG1 row D6).

Any change that can alter what a user may see moves `identity_identityuser.permission_epoch`, whatever wrote it
(ORM, queryset.update, raw SQL, the later sync engine). Clients read the live epoch from X-Permission-Epoch and
re-check their context; the server itself never trusts the epoch, it reads grants live on every request.

- report Grant or ContextGrant row inserted, changed or deleted: that user's epoch (old and new user on a reassign)
- company, branch or outlet deactivated, moved or deleted, a financial year deleted, or the tenant's outlets setting
  switched: the epoch of every member of that tenant (other tenants untouched)

SECURITY DEFINER with a pinned search_path: the bump runs even when the writer is a low-privilege role with no right
to update identity users, and a hostile search_path cannot redirect it.
"""

from typing import ClassVar

from django.db import migrations
from django.db.migrations.operations.base import Operation

FUNCTIONS = """
CREATE FUNCTION bump_user_permission_epoch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE identity_identityuser SET permission_epoch = permission_epoch + 1 WHERE id = OLD.user_id;
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    UPDATE identity_identityuser SET permission_epoch = permission_epoch + 1 WHERE id = NEW.user_id;
  END IF;
  RETURN NULL;
END $$;

-- shortcut: one UPDATE of all tenant members per changed row; fine for rare structural edits, switch to a
-- statement-level trigger with transition tables if bulk organization imports become common.
CREATE FUNCTION bump_tenant_permission_epochs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  tenant uuid := (to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END) ->> TG_ARGV[0])::uuid;
BEGIN
  UPDATE identity_identityuser SET permission_epoch = permission_epoch + 1
   WHERE id IN (SELECT user_id FROM identity_membership WHERE tenant_id = tenant);
  RETURN NULL;
END $$;
"""

GRANT_TABLES = ("identity_grant", "orgctx_contextgrant")
# table -> columns whose change alters access (renames and other edits do not move epochs)
STRUCTURE = {
    "orgctx_company": "is_active",
    "orgctx_branch": "is_active, company_id",
    "orgctx_outlet": "is_active, branch_id",
}


def _forward() -> str:
    parts = [FUNCTIONS]
    for t in GRANT_TABLES:
        parts += [
            f"CREATE TRIGGER pep_bump_ins_del AFTER INSERT OR DELETE ON {t} "
            "FOR EACH ROW EXECUTE FUNCTION bump_user_permission_epoch();",
            f"CREATE TRIGGER pep_bump_upd AFTER UPDATE ON {t} FOR EACH ROW "
            "WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION bump_user_permission_epoch();",
        ]
    for t, cols in STRUCTURE.items():
        changed = " OR ".join(f"OLD.{c} IS DISTINCT FROM NEW.{c}" for c in cols.split(", "))
        parts += [
            f"CREATE TRIGGER pep_bump_upd AFTER UPDATE OF {cols} ON {t} FOR EACH ROW "
            f"WHEN ({changed}) EXECUTE FUNCTION bump_tenant_permission_epochs('tenant_id');",
            f"CREATE TRIGGER pep_bump_del AFTER DELETE ON {t} "
            "FOR EACH ROW EXECUTE FUNCTION bump_tenant_permission_epochs('tenant_id');",
        ]
    parts += [
        "CREATE TRIGGER pep_bump_del AFTER DELETE ON orgctx_financialyear "
        "FOR EACH ROW EXECUTE FUNCTION bump_tenant_permission_epochs('tenant_id');",
        "CREATE TRIGGER pep_bump_upd AFTER UPDATE OF outlets_enabled ON identity_tenant FOR EACH ROW "
        "WHEN (OLD.outlets_enabled IS DISTINCT FROM NEW.outlets_enabled) "
        "EXECUTE FUNCTION bump_tenant_permission_epochs('id');",
    ]
    return "\n".join(parts)


def _reverse() -> str:
    triggers = [(t, n) for t in GRANT_TABLES for n in ("pep_bump_ins_del", "pep_bump_upd")]
    triggers += [(t, n) for t in STRUCTURE for n in ("pep_bump_upd", "pep_bump_del")]
    triggers += [("orgctx_financialyear", "pep_bump_del"), ("identity_tenant", "pep_bump_upd")]
    parts = [f"DROP TRIGGER IF EXISTS {n} ON {t};" for t, n in triggers]
    parts += [
        "DROP FUNCTION IF EXISTS bump_user_permission_epoch();",
        "DROP FUNCTION IF EXISTS bump_tenant_permission_epochs();",
    ]
    return "\n".join(parts)


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("orgctx", "0002_row_level_security"),
        ("identity", "0002_tenant_outlets_enabled"),
    ]

    operations: ClassVar[list[Operation]] = [migrations.RunSQL(sql=_forward(), reverse_sql=_reverse())]
