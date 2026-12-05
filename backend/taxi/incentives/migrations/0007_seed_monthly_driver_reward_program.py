"""Seed the approved monthly driver promotion.

CEO directive (2026-12-05): every eligible driver who completes at least 75
qualifying trips in one calendar month receives 2 000 MRU, in full, with no
commission deducted, once per driver per month, across all operating cities.

``payouts_enabled`` stays **False**: the promotion is tracked and displayed, but
no money moves until the CEO authorises payouts explicitly.
"""

from datetime import date
from decimal import Decimal

from django.db import migrations

PROGRAM_CODE = "yala_monthly_driver_reward"


def seed_program(apps, schema_editor):
    Program = apps.get_model("incentives", "MonthlyDriverRewardProgram")

    Program.objects.update_or_create(
        code=PROGRAM_CODE,
        defaults={
            "name_en": "YALA Monthly Driver Reward",
            "name_fr": "Prime mensuelle des chauffeurs YALA",
            "name_ar": "المكافأة الشهرية لسائقي يالا",
            "target_trips": 75,
            "reward_amount": Decimal("2000.00"),
            "currency": "MRU",
            "ride_types": ["Regular", "Comfort", "XL"],
            "city_scope": [],  # every operating city
            "starts_on": date(2026, 12, 1),
            "ends_on": None,
            "is_active": True,
            "payouts_enabled": False,
        },
    )


def unseed_program(apps, schema_editor):
    Program = apps.get_model("incentives", "MonthlyDriverRewardProgram")
    Program.objects.filter(code=PROGRAM_CODE).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("incentives", "0006_monthlydriverrewardprogram_and_more"),
    ]

    operations = [
        migrations.RunPython(seed_program, unseed_program),
    ]
