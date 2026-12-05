"""Approved national taxi pricing — effective 2026-12-05.

CEO directive (2026-12-05):

    Regular : 100 MRU base + 10 MRU / km
    Confort : 110 MRU base + 10 MRU / km
    XL      : 120 MRU base + 10 MRU / km

The base fare is also the minimum fare, and fractional kilometres are billed
proportionally. The 30 % / 70 % commission split is unchanged.

This migration makes the database agree with ``taxi/market.py``:

* a new *active* ``GlobalFareConfig`` row per category (the previous active row is
  deactivated and kept for audit, so historical configuration is never lost), and
* the per-city ``CityPricing`` overrides re-aligned to the same national values —
  otherwise an old city row would silently shadow the new structure.

Trips already booked keep their own price: ``RidePricingSnapshot`` is captured at
ride creation and is never rewritten here.
"""

from decimal import Decimal

from django.db import migrations

# Africa/Nouakchott is UTC+0 all year round (no DST).
EFFECTIVE_FROM = "2026-12-05T00:00:00+00:00"

APPROVED_FARES = [
    {
        "ride_type": "Regular",
        "city_ride_type": "regular",
        "base_fare": Decimal("100.00"),
        "per_km": Decimal("10.00"),
        "minimum_fare": Decimal("100.00"),
    },
    {
        "ride_type": "Comfort",
        "city_ride_type": "comfort",
        "base_fare": Decimal("110.00"),
        "per_km": Decimal("10.00"),
        "minimum_fare": Decimal("110.00"),
    },
    {
        "ride_type": "XL",
        "city_ride_type": "xl",
        "base_fare": Decimal("120.00"),
        "per_km": Decimal("10.00"),
        "minimum_fare": Decimal("120.00"),
    },
]


def apply_national_pricing(apps, schema_editor):
    GlobalFareConfig = apps.get_model("app_settings", "GlobalFareConfig")
    CityPricing = apps.get_model("locations", "CityPricing")

    for fare in APPROVED_FARES:
        current = GlobalFareConfig.objects.filter(
            ride_type__iexact=fare["ride_type"],
            is_active=True,
        ).first()

        already_applied = (
            current is not None
            and Decimal(current.base_fare) == fare["base_fare"]
            and Decimal(current.per_km) == fare["per_km"]
            and Decimal(current.minimum_fare) == fare["minimum_fare"]
        )
        if already_applied:
            continue

        # Historical rows are preserved (audit trail) but no longer active.
        GlobalFareConfig.objects.filter(
            ride_type__iexact=fare["ride_type"],
            is_active=True,
        ).update(is_active=False)

        GlobalFareConfig.objects.create(
            ride_type=fare["ride_type"],
            base_fare=fare["base_fare"],
            per_km=fare["per_km"],
            minimum_fare=fare["minimum_fare"],
            is_active=True,
            effective_from=EFFECTIVE_FROM,
        )

        # One national structure: city overrides must not keep the old numbers.
        CityPricing.objects.filter(ride_type__iexact=fare["city_ride_type"]).update(
            base_fare=fare["base_fare"],
            per_km=fare["per_km"],
            minimum_fare=fare["minimum_fare"],
        )


def reverse_national_pricing(apps, schema_editor):
    """Re-activate the previous configuration (best effort, audit only).

    The superseded ``GlobalFareConfig`` rows are still present, so the reversal
    simply switches the active flag back to the most recent older row.
    """
    GlobalFareConfig = apps.get_model("app_settings", "GlobalFareConfig")

    for fare in APPROVED_FARES:
        active = GlobalFareConfig.objects.filter(
            ride_type__iexact=fare["ride_type"],
            is_active=True,
        ).order_by("-effective_from", "-created_at")
        active_first = active.first()
        if active_first is None:
            continue
        previous = (
            GlobalFareConfig.objects.filter(ride_type__iexact=fare["ride_type"])
            .exclude(pk=active_first.pk)
            .order_by("-effective_from", "-created_at")
            .first()
        )
        if previous is None:
            continue
        active.update(is_active=False)
        previous.is_active = True
        previous.save(update_fields=["is_active"])


class Migration(migrations.Migration):

    dependencies = [
        ("app_settings", "0009_alter_pricingauditlog_id"),
        ("locations", "0004_repair_missing_location_tables"),
    ]

    operations = [
        migrations.RunPython(apply_national_pricing, reverse_national_pricing),
    ]
