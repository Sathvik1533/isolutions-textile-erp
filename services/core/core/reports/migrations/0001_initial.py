"""Report definitions table with row-level security on app.tenant_id, as for the organization tables (T07)."""

from typing import ClassVar

import django.db.models.deletion
from django.db import migrations, models
from django.db.migrations.operations.base import Operation

PREDICATE = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"
TABLE = "reports_reportdefinition"


class Migration(migrations.Migration):
    initial = True
    dependencies: ClassVar[list[tuple[str, str]]] = [("identity", "0003_tenant_routing_and_epoch_triggers")]

    operations: ClassVar[list[Operation]] = [
        migrations.CreateModel(
            name="ReportDefinition",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("report_id", models.CharField(max_length=64)),
                ("version", models.PositiveIntegerField()),
                ("permission", models.CharField(max_length=100)),
                ("manifest", models.JSONField()),
                ("published_at", models.DateTimeField(auto_now_add=True)),
                ("retired_at", models.DateTimeField(blank=True, null=True)),
                (
                    "tenant",
                    models.ForeignKey(
                        db_constraint=False,
                        on_delete=django.db.models.deletion.DO_NOTHING,
                        to="identity.tenant",
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("tenant", "report_id", "version"), name="report_definition_version"
                    ),
                    models.CheckConstraint(
                        condition=models.Q(("version__gte", 1)), name="report_definition_version_positive"
                    ),
                ],
            },
        ),
        migrations.RunSQL(
            sql=f"""
                ALTER TABLE {TABLE} ENABLE ROW LEVEL SECURITY;
                ALTER TABLE {TABLE} FORCE ROW LEVEL SECURITY;
                CREATE POLICY tenant_isolation ON {TABLE} USING ({PREDICATE}) WITH CHECK ({PREDICATE});
            """,
            reverse_sql=f"DROP POLICY IF EXISTS tenant_isolation ON {TABLE};",
        ),
    ]
