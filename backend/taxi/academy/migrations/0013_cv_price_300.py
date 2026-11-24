# Generated for the CEO-approved CV price change (150 -> 300 MRU).

from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("academy", "0012_certificate_order_receipt_delivery"),
    ]

    operations = [
        migrations.AlterField(
            model_name="cvpayment",
            name="price_mru",
            field=models.DecimalField(decimal_places=2, default=Decimal("300.00"), max_digits=8),
        ),
    ]
