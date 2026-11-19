from django.db import migrations, models


def backfill_courier_status(apps, schema_editor):
    """Preserve existing courier standing: a user's courier approval lived on
    DriverProfile.status before this field existed, so copy it across."""
    DriverDeliverySettings = apps.get_model("deliveries", "DriverDeliverySettings")
    DriverProfile = apps.get_model("drivers", "DriverProfile")

    legacy_status = {
        row.user_id: row.status for row in DriverProfile.objects.all().only("user_id", "status")
    }
    valid = {"pending", "pending_review", "approved", "rejected"}
    for settings in DriverDeliverySettings.objects.all().iterator():
        status_value = legacy_status.get(settings.driver_id, "pending")
        settings.courier_status = status_value if status_value in valid else "pending"
        settings.save(update_fields=["courier_status"])


class Migration(migrations.Migration):

    dependencies = [
        ("deliveries", "0020_delivery_prepay_payment_methods"),
        ("drivers", "0027_driverdocument_admin_request_note_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="driverdeliverysettings",
            name="courier_status",
            field=models.CharField(
                choices=[
                    ("pending", "Pending"),
                    ("pending_review", "Pending Review"),
                    ("approved", "Approved"),
                    ("rejected", "Rejected"),
                ],
                db_index=True,
                default="pending",
                max_length=20,
            ),
        ),
        migrations.RunPython(backfill_courier_status, migrations.RunPython.noop),
    ]
