"""Approved national taxi pricing (CEO directive, effective 2026-12-05).

Business rules under test:

    Regular : 100 MRU + 10 MRU/km
    Confort : 110 MRU + 10 MRU/km
    XL      : 120 MRU + 10 MRU/km
    Platform commission 30 %, driver 70 % of the trip fare.

The backend is the single authority: the mobile apps must never compute a
conflicting price, so these tests exercise ``resolve_ride_fare`` (the service the
estimate, booking, completion, payment and receipt paths all call).
"""

from decimal import Decimal

from django.test import TestCase

from locations.models import City, CityPricing, Region

from .models import GlobalFareConfig
from .pricing_service import (
    calculate_ride_app_fee,
    get_ride_commission_policy,
    resolve_ride_fare,
)

APPROVED = [
    # ride_type, 5 km total, 10 km total, 7.5 km total
    ("regular", Decimal("150.00"), Decimal("200.00"), Decimal("175.00")),
    ("comfort", Decimal("160.00"), Decimal("210.00"), Decimal("185.00")),
    ("xl", Decimal("170.00"), Decimal("220.00"), Decimal("195.00")),
]


def make_city(name):
    region = Region.objects.create(name=f"Region {name}")
    return City.objects.create(region=region, name=name, is_active=True)


class ApprovedNationalPricingTests(TestCase):
    def setUp(self):
        # No city override: exercise the global configuration.
        self.city = make_city("Nouakchott Test")

    def test_ceo_worked_examples_5_km(self):
        """Regular 150 / Confort 160 / XL 170 MRU for a 5 km trip."""
        for ride_type, five_km, _ten_km, _seven_five in APPROVED:
            with self.subTest(ride_type=ride_type):
                result = resolve_ride_fare(self.city, ride_type, Decimal("5"))
                self.assertEqual(result.estimated_fare, five_km)

    def test_base_plus_ten_per_km_at_10_km(self):
        for ride_type, _five_km, ten_km, _seven_five in APPROVED:
            with self.subTest(ride_type=ride_type):
                result = resolve_ride_fare(self.city, ride_type, Decimal("10"))
                self.assertEqual(result.estimated_fare, ten_km)

    def test_fractional_distance_is_proportional_not_rounded_up(self):
        """7.5 km must cost base + 75 MRU, not base + 80 MRU."""
        for ride_type, _five_km, _ten_km, seven_five in APPROVED:
            with self.subTest(ride_type=ride_type):
                result = resolve_ride_fare(self.city, ride_type, Decimal("7.5"))
                self.assertEqual(result.estimated_fare, seven_five)

    def test_zero_km_charges_exactly_the_base_fare(self):
        for ride_type, base in [
            ("regular", Decimal("100.00")),
            ("comfort", Decimal("110.00")),
            ("xl", Decimal("120.00")),
        ]:
            with self.subTest(ride_type=ride_type):
                result = resolve_ride_fare(self.city, ride_type, Decimal("0"))
                self.assertEqual(result.estimated_fare, base)

    def test_per_km_charge_is_ten_mru_for_all_three_categories(self):
        for ride_type in ("regular", "comfort", "xl"):
            with self.subTest(ride_type=ride_type):
                result = resolve_ride_fare(self.city, ride_type, Decimal("5"))
                self.assertEqual(result.per_km, Decimal("10.00"))
                self.assertEqual(result.distance_charge, Decimal("50.00"))

    def test_commission_split_is_30_70(self):
        policy = get_ride_commission_policy()
        self.assertEqual(policy["platform_percent"], Decimal("0.3000"))
        self.assertEqual(policy["driver_percent"], Decimal("0.7000"))

    def test_regular_10_km_splits_60_platform_140_driver(self):
        result = resolve_ride_fare(self.city, "regular", Decimal("10"))
        self.assertEqual(result.estimated_fare, Decimal("200.00"))
        self.assertEqual(result.app_fee, Decimal("60.00"))
        self.assertEqual(result.driver_earning, Decimal("140.00"))

    def test_commission_helper_matches_the_policy(self):
        self.assertEqual(calculate_ride_app_fee(Decimal("200.00"), Decimal("0.3")), Decimal("60.00"))

    def test_currency_is_mru(self):
        from taxi.market import MARKET

        self.assertEqual(MARKET["currency"], "MRU")

    def test_seeded_active_config_matches_the_approved_structure(self):
        expected = {
            "Regular": (Decimal("100.00"), Decimal("10.00")),
            "Comfort": (Decimal("110.00"), Decimal("10.00")),
            "XL": (Decimal("120.00"), Decimal("10.00")),
        }
        for ride_type, (base, per_km) in expected.items():
            with self.subTest(ride_type=ride_type):
                config = GlobalFareConfig.objects.get(
                    ride_type__iexact=ride_type, is_active=True
                )
                self.assertEqual(config.base_fare, base)
                self.assertEqual(config.per_km, per_km)
                self.assertEqual(config.minimum_fare, base)

    def test_superseded_configuration_is_kept_for_audit(self):
        """The migration must not delete the previous fares."""
        old_rows = GlobalFareConfig.objects.filter(
            ride_type__iexact="regular", is_active=False
        )
        self.assertTrue(old_rows.exists())


class CityOverrideStaysConsistentTests(TestCase):
    """A city override must follow the same national structure, not shadow it."""

    def test_city_pricing_rows_are_aligned_with_the_national_structure(self):
        city = make_city("Kiffa Test")
        CityPricing.objects.create(
            city=city,
            ride_type="regular",
            base_fare=Decimal("100.00"),
            per_km=Decimal("10.00"),
            minimum_fare=Decimal("100.00"),
        )
        result = resolve_ride_fare(city, "regular", Decimal("5"))
        self.assertEqual(result.source, "city")
        self.assertEqual(result.estimated_fare, Decimal("150.00"))
