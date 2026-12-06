"""Sandbox reward payout tests: approval, wallet credit, duplicate and reconciliation.

The financial-safety guarantees for §5 of the CEO directive:

  * the full 2 000 MRU is credited exactly once per driver and month;
  * nothing is credited without an explicit approval, and nothing is approved
    while payouts are disabled;
  * a wallet movement can settle one reward only and must match driver, amount,
    purpose and period reference;
  * a retry (or a crash after the ledger write) never credits twice;
  * each period reconciles.
"""

from datetime import timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone

from authapp.models import User
from payments.models import Payment, WalletAccount, WalletTransaction
from taxi.rides.models import Ride

from .models import DriverMonthlyReward, MonthlyDriverRewardProgram
from .services.monthly_reward import month_bounds, refresh_monthly_reward
from .services.reward_payout import (
    RewardPayoutError,
    approve_reward,
    authorize_reward_payment,
    credit_reward,
    reconcile_period,
    reject_reward,
    reward_reference,
    validate_wallet_transaction,
)

PERIOD = (2026, 12)


def make_user(email, **extra):
    return User.objects.create_user(
        email=email,
        password="StrongPass123",
        first_name="Pay",
        last_name="Out",
        phone_number=extra.pop("phone_number", "+22222770000"),
        phone_verified_at=timezone.now(),
        national_id_number=extra.pop("national_id_number", "5555555555"),
        **extra,
    )


