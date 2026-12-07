# Refund status for prepaid deliveries cancelled before pickup (CEO policy).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("deliveries", "0023_driverdeliverysettings_courier_date_of_birth_and_more"),
    ]

    operations = [
        migrations.AlterField(
            model_name="delivery",
            name="payment_status",
            field=models.CharField(
                choices=[
                    ("pending", "Pending"),
                    ("paid", "Paid"),
                    ("failed", "Failed"),
                    ("refunded", "Refunded"),
                ],
                default="pending",
                max_length=20,
            ),
        ),
    ]
