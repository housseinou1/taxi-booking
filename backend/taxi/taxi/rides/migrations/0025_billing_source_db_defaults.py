"""Add database-level defaults for the corporate billing columns.

Migration 0021_ride_corporate_billing created ``billing_source`` and
``cost_center`` as NOT NULL with only a Python-side default. Any deployed
code path that does not explicitly set them (older builds, scripts, direct
ORM usage) then crashes with an IntegrityError — which is exactly what
happened in production on 2026-12-08 when a stale code build met the
migrated schema.

Setting real database defaults makes the schema self-defending: the columns
can no longer receive NULL regardless of which code version writes the row.
"""

from django.db import migrations


def set_billing_defaults(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(
        "ALTER TABLE rides_ride "
        "ALTER COLUMN billing_source SET DEFAULT 'personal', "
        "ALTER COLUMN cost_center SET DEFAULT ''"
    )


def drop_billing_defaults(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(
        "ALTER TABLE rides_ride "
        "ALTER COLUMN billing_source DROP DEFAULT, "
        "ALTER COLUMN cost_center DROP DEFAULT"
    )


class Migration(migrations.Migration):

    dependencies = [
        ("rides", "0024_align_share_session_status_choices"),
    ]

    operations = [
        migrations.RunPython(set_billing_defaults, drop_billing_defaults),
    ]
