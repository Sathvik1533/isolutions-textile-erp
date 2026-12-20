"""Provisional pieces and search snapshots (T08), with row-level security on app.tenant_id like every tenant table."""

import uuid
from typing import ClassVar

import django.contrib.postgres.fields
import django.db.models.deletion
from django.db import migrations, models
from django.db.migrations.operations.base import Operation

PREDICATE = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"
TABLES = ("reports_piece", "reports_snapshot")


class Migration(migrations.Migration):
    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("identity", "0003_tenant_routing_and_epoch_triggers"),
        ("orgctx", "0004_permission_epoch_truncate"),
        ("reports", "0001_initial"),
    ]

    operations: ClassVar[list[Operation]] = [
        migrations.CreateModel(
            name="Piece",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, primary_key=True, serialize=False)),
                ("piece_no", models.CharField(max_length=32)),
                ("quality", models.CharField(max_length=100)),
                ("design", models.CharField(max_length=100)),
                ("colour", models.CharField(max_length=100)),
                ("lot", models.CharField(max_length=32)),
                ("shade", models.CharField(max_length=32)),
                ("party", models.CharField(max_length=100)),
                ("meters", models.DecimalField(decimal_places=2, max_digits=12)),
                ("received_on", models.DateField()),
                ("branch", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="orgctx.branch")),
                ("company", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="orgctx.company")),
                (
                    "outlet",
                    models.ForeignKey(
                        blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, to="orgctx.outlet"
                    ),
                ),
                (
                    "tenant",
                    models.ForeignKey(
                        db_constraint=False, on_delete=django.db.models.deletion.DO_NOTHING, to="identity.tenant"
                    ),
                ),
            ],
            options={
                "indexes": [
                    models.Index(fields=["tenant", "company", "branch", "received_on"], name="piece_scope_received")
                ],
            },
        ),
        migrations.CreateModel(
            name="Snapshot",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, primary_key=True, serialize=False)),
                ("user_id", models.UUIDField()),
                ("session_id", models.UUIDField()),
                ("report_id", models.CharField(max_length=64)),
                ("manifest_version", models.PositiveIntegerField()),
                ("search_seq", models.BigIntegerField()),
                ("company_id", models.UUIDField()),
                ("branch_id", models.UUIDField()),
                ("outlet_id", models.UUIDField(null=True)),
                ("financial_year_id", models.UUIDField()),
                ("filters", models.JSONField()),
                ("row_ids", django.contrib.postgres.fields.ArrayField(base_field=models.UUIDField())),
                ("summary", models.JSONField()),
                ("watermark", models.DateTimeField()),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "tenant",
                    models.ForeignKey(
                        db_constraint=False, on_delete=django.db.models.deletion.DO_NOTHING, to="identity.tenant"
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("user_id", "session_id", "report_id"), name="snapshot_one_per_report"
                    )
                ],
            },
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
