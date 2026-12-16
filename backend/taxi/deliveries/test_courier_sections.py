from decimal import Decimal

from django.conf import settings
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from authapp.models import User

from .models import Delivery


@override_settings(PAYMENTS_LIVE_MODE=False)
class CourierSectionEarningsTests(APITestCase):
    def setUp(self):
        self.courier = User.objects.create_user(
            email="section-courier@example.com",
            password="StrongPass123",
            first_name="Section",
            last_name="Courier",
            phone_number="+22222550991",
            user_type="driver",
        )
        self.other = User.objects.create_user(
            email="section-other@example.com",
            password="StrongPass123",
            first_name="Other",
            last_name="Courier",
            phone_number="+22222550992",
            user_type="driver",
        )
        self.customer = User.objects.create_user(
            email="section-customer@example.com",
            password="StrongPass123",
            first_name="Section",
            last_name="Customer",
            phone_number="+22222550993",
            user_type="rider",
        )
        Delivery.objects.create(
            customer=self.customer,
            driver=self.courier,
            pickup="Tevragh Zeina",
            destination="Ksar",
            recipient_name="Amina",
            recipient_phone="+22222550994",
            recipient_code_hash="hashed-code",
            status="delivered",
            delivered_at=timezone.now(),
            fare=Decimal("100.00"),
            driver_earning=Decimal("80.00"),
            platform_commission=Decimal("20.00"),
            distance_km=Decimal("3.00"),
        )

    def test_live_payments_stay_off_and_earnings_use_stored_amounts(self):
        self.assertFalse(settings.PAYMENTS_LIVE_MODE)
        self.client.force_authenticate(self.courier)
        response = self.client.get("/deliveries/courier/earnings/?period=today")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["today"]["earnings"], "80.00")
        self.assertEqual(response.data["today"]["commission"], "20.00")
        self.assertEqual(response.data["today"]["gross"], "100.00")
        self.assertEqual(response.data["commission_policy"], {"courier_percent": 80, "yala_percent": 20})

    def test_another_courier_does_not_see_these_earnings(self):
        self.client.force_authenticate(self.other)
        response = self.client.get("/deliveries/courier/earnings/?period=all")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["all"]["count"], 0)
        self.assertEqual(response.data["all"]["earnings"], "0.00")

    def test_a_rider_cannot_read_courier_earnings(self):
        self.client.force_authenticate(self.customer)
        response = self.client.get("/deliveries/courier/earnings/")
        self.assertEqual(response.status_code, 403)

    def test_custom_period_rejects_an_invalid_range(self):
        self.client.force_authenticate(self.courier)
        response = self.client.get("/deliveries/courier/earnings/?period=custom&start=2026-12-20&end=2026-12-01")
        self.assertEqual(response.status_code, 400)
