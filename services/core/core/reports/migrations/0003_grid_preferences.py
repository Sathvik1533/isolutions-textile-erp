"""Saved grid preferences (T09), with row-level security on app.tenant_id like every tenant table."""

from typing import ClassVar

import django.db.models.deletion
from django.db import migrations, models
from django.db.migrations.operations.base import Operation

PREDICATE = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"
TABLE = "reports_preference"


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("identity", "0003_tenant_routing_and_epoch_triggers"),
        ("reports", "0002_pieces_and_snapshots"),
    ]

    operations: ClassVar[list[Operation]] = [
        migrations.CreateModel(
            name="Preference",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("user_id", models.UUIDField()),
                ("report_id", models.CharField(max_length=64)),
                ("saved", models.JSONField(default=dict)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "tenant",
                    models.ForeignKey(
                        db_constraint=False, on_delete=django.db.models.deletion.DO_NOTHING, to="identity.tenant"
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(fields=("user_id", "report_id"), name="preference_one_per_report")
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
