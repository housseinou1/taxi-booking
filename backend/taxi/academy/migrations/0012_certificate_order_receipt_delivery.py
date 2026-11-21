from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("academy", "0011_cv_payment_policy"),
    ]

    operations = [
        migrations.AddField(
            model_name="certificateprintorder",
            name="receipt_number",
            field=models.CharField(blank=True, max_length=40, unique=True),
        ),
        migrations.AddField(
            model_name="certificateprintorder",
            name="receipt_issued_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="certificateprintorder",
            name="delivery_fee_mru",
            field=models.DecimalField(decimal_places=2, default=Decimal("0.00"), max_digits=8),
        ),
        migrations.AddField(
            model_name="certificateprintorder",
            name="delivery_fee_confirmed",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="certificateprintorder",
            name="delivery_fee_confirmed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
