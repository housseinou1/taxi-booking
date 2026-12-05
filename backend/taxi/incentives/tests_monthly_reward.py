"""Monthly driver reward engine — eligibility, exclusion and idempotency tests.

Business rules under test (CEO directive 2026-12-05):
  * 75 qualifying completed trips in one calendar month -> 2 000 MRU
  * rewarded once per driver per month, never twice
  * no platform commission deducted from the reward
  * cancelled / unpaid / refunded / test rides never count
  * a shared vehicle carrying several riders counts as one trip
  * months are Mauritania local time
"""

from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.test import TestCase
from django.utils import timezone

from authapp.models import User
from payments.models import Payment
from taxi.rides.models import Ride

from .models import (
    DriverMonthlyReward,
    DriverMonthlyRewardMilestone,
    MonthlyDriverRewardProgram,
)
from .services.monthly_reward import (
    build_reward_payload,
    claim_milestones,
    count_qualifying_trips,
    mark_reward_paid,
    month_bounds,
    refresh_monthly_reward,
)

PERIOD = (2026, 12)
QUALIFYING_TYPES = ["Regular", "Comfort", "XL"]


def make_driver(email="reward-driver@example.com"):
    return User.objects.create_user(
        email=email,
        password="StrongPass123",
        first_name="Reward",
        last_name="Driver",
        phone_number="+22222667799",
        phone_verified_at=timezone.now(),
        national_id_number="9876543210",
        user_type="driver",

    )


def make_ride(driver, *, when, ride_type="Regular", status="completed", share_session=None):
    return Ride.objects.create(
        rider=driver,
        driver=driver,
        pickup="A",
        destination="B",
        ride_type=ride_type,
        status=status,
        distance_km=Decimal("5.00"),
        fare=Decimal("150.00"),
        app_fee=Decimal("45.00"),
        driver_earning=Decimal("105.00"),
        completed_at=when if status == "completed" else None,
        share_session=share_session,
    )


def make_payment(ride, *, status="paid", method="cash"):
    return Payment.objects.create(
        rider=ride.rider,
        ride_id=ride.id,
        amount=Decimal("150.00"),
        app_fee=Decimal("45.00"),
        driver_earning=Decimal("105.00"),
        status=status,
        method=method,
    )


class MonthlyRewardEligibilityTests(TestCase):
    def setUp(self):
        self.driver = make_driver()
        self.program = MonthlyDriverRewardProgram.objects.get(
            code=MonthlyDriverRewardProgram.DEFAULT_CODE
        )
        start, _end = month_bounds(*PERIOD)
        # 10:00 local time on the 3rd of the month.
        self.when = start + timedelta(days=2, hours=10)

    def _add_paid_trips(self, count, **kwargs):
        rides = []
        for _ in range(count):
            ride = make_ride(self.driver, when=self.when, **kwargs)
            make_payment(ride)
            rides.append(ride)
        return rides

    def test_74_trips_is_not_qualified(self):
        self._add_paid_trips(74)
        record, _ = refresh_monthly_reward(self.driver, *PERIOD)

        self.assertEqual(record.qualifying_trips, 74)
        self.assertEqual(record.status, "in_progress")
        self.assertEqual(record.reward_amount, Decimal("0.00"))
        self.assertEqual(record.trips_remaining, 1)

    def test_75_trips_qualifies_for_the_full_reward(self):
        self._add_paid_trips(75)
        record, _ = refresh_monthly_reward(self.driver, *PERIOD)

        self.assertEqual(record.qualifying_trips, 75)
        self.assertEqual(record.status, "qualified")
        # Full 2 000 MRU: the 30 % commission is never applied to the reward.
        self.assertEqual(record.reward_amount, Decimal("2000.00"))
        self.assertEqual(record.trips_remaining, 0)
        self.assertEqual(record.progress_percent, 100)
        self.assertIsNotNone(record.qualified_at)

    def test_more_than_75_trips_still_yields_exactly_one_reward(self):
        self._add_paid_trips(90)

        first, _ = refresh_monthly_reward(self.driver, *PERIOD)
        second, _ = refresh_monthly_reward(self.driver, *PERIOD)
        third, _ = refresh_monthly_reward(self.driver, *PERIOD)

        self.assertEqual(first.pk, second.pk)
        self.assertEqual(second.pk, third.pk)
        self.assertEqual(
            DriverMonthlyReward.objects.filter(driver=self.driver).count(), 1
        )
        self.assertEqual(third.qualifying_trips, 90)
        self.assertEqual(third.reward_amount, Decimal("2000.00"))

    def test_cancelled_unpaid_refunded_and_test_rides_do_not_count(self):
        self._add_paid_trips(74)

        make_ride(self.driver, when=self.when, status="cancelled")
        make_ride(self.driver, when=self.when, status="in_progress")
        make_ride(self.driver, when=self.when)  # completed but never paid
        refunded = make_ride(self.driver, when=self.when)
        test_paid = make_ride(self.driver, when=self.when)
        make_payment(refunded, status="refunded")
        make_payment(test_paid, method="test")

        record, _ = refresh_monthly_reward(self.driver, *PERIOD)
        self.assertEqual(record.qualifying_trips, 74)
        self.assertEqual(record.status, "in_progress")

    def test_share_ride_counts_once_per_vehicle_not_per_passenger(self):
        from taxi.rides.models import ShareRideSession

        session = ShareRideSession.objects.create(driver=self.driver)
        ride_a = make_ride(self.driver, when=self.when, share_session=session)
        ride_b = make_ride(self.driver, when=self.when, share_session=session)
        make_payment(ride_a)
        make_payment(ride_b)
        self._add_paid_trips(73)

        self.assertEqual(
            count_qualifying_trips(self.driver, *PERIOD, QUALIFYING_TYPES), 74
        )

    def test_previous_month_trips_have_their_own_record(self):
        self._add_paid_trips(75)
        previous_start, _ = month_bounds(2026, 11)
        previous_ride = make_ride(self.driver, when=previous_start + timedelta(days=1))
        make_payment(previous_ride)

        current, _ = refresh_monthly_reward(self.driver, *PERIOD)
        previous, _ = refresh_monthly_reward(self.driver, 2026, 11)

        self.assertEqual(current.qualifying_trips, 75)
        self.assertEqual(previous.qualifying_trips, 1)
        self.assertNotEqual(current.pk, previous.pk)

    def test_month_boundaries_use_mauritania_local_time(self):
        start, end = month_bounds(2026, 12)
        self.assertEqual(
            start, datetime(2026, 12, 1, tzinfo=ZoneInfo("Africa/Nouakchott"))
        )
        self.assertEqual(
            end, datetime(2027, 1, 1, tzinfo=ZoneInfo("Africa/Nouakchott"))
        )

    def test_a_trip_completed_just_before_the_month_boundary_is_excluded(self):
        start, _end = month_bounds(*PERIOD)
        ride = make_ride(self.driver, when=start - timedelta(minutes=1))
        make_payment(ride)

        self.assertEqual(
            count_qualifying_trips(self.driver, *PERIOD, QUALIFYING_TYPES), 0
        )



