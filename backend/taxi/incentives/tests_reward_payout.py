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

    def test_approval_requires_an_explicit_actor(self):
        self._enable_payouts()
        with self.assertRaises(RewardPayoutError) as ctx:
            approve_reward(self.record, None)
        self.assertEqual(ctx.exception.code, "missing_approver")

    def test_approval_is_auditable_and_idempotent(self):
        self._enable_payouts()
        approved, outcome = approve_reward(self.record, self.staff, note="reviewed")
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
        after_approval = build_reward_payload(self.driver, *PERIOD)
        self.assertEqual(after_approval["status"], "approved")
        self.assertEqual(after_approval["payment_status"], "pending")

        credit_reward(self.record, actor=self.staff)
        after_payment = build_reward_payload(self.driver, *PERIOD)
        self.assertEqual(after_payment["status"], "paid")
        self.assertEqual(after_payment["payment_status"], "paid")
        self.assertEqual(after_payment["reward_amount"], "2000.00")

