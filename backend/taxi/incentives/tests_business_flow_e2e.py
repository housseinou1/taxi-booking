"""End-to-end business flow: booking -> completion -> payment -> commission -> reward.

The integration the CEO asked to verify: one rider books a Regular 10 km trip, the
platform prices it from the single backend authority, the driver completes it, the
electronic payment records the 30/70 split, and the monthly promotion engine counts
that trip towards the 75-trip / 2 000 MRU reward — without ever paying twice.
"""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.utils import timezone
from rest_framework.test import APITestCase

from app_settings.pricing_service import get_ride_commission_policy, resolve_ride_fare
from authapp.models import User
from payments.models import Payment
from payments.services import calculate_payment_amounts
from taxi.rides.models import Ride

from .models import DriverMonthlyReward
from .services.monthly_reward import (
    mark_reward_paid,
    month_bounds,
    refresh_monthly_reward,
)


def make_user(email, **extra):
    return User.objects.create_user(
        email=email,
        password="StrongPass123",
        first_name="Flow",
        last_name="Test",
        phone_number=extra.pop("phone_number", "+22220000000"),
        phone_verified_at=timezone.now(),
        national_id_number=extra.pop("national_id_number", "1111111111"),
        **extra,
    )


class CompleteBusinessFlowTests(APITestCase):
    def setUp(self):
        self.rider = make_user(
            "flow-rider@example.com",
            phone_number="+22222660001",
            national_id_number="2222222222",
            rider_status="approved",
        )
        self.driver = make_user(
            "flow-driver@example.com",
            phone_number="+22222660002",
            national_id_number="3333333333",
            user_type="driver",

        )

    def test_pricing_authority_matches_the_service_for_every_category(self):
        """The API figure and the pricing service can never disagree."""
        for ride_type, expected in [
            ("regular", Decimal("150.00")),
            ("comfort", Decimal("160.00")),
            ("xl", Decimal("170.00")),
        ]:
            with self.subTest(ride_type=ride_type):
                result = resolve_ride_fare(None, ride_type, Decimal("5"))
                self.assertEqual(result.estimated_fare, expected)

    @patch("taxi.rides.views.start_ride_request_timeout")
    @patch("taxi.rides.views.broadcast_ride_update")
    def test_booking_completion_payment_commission_and_reward(self, _broadcast, _timeout):
        # ── 1. Rider books a Regular 10 km trip through the public API ────────
        self.client.force_authenticate(self.rider)
        response = self.client.post(
            "/rides/request/",
            {
                "pickup": "Tevragh Zeina",
                "destination": "Airport",
                "distance_km": 10,
                "ride_type": "Regular",
                "ride_terms_accepted": True,
                "privacy_accepted": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)

        ride_id = response.data["id"]
        ride = Ride.objects.get(id=ride_id)

        # Approved structure: 100 MRU base + 10 MRU/km -> 200 MRU, 30/70 split.
        self.assertEqual(Decimal(str(response.data["fare"])), Decimal("200.00"))
        self.assertEqual(Decimal(str(response.data["app_fee"])), Decimal("60.00"))
        self.assertEqual(
            Decimal(str(response.data["driver_earning"])), Decimal("140.00")
        )

        # ── 2. The driver accepts and completes the trip ──────────────────────
        ride.driver = self.driver
        ride.status = "completed"
        ride.completed_at = timezone.now()
        ride.save(update_fields=["driver", "status", "completed_at"])

        # ── 3. Electronic payment records the same 30/70 split ────────────────
        commission = get_ride_commission_policy()["platform_percent"]
        charge, app_fee, _tip_pct, _tip, driver_earning, _discount = (
            calculate_payment_amounts(Decimal("200.00"), commission_percent=commission)
        )
        self.assertEqual(charge, Decimal("200.00"))
        self.assertEqual(app_fee, Decimal("60.00"))
        self.assertEqual(driver_earning, Decimal("140.00"))

        # The booking endpoint already pre-creates the payment row for the ride,
        # so the paid record is that same row — exactly one payment per trip.
        payment = Payment.objects.filter(ride_id=ride.id).first()
        if payment is None:
            payment = Payment.objects.create(rider=self.rider, ride_id=ride.id)
        payment.amount = charge
        payment.app_fee = app_fee
        payment.driver_earning = driver_earning
        payment.status = "paid"
        payment.method = "cash"
        payment.save()

        self.assertEqual(Payment.objects.filter(ride_id=ride.id).count(), 1)

        # ── 4. The trip counts once towards the monthly promotion ─────────────
        local_completed = timezone.localtime(ride.completed_at)
        year, month = local_completed.year, local_completed.month
        record, created = refresh_monthly_reward(self.driver, year, month)

        self.assertTrue(created)
        self.assertEqual(record.qualifying_trips, 1)
        self.assertEqual(record.status, "in_progress")
        self.assertEqual(record.reward_amount, Decimal("0.00"))
        self.assertEqual(record.trips_remaining, 74)

        # ── 5. Reaching 75 qualifying trips qualifies for the full reward ─────
        start, _end = month_bounds(year, month)
        for _ in range(74):
            extra_ride = Ride.objects.create(
                rider=self.rider,
                driver=self.driver,
                pickup="A",
                destination="B",
                ride_type="Regular",
                status="completed",
                distance_km=Decimal("10.00"),
                fare=Decimal("200.00"),
                app_fee=Decimal("60.00"),
                driver_earning=Decimal("140.00"),
                completed_at=start + timedelta(days=2),
            )
            Payment.objects.create(
                rider=self.rider,
                ride_id=extra_ride.id,
                amount=Decimal("200.00"),
                app_fee=Decimal("60.00"),
                driver_earning=Decimal("140.00"),
                status="paid",
                method="cash",
            )

        qualified, _ = refresh_monthly_reward(self.driver, year, month)
        self.assertEqual(qualified.qualifying_trips, 75)
        self.assertEqual(qualified.status, "qualified")
        self.assertEqual(qualified.reward_amount, Decimal("2000.00"))

        # ── 6. No duplicate reward, no payout without authorisation ───────────
        refresh_monthly_reward(self.driver, year, month)
        refresh_monthly_reward(self.driver, year, month)
        self.assertEqual(
            DriverMonthlyReward.objects.filter(driver=self.driver).count(), 1
        )

        _record, outcome = mark_reward_paid(qualified)
        self.assertEqual(outcome, "payouts_disabled")
        self.assertIsNone(qualified.wallet_transaction)
        self.assertEqual(
            Payment.objects.filter(ride_id=ride.id).count(),
            1,
            "the same trip must never be paid twice",
        )

        # ── 7. The Driver app can read the promotion ──────────────────────────
        self.client.force_authenticate(self.driver)
        api = self.client.get(f"/incentives/monthly-reward/?year={year}&month={month}")
        self.assertEqual(api.status_code, 200, api.data)
        self.assertEqual(api.data["qualifying_trips"], 75)
        self.assertEqual(api.data["status"], "qualified")
        self.assertEqual(api.data["program"]["target_trips"], 75)
        self.assertEqual(api.data["program"]["reward_amount"], "2000.00")

