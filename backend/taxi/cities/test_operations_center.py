from django.contrib.auth import get_user_model
from django.test import TestCase

from cities.models import City, Region
from cities.operations_center import (
    build_city_operations,
    build_city_performance,
    can_access_operating_city,
)


class CityOperationsTests(TestCase):
    def setUp(self):
        User = get_user_model()
        nkc_region, _ = Region.objects.get_or_create(name="Nouakchott")
        trarza, _ = Region.objects.get_or_create(name="Trarza")
        other, _ = Region.objects.get_or_create(name="Other")
        self.nouakchott, _ = City.objects.get_or_create(region=nkc_region, name="Nouakchott")
        self.rosso, _ = City.objects.get_or_create(region=trarza, name="Rosso")
        self.town, _ = City.objects.get_or_create(region=other, name="Boutilimit")
        self.nkc_driver = User.objects.create_user(
            email="driver-nkc@yala.mr",
            password="testpass123",
            phone_number="+22245001001",
            national_id_number="CITY0001",
            user_type="driver",
            city=self.nouakchott,
        )
        User.objects.create_user(
            email="rider-nkc@yala.mr",
            password="testpass123",
            phone_number="+22245001002",
            national_id_number="CITY0002",
            user_type="rider",
            city=self.nouakchott,
        )
        User.objects.create_user(
            email="test-driver@yala.test",
            password="testpass123",
            phone_number="+22245001003",
            national_id_number="CITY0003",
            user_type="driver",
            city=self.nouakchott,
        )
        User.objects.create_user(
            email="loose-rider@yala.mr",
            password="testpass123",
            phone_number="+22245001004",
            national_id_number="CITY0004",
            user_type="rider",
        )
        User.objects.create_user(
            email="town-driver@yala.mr",
            password="testpass123",
            phone_number="+22245001005",
            national_id_number="CITY0005",
            user_type="driver",
            city=self.town,
        )
        self.rosso_admin = User.objects.create_user(
            email="rosso-admin@yala.mr",
            password="testpass123",
            phone_number="+22245001006",
            national_id_number="CITY0006",
            user_type="rider",
            city=self.rosso,
        )
        self.ceo = User.objects.create_superuser(
            email="ceo-city@yala.mr",
            password="testpass123",
            phone_number="+22245001007",
            national_id_number="CITY0007",
        )

    def test_national_counts_exclude_test_and_keep_unassigned(self):
        payload = build_city_operations(user=self.ceo, include_test=False)
        by_name = {row["name"]: row for row in payload["cities"]}
        self.assertEqual(len(by_name), 14)
        self.assertIn("Nouakchott", by_name)
        self.assertEqual(by_name["Toulel"]["place_kind"], "village")
        self.assertEqual(by_name["Toulel"]["drivers"]["total"], 0)
        self.assertIn("Rosso", by_name)
        self.assertGreaterEqual(by_name["Nouakchott"]["drivers"]["total"], 1)
        self.assertGreaterEqual(by_name["Nouakchott"]["riders"]["total"], 1)
        self.assertGreaterEqual(payload["unassigned"]["drivers"], 1)
        self.assertGreaterEqual(payload["unassigned"]["riders"], 1)
        self.assertEqual(
            payload["national"]["drivers"],
            sum(row["drivers"]["total"] for row in payload["cities"]),
        )

        included = build_city_operations(user=self.ceo, include_test=True)
        nkc = next(row for row in included["cities"] if row["name"] == "Nouakchott")
        self.assertEqual(
            nkc["drivers"]["total"] - by_name["Nouakchott"]["drivers"]["total"],
            1,
        )

    def test_national_ride_total_counts_a_cross_city_ride_once(self):
        from decimal import Decimal

        from taxi.rides.models import Ride

        User = get_user_model()
        rosso_driver = User.objects.create_user(
            email="rosso-driver@yala.mr",
            password="testpass123",
            phone_number="+22245001008",
            national_id_number="CITY0008",
            user_type="driver",
            city=self.rosso,
        )
        rider = User.objects.get(email="rider-nkc@yala.mr")
        Ride.objects.create(
            rider=rider,
            driver=rosso_driver,
            pickup="Nouakchott",
            destination="Rosso",
            fare=Decimal("100.00"),
            app_fee=Decimal("30.00"),
            status="completed",
        )
        payload = build_city_operations(user=self.ceo, include_test=False)
        by_name = {row["name"]: row for row in payload["cities"]}
        self.assertEqual(by_name["Nouakchott"]["overlap"]["completed_rides"], 1)
        self.assertEqual(by_name["Rosso"]["overlap"]["completed_rides"], 1)
        city_sum = sum(row["drivers"]["completed_rides"] for row in payload["cities"])
        self.assertEqual(payload["national"]["completed_rides"], city_sum - 1)
        self.assertEqual(payload["national"]["cross_city_rides"], 1)

    def test_financial_totals_attribute_a_cross_city_ride_once(self):
        from decimal import Decimal

        from taxi.rides.models import Ride

        User = get_user_model()
        rosso_driver = User.objects.create_user(
            email="rosso-driver-finance@yala.mr",
            password="testpass123",
            phone_number="+22245001018",
            national_id_number="CITY0018",
            user_type="driver",
            city=self.rosso,
        )
        rider = User.objects.get(email="rider-nkc@yala.mr")
        Ride.objects.create(
            rider=rider,
            driver=rosso_driver,
            pickup="Nouakchott",
            destination="Rosso",
            fare=Decimal("100.00"),
            app_fee=Decimal("30.00"),
            status="completed",
        )
        report = build_city_performance(user=self.ceo, include_test=False, period="all")
        by_name = {row["name"]: row for row in report["rows"]}
        self.assertEqual(by_name["Nouakchott"]["service_revenue_mru"], "100.00")
        self.assertEqual(by_name["Nouakchott"]["driver_earnings_mru"], "70.00")
        self.assertEqual(by_name["Nouakchott"]["yala_commission_mru"], "30.00")
        self.assertEqual(by_name["Rosso"]["service_revenue_mru"], "0.00")
        self.assertEqual(by_name["Nouakchott"]["finance"]["net_earnings_mru"], None)
        city_revenue = sum(Decimal(row["service_revenue_mru"]) for row in report["rows"])
        city_revenue += Decimal(report["unassigned"]["service_revenue_mru"])
        self.assertEqual(Decimal(report["national"]["service_revenue_mru"]), city_revenue)
        yesterday = build_city_performance(user=self.ceo, include_test=False, period="yesterday")
        yesterday_nkc = next(row for row in yesterday["rows"] if row["name"] == "Nouakchott")
        self.assertEqual(yesterday_nkc["completed_rides"], 0)
        scoped = build_city_performance(user=self.rosso_admin, include_test=False, period="all")
        self.assertEqual([row["name"] for row in scoped["rows"]], ["Rosso"])
        self.assertIsNone(scoped["unassigned"])

    def test_city_admin_cannot_see_another_city(self):
        self.assertFalse(can_access_operating_city(self.rosso_admin, self.nouakchott))
        self.assertTrue(can_access_operating_city(self.rosso_admin, self.rosso))
        scoped = build_city_operations(user=self.rosso_admin)
        self.assertEqual([row["name"] for row in scoped["cities"]], ["Rosso"])
        self.assertTrue(can_access_operating_city(self.ceo, self.nouakchott))

    def test_admin_permissions_limit_a_city_administrator(self):
        from operations.admin_permissions_service import build_admin_permissions

        restricted = build_admin_permissions(self.rosso_admin)
        self.assertFalse(restricted["national_city_access"])
        self.assertEqual(restricted["authorized_city_names"], ["Rosso"])

        national = build_admin_permissions(self.ceo)
        self.assertTrue(national["national_city_access"])
        self.assertEqual(len(national["authorized_city_names"]), 14)
        self.assertIn("Toulel", national["authorized_city_names"])
        self.assertIn("Nouakchott", national["authorized_city_names"])
