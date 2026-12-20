"""Favourites and recents (T11), with row-level security like every tenant table; one snapshot per context.

Widening the snapshot key keeps every existing row valid (no data change).
"""

from typing import ClassVar

import django.db.models.deletion
from django.db import migrations, models
from django.db.migrations.operations.base import Operation

PREDICATE = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"
TABLES = ("reports_favourite", "reports_recent")


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("identity", "0003_tenant_routing_and_epoch_triggers"),
        ("reports", "0003_grid_preferences"),
    ]

    operations: ClassVar[list[Operation]] = [
        migrations.CreateModel(
            name="Favourite",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("user_id", models.UUIDField()),
                ("company_id", models.UUIDField()),
                ("report_id", models.CharField(max_length=64)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
        ),
        migrations.CreateModel(
            name="Recent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("user_id", models.UUIDField()),
                ("company_id", models.UUIDField()),
                ("report_id", models.CharField(max_length=64)),
                ("opened_at", models.DateTimeField()),
            ],
        ),
        migrations.RemoveConstraint(
            model_name="snapshot",
            name="snapshot_one_per_report",
        ),
        migrations.AddConstraint(
            model_name="snapshot",
            constraint=models.UniqueConstraint(
                fields=(
                    "user_id",
                    "session_id",
                    "report_id",
                    "company_id",
                    "branch_id",
                    "outlet_id",
                    "financial_year_id",
                ),
                name="snapshot_one_per_report_context",
                nulls_distinct=False,
            ),
        ),
        migrations.AddField(
            model_name="favourite",
            name="tenant",
            field=models.ForeignKey(
                db_constraint=False, on_delete=django.db.models.deletion.DO_NOTHING, to="identity.tenant"
            ),
        ),
        migrations.AddField(
            model_name="recent",
            name="tenant",
            field=models.ForeignKey(
                db_constraint=False, on_delete=django.db.models.deletion.DO_NOTHING, to="identity.tenant"
            ),
        ),
        migrations.AddConstraint(
            model_name="favourite",
            constraint=models.UniqueConstraint(fields=("user_id", "company_id", "report_id"), name="favourite_once"),
        ),
        migrations.AddConstraint(
            model_name="recent",
            constraint=models.UniqueConstraint(fields=("user_id", "company_id", "report_id"), name="recent_once"),
        ),
        *(
            migrations.RunSQL(
                sql=f"""
                    ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
                    ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
                    CREATE POLICY tenant_isolation ON {table} USING ({PREDICATE}) WITH CHECK ({PREDICATE});
                """,
                reverse_sql=f"DROP POLICY IF EXISTS tenant_isolation ON {table};",
            )
            for table in TABLES
        ),
    ]