class MonthlyRewardPayoutSafetyTests(TestCase):
    def setUp(self):
        self.driver = make_driver("reward-payout@example.com")
        start, _ = month_bounds(*PERIOD)
        for _ in range(75):
            ride = make_ride(self.driver, when=start + timedelta(days=2))
            make_payment(ride)
        self.record, _ = refresh_monthly_reward(self.driver, *PERIOD)

    def test_reward_is_qualified_but_no_money_moves(self):
        self.assertEqual(self.record.status, "qualified")
        self.assertIsNone(self.record.wallet_transaction)
        self.assertIsNone(self.record.paid_at)

    def test_payout_refused_while_the_program_has_payouts_disabled(self):
        self.assertFalse(self.record.program.payouts_enabled)
        record, outcome = mark_reward_paid(self.record)
        self.assertEqual(outcome, "payouts_disabled")
        self.assertEqual(record.status, "qualified")

    def test_payout_refused_without_an_authorised_wallet_transaction(self):
        self.record.program.payouts_enabled = True
        self.record.program.save(update_fields=["payouts_enabled"])
        record, outcome = mark_reward_paid(self.record)
        self.assertEqual(outcome, "missing_wallet_transaction")
        self.assertEqual(record.status, "qualified")

    def test_paying_twice_is_idempotent_and_credits_once(self):
        from payments.models import WalletAccount, WalletTransaction

        self.record.program.payouts_enabled = True
        self.record.program.save(update_fields=["payouts_enabled"])
        wallet = WalletAccount.objects.create(owner=self.driver)
        transaction_row = WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type="bonus",
            status="completed",
            amount=Decimal("2000.00"),
            is_credit=True,
            balance_after=Decimal("2000.00"),
            reference=self.record.idempotency_key,
        )

        first, outcome = mark_reward_paid(self.record, transaction_row)
        self.assertEqual(outcome, "paid")
        second, outcome_again = mark_reward_paid(first, transaction_row)
        self.assertEqual(outcome_again, "already_paid")
        self.assertEqual(second.paid_at, first.paid_at)
        self.assertEqual(
            WalletTransaction.objects.filter(
                reference=self.record.idempotency_key
            ).count(),
            1,
        )

    def test_idempotency_key_is_unique_per_driver_and_month(self):
        self.assertEqual(
            self.record.idempotency_key,
            f"monthly-reward:{self.driver.pk}:2026-12",
        )


class MonthlyRewardMilestoneTests(TestCase):
    def setUp(self):
        self.driver = make_driver("reward-milestone@example.com")
        start, _ = month_bounds(*PERIOD)
        for _ in range(50):
            ride = make_ride(self.driver, when=start + timedelta(days=1))
            make_payment(ride)
        self.record, _ = refresh_monthly_reward(self.driver, *PERIOD)

    def test_milestones_are_claimed_once_only(self):
        first = claim_milestones(self.driver, self.record)
        second = claim_milestones(self.driver, self.record)

        self.assertEqual(first, ["trips_25", "trips_50"])
        self.assertEqual(second, [])
        self.assertEqual(
            DriverMonthlyRewardMilestone.objects.filter(driver=self.driver).count(),
            2,
        )

    def test_api_payload_contains_everything_the_driver_card_needs(self):
        payload = build_reward_payload(self.driver, *PERIOD)

        self.assertTrue(payload["available"])
        self.assertEqual(payload["qualifying_trips"], 50)
        self.assertEqual(payload["trips_remaining"], 25)
        self.assertEqual(payload["status"], "in_progress")
        self.assertEqual(payload["program"]["target_trips"], 75)
        self.assertEqual(payload["program"]["reward_amount"], "2000.00")
        self.assertEqual(payload["currency"], "MRU")
        self.assertEqual(
            payload["program"]["name"]["fr"], "Prime mensuelle des chauffeurs YALA"
        )
        self.assertEqual(
            payload["program"]["name"]["ar"], "المكافأة الشهرية لسائقي يالا"
        )

