"""Waiting fee becomes a single flat charge — CEO directive 2026-12-06.

The previous semantics charged ``per_minute_fee`` for every chargeable minute,
which produced excessive totals (e.g. 10 minutes of waiting -> 500 MRU).

The approved rule is now:

* first ``free_minutes`` are free,
* then a single fixed charge of ``flat_fee`` (default 50 MRU),
* never more than once per trip and never more than ``flat_fee`` total.

``per_minute_fee`` is kept (not dropped) so historical configuration rows and
audit trails remain intact; billing code no longer reads it.
"""

from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("app_settings", "0010_national_pricing_2026_12"),
    ]

    operations = [
        migrations.AddField(
            model_name="waitingfeeconfig",
            name="flat_fee",
            field=models.DecimalField(
                decimal_places=2,
                default=Decimal("50.00"),
                help_text="Single fixed waiting charge applied once after the free window.",
                max_digits=10,
            ),
        ),
    ]
