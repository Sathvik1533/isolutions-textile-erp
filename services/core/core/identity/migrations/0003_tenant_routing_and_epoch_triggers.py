"""Tenant routing registry (T06.2) and the control-plane half of permission epochs (T06.1, DECISIONS #73).

Report grants and the tenant's outlets setting live in the control plane, so their triggers live here; organization
structure and scope grants live in each tenant database (orgctx 0003). CREATE OR REPLACE and DROP IF EXISTS keep
this safe on development databases that applied the first T06.1 version of orgctx 0003.
"""

from typing import ClassVar

from django.db import migrations, models
from django.db.migrations.operations.base import Operation

FORWARD = """
CREATE OR REPLACE FUNCTION bump_user_permission_epoch() RETURNS trigger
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

CREATE OR REPLACE FUNCTION bump_tenant_member_epochs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE identity_identityuser SET permission_epoch = permission_epoch + 1
   WHERE id IN (SELECT user_id FROM identity_membership WHERE tenant_id = NEW.id);
  RETURN NULL;
END $$;

-- TRUNCATE skips row triggers (T06.1 review finding): a wipe of report grants moves every user.
CREATE OR REPLACE FUNCTION bump_all_permission_epochs() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE identity_identityuser SET permission_epoch = permission_epoch + 1;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS pep_bump_ins_del ON identity_grant;
DROP TRIGGER IF EXISTS pep_bump_upd ON identity_grant;
DROP TRIGGER IF EXISTS pep_bump_truncate ON identity_grant;
DROP TRIGGER IF EXISTS pep_bump_upd ON identity_tenant;
CREATE TRIGGER pep_bump_truncate AFTER TRUNCATE ON identity_grant
  FOR EACH STATEMENT EXECUTE FUNCTION bump_all_permission_epochs();
CREATE TRIGGER pep_bump_ins_del AFTER INSERT OR DELETE ON identity_grant
  FOR EACH ROW EXECUTE FUNCTION bump_user_permission_epoch();
CREATE TRIGGER pep_bump_upd AFTER UPDATE ON identity_grant FOR EACH ROW
  WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION bump_user_permission_epoch();
CREATE TRIGGER pep_bump_upd AFTER UPDATE OF outlets_enabled ON identity_tenant FOR EACH ROW
  WHEN (OLD.outlets_enabled IS DISTINCT FROM NEW.outlets_enabled) EXECUTE FUNCTION bump_tenant_member_epochs();
"""

REVERSE = """
DROP TRIGGER IF EXISTS pep_bump_truncate ON identity_grant;
DROP TRIGGER IF EXISTS pep_bump_ins_del ON identity_grant;
DROP TRIGGER IF EXISTS pep_bump_upd ON identity_grant;
DROP TRIGGER IF EXISTS pep_bump_upd ON identity_tenant;
-- CASCADE only reaches leftovers of the first T06.1 version on dead control-plane orgctx tables (dev databases)
DROP FUNCTION IF EXISTS bump_all_permission_epochs() CASCADE;
DROP FUNCTION IF EXISTS bump_tenant_member_epochs() CASCADE;
DROP FUNCTION IF EXISTS bump_user_permission_epoch() CASCADE;
"""


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [("identity", "0002_tenant_outlets_enabled")]

    operations: ClassVar[list[Operation]] = [
        migrations.AddField(
            model_name="tenant",
            name="db_name",
            field=models.CharField(blank=True, max_length=64, null=True, unique=True),
        ),
        migrations.AddField(
            model_name="tenant",
            name="routing_state",
            field=models.CharField(
                choices=[("provisioning", "provisioning"), ("active", "active"), ("suspended", "suspended")],
                default="provisioning",
                max_length=16,
            ),
        ),
        migrations.RunSQL(sql=FORWARD, reverse_sql=REVERSE),
    ]