class RewardPayoutSandboxTests(TestCase):
    def setUp(self):
        self.driver = make_user("payout-driver@example.com", user_type="driver")
        self.staff = make_user(
            "payout-admin@example.com",
            phone_number="+22222770001",
            national_id_number="6666666666",
            is_staff=True,
        )
        # Second, independent officer for the two-person payment control.
        self.officer2 = make_user(
            "payout-officer2@example.com",
            phone_number="+22222770002",
            national_id_number="7777777777",
            is_staff=True,
        )
        self.program = MonthlyDriverRewardProgram.objects.get(
            code=MonthlyDriverRewardProgram.DEFAULT_CODE
        )
        start, _ = month_bounds(*PERIOD)
        for _ in range(75):
            ride = Ride.objects.create(
                rider=self.driver,
                driver=self.driver,
                pickup="A",
                destination="B",
                ride_type="Regular",
                status="completed",
                distance_km=Decimal("10.00"),
                fare=Decimal("200.00"),
                app_fee=Decimal("60.00"),
                driver_earning=Decimal("140.00"),
                completed_at=start + timedelta(days=3),
            )
            Payment.objects.create(
                rider=self.driver,
                ride_id=ride.id,
                amount=Decimal("200.00"),
                status="paid",
                method="cash",
            )
        self.record, _ = refresh_monthly_reward(self.driver, *PERIOD)

    def _enable_payouts(self):
        self.program.payouts_enabled = True
        self.program.save(update_fields=["payouts_enabled"])
        self.record.refresh_from_db()

    def test_qualified_reward_cannot_be_approved_while_payouts_are_disabled(self):
        with self.assertRaises(RewardPayoutError) as ctx:
            approve_reward(self.record, self.staff)
        self.assertEqual(ctx.exception.code, "payouts_disabled")
        # Stage 2 is equally blocked while the program is disabled.
        with self.assertRaises(RewardPayoutError) as auth_ctx:
            authorize_reward_payment(self.record, self.officer2)
        self.assertEqual(auth_ctx.exception.code, "payouts_disabled")

    def test_approval_requires_an_explicit_actor(self):
        self._enable_payouts()
        with self.assertRaises(RewardPayoutError) as ctx:
            approve_reward(self.record, None)
        self.assertEqual(ctx.exception.code, "missing_approver")

    def test_approval_is_auditable_and_idempotent(self):
        self._enable_payouts()
        approved, outcome = approve_reward(self.record, self.staff, note="reviewed")
        self.assertEqual(approved.approved_by, self.staff)
        authorize_reward_payment(approved, self.officer2, note="payment ok")
        self.assertEqual(outcome, "approved")
        self.assertEqual(approved.status, "approved")
        self.assertEqual(approved.approved_by, self.staff)
        self.assertIsNotNone(approved.approved_at)
        self.assertEqual(approved.approval_note, "reviewed")

        _again, outcome_again = approve_reward(approved, self.staff)
        self.assertEqual(outcome_again, "already_approved")

    def test_unapproved_reward_cannot_be_credited(self):
        self._enable_payouts()
        with self.assertRaises(RewardPayoutError) as ctx:
            credit_reward(self.record)
        self.assertEqual(ctx.exception.code, "not_approved")

    def test_credit_puts_exactly_2000_mru_in_the_wallet_once(self):
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        paid, transaction_row, outcome = credit_reward(self.record, actor=self.staff)

        self.assertEqual(outcome, "paid")
        self.assertEqual(paid.status, "paid")
        self.assertIsNotNone(paid.paid_at)
        self.assertEqual(Decimal(transaction_row.amount), Decimal("2000.00"))
        self.assertTrue(transaction_row.is_credit)
        self.assertEqual(transaction_row.transaction_type, "promotion")
        self.assertEqual(transaction_row.reference, reward_reference(paid))
        self.assertEqual(
            WalletAccount.objects.get(owner=self.driver).balance, Decimal("2000.00")
        )
        self.assertEqual(
            WalletTransaction.objects.filter(wallet__owner=self.driver).count(), 1
        )

    def test_credit_twice_never_duplicates_the_wallet_movement(self):
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        credit_reward(self.record, actor=self.staff)

        _again, _tx, outcome = credit_reward(self.record, actor=self.staff)

        self.assertEqual(outcome, "already_paid")
        self.assertEqual(
            WalletTransaction.objects.filter(wallet__owner=self.driver).count(), 1
        )
        self.assertEqual(
            WalletAccount.objects.get(owner=self.driver).balance, Decimal("2000.00")
        )

    def test_crash_after_ledger_write_is_recovered_without_second_credit(self):
        """Simulate a crash: the wallet row exists, the reward was not updated."""
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        wallet = WalletAccount.objects.create(owner=self.driver)
        WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type="promotion",
            status="completed",
            amount=Decimal("2000.00"),
            is_credit=True,
            balance_after=Decimal("2000.00"),
            reference=reward_reference(self.record),
        )

        paid, _transaction_row, outcome = credit_reward(self.record, actor=self.staff)

        self.assertEqual(outcome, "recovered")
        self.assertEqual(paid.status, "paid")
        self.assertEqual(
            WalletTransaction.objects.filter(wallet__owner=self.driver).count(), 1
        )

    def test_wallet_movement_of_the_wrong_amount_is_rejected(self):
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        wallet = WalletAccount.objects.create(owner=self.driver)
        WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type="promotion",
            status="completed",
            amount=Decimal("500.00"),
            is_credit=True,
            balance_after=Decimal("500.00"),
            reference=reward_reference(self.record),
        )
        with self.assertRaises(RewardPayoutError) as ctx:
            credit_reward(self.record, actor=self.staff)
        self.assertEqual(ctx.exception.code, "wrong_amount")


    def test_one_wallet_movement_cannot_settle_two_rewards(self):
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        paid, transaction_row, _outcome = credit_reward(self.record, actor=self.staff)

        other = DriverMonthlyReward.objects.get(pk=paid.pk)
        other.pk = None  # a different month sharing the same movement
        other.period_month = 11
        other.idempotency_key = f"monthly-reward:{self.driver.pk}:2026-11"
        other.status = "approved"
        other.wallet_transaction = transaction_row
        other.save()

        with self.assertRaises(RewardPayoutError) as ctx:
            validate_wallet_transaction(paid, transaction_row)
        self.assertEqual(ctx.exception.code, "transaction_already_used")

    def test_rejected_reward_cannot_be_paid(self):
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        reject_reward(self.record, rejected_by=self.staff, reason="fraud review")
        with self.assertRaises(RewardPayoutError) as ctx:
            credit_reward(self.record, actor=self.staff)
        self.assertEqual(ctx.exception.code, "rejected")
        self.assertEqual(
            WalletTransaction.objects.filter(wallet__owner=self.driver).count(), 0
        )

    def test_period_reconciliation_reports_counts_and_amounts(self):
        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        credit_reward(self.record, actor=self.staff)

        summary = reconcile_period(*PERIOD)

        self.assertEqual(summary["total_drivers"], 1)
        self.assertEqual(summary["paid"], 1)
        self.assertEqual(summary["paid_amount"], Decimal("2000.00"))
        self.assertEqual(summary["approved_amount"], Decimal("2000.00"))
        self.assertEqual(summary["mismatches"], [])

    def test_driver_payload_reports_paid_only_after_a_real_credit(self):
        from .services.monthly_reward import build_reward_payload

        before = build_reward_payload(self.driver, *PERIOD)
        self.assertEqual(before["status"], "qualified")
        self.assertEqual(before["payment_status"], "pending")

        self._enable_payouts()
        approve_reward(self.record, self.staff)
        authorize_reward_payment(self.record, self.officer2)
        after_approval = build_reward_payload(self.driver, *PERIOD)
        self.assertEqual(after_approval["status"], "approved")
        self.assertEqual(after_approval["payment_status"], "pending")

        credit_reward(self.record, actor=self.staff)
        after_payment = build_reward_payload(self.driver, *PERIOD)
        self.assertEqual(after_payment["status"], "paid")
        self.assertEqual(after_payment["payment_status"], "paid")
        self.assertEqual(after_payment["reward_amount"], "2000.00")



class TwoPersonPayoutControlTests(TestCase):
    """The two-person control must be *enforced in code*, not documented."""

    def setUp(self):
        self.driver = make_user("twoperson-driver@example.com", user_type="driver")
        self.officer1 = make_user(
            "twoperson-officer1@example.com",
            phone_number="+22222770101",
            national_id_number="8888888888",
            is_staff=True,
        )
        self.officer2 = make_user(
            "twoperson-officer2@example.com",
            phone_number="+22222770102",
            national_id_number="9999999999",
            is_staff=True,
        )
        self.non_staff = make_user(
            "twoperson-nonstaff@example.com",
            phone_number="+22222770103",
            national_id_number="1231231231",
        )
        self.program = MonthlyDriverRewardProgram.objects.get(
            code=MonthlyDriverRewardProgram.DEFAULT_CODE
        )
        self.program.payouts_enabled = True
        self.program.save(update_fields=["payouts_enabled"])

        start, _ = month_bounds(*PERIOD)
        for _ in range(75):
            ride = Ride.objects.create(
                rider=self.driver,
                driver=self.driver,
                pickup="A",
                destination="B",
                ride_type="Regular",
                status="completed",
                distance_km=Decimal("10.00"),
                fare=Decimal("200.00"),
                completed_at=start + timedelta(days=4),
            )
            Payment.objects.create(
                rider=self.driver,
                ride_id=ride.id,
                amount=Decimal("200.00"),
                status="paid",
                method="cash",
            )
        self.record, _ = refresh_monthly_reward(self.driver, *PERIOD)

    def test_non_staff_can_never_approve_authorise_or_credit(self):
        with self.assertRaises(RewardPayoutError) as approve_ctx:
            approve_reward(self.record, self.non_staff)
        self.assertEqual(approve_ctx.exception.code, "unauthorized")

        approve_reward(self.record, self.officer1)
        with self.assertRaises(RewardPayoutError) as auth_ctx:
            authorize_reward_payment(self.record, self.non_staff)
        self.assertEqual(auth_ctx.exception.code, "unauthorized")

        with self.assertRaises(RewardPayoutError) as credit_ctx:
            credit_reward(self.record, actor=self.non_staff)
        self.assertEqual(credit_ctx.exception.code, "unauthorized")
        self.assertEqual(WalletTransaction.objects.count(), 0)

    def test_the_same_officer_cannot_authorise_their_own_approval(self):
        approve_reward(self.record, self.officer1)
        with self.assertRaises(RewardPayoutError) as ctx:
            authorize_reward_payment(self.record, self.officer1)
        self.assertEqual(ctx.exception.code, "same_officer")
        self.assertEqual(WalletTransaction.objects.count(), 0)

    def test_credit_is_refused_until_the_second_officer_authorises(self):
        approve_reward(self.record, self.officer1)
        with self.assertRaises(RewardPayoutError) as ctx:
            credit_reward(self.record, actor=self.officer2)
        self.assertEqual(ctx.exception.code, "not_authorized")
        self.assertEqual(WalletTransaction.objects.count(), 0)


    def test_two_distinct_officers_complete_the_control_and_both_are_audited(self):
        approve_reward(self.record, self.officer1, note="month closed, 75 trips")
        authorized, outcome = authorize_reward_payment(
            self.record, self.officer2, note="payment authorised"
        )
        self.assertEqual(outcome, "authorized")

        paid, transaction_row, credit_outcome = credit_reward(
            self.record, actor=self.officer2
        )

        self.assertEqual(credit_outcome, "paid")
        self.assertEqual(paid.status, "paid")
        # Audit trail: both officers recorded, with timestamps and notes.
        self.assertEqual(paid.approved_by, self.officer1)
        self.assertIsNotNone(paid.approved_at)
        self.assertEqual(paid.approval_note, "month closed, 75 trips")
        self.assertEqual(paid.payment_authorized_by, self.officer2)
        self.assertIsNotNone(paid.payment_authorized_at)
        self.assertEqual(paid.payment_authorization_note, "payment authorised")
        self.assertEqual(Decimal(transaction_row.amount), Decimal("2000.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(wallet__owner=self.driver).count(), 1
        )

    def test_a_second_officer_cannot_override_an_existing_authorisation(self):
        third = make_user(
            "twoperson-officer3@example.com",
            phone_number="+22222770104",
            national_id_number="3213213213",
            is_staff=True,
        )
        approve_reward(self.record, self.officer1)
        authorize_reward_payment(self.record, self.officer2)

        with self.assertRaises(RewardPayoutError) as ctx:
            authorize_reward_payment(self.record, third)
        self.assertEqual(ctx.exception.code, "already_authorized_by_another")

    def test_duplicate_credit_after_the_control_never_double_pays(self):
        approve_reward(self.record, self.officer1)
        authorize_reward_payment(self.record, self.officer2)
        credit_reward(self.record, actor=self.officer2)

        _again, _tx, outcome = credit_reward(self.record, actor=self.officer2)

        self.assertEqual(outcome, "already_paid")
        self.assertEqual(
            WalletTransaction.objects.filter(wallet__owner=self.driver).count(), 1
        )
        self.assertEqual(
            WalletAccount.objects.get(owner=self.driver).balance, Decimal("2000.00")
        )

