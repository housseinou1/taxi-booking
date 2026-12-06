"""Sandbox reward payout: qualification -> approval -> wallet credit -> reconciliation.

Rules (CEO directive §5):

* the full 2 000 MRU is credited **exactly once** per driver per month;
* every movement goes through the existing atomic wallet ledger
  (``payments.wallet_ledger.apply_wallet_transaction``, which uses
  ``select_for_update`` and writes one ledger row per movement);
* a wallet transaction may settle **one** reward only, and must match the driver,
  amount, currency, purpose and period reference;
* approval is a separate auditable step (who / when / note); nothing is credited
  before approval;
* ``program.payouts_enabled`` gates the entire flow, so production stays off until
  the CEO activates it.

Every function is retry-safe: the reward row is locked, the status machine only
moves forward, and a repeat call returns the same outcome instead of creating a
second movement.
"""

from __future__ import annotations

import logging
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from payments.models import WalletTransaction
from payments.wallet_ledger import apply_wallet_transaction, get_or_create_wallet

from ..models import DriverMonthlyReward

logger = logging.getLogger(__name__)

# Wallet ledger type for promotional rewards (kept apart from trip earnings).
REWARD_TRANSACTION_TYPE = "promotion"

APPROVABLE_STATUSES = {"qualified"}
PAYABLE_STATUSES = {"approved", "pending_payout"}


class RewardPayoutError(Exception):
    """Raised when a payout step is not allowed. ``code`` is stable for the API."""

    def __init__(self, code, message=""):
        self.code = code
        super().__init__(message or code)


def reward_reference(record: DriverMonthlyReward) -> str:
    """Stable ledger reference: one per driver per month."""
    return record.idempotency_key


def _lock(record_id):
    return (
        DriverMonthlyReward.objects.select_for_update()
        .select_related("program", "driver")
        .get(pk=record_id)
    )


def validate_wallet_transaction(record, wallet_transaction):
    """An audited wallet row must match this reward exactly."""
    if wallet_transaction is None:
        raise RewardPayoutError("missing_wallet_transaction")
    if wallet_transaction.wallet.owner_id != record.driver_id:
        raise RewardPayoutError("wrong_driver")
    if Decimal(wallet_transaction.amount) != Decimal(record.reward_amount):
        raise RewardPayoutError("wrong_amount")
    if (wallet_transaction.transaction_type or "") != REWARD_TRANSACTION_TYPE:
        raise RewardPayoutError("wrong_purpose")
    if (wallet_transaction.reference or "") != reward_reference(record):
        raise RewardPayoutError("wrong_reference")
    if not wallet_transaction.is_credit:
        raise RewardPayoutError("not_a_credit")
    # One wallet movement can never settle two rewards.
    others = DriverMonthlyReward.objects.filter(
        wallet_transaction=wallet_transaction
    ).exclude(pk=record.pk)
    if others.exists():
        raise RewardPayoutError("transaction_already_used")
    return True


def _require_staff(user, code="unauthorized"):
    """Only designated staff may move money. Enforced here, not only in the UI."""
    if user is None or not getattr(user, "is_staff", False) or not user.is_active:
        raise RewardPayoutError(code, "A staff officer is required.")


def approve_reward(record, approved_by, note=""):
    """Stage 1 of the two-person control: qualified -> approved (no money moves)."""
    if record is None:
        raise RewardPayoutError("missing_record")
    if approved_by is None:
        raise RewardPayoutError("missing_approver", "An explicit approver is required.")
    _require_staff(approved_by)
    if not record.program.payouts_enabled:
        raise RewardPayoutError("payouts_disabled")
    if record.status == "paid":
        raise RewardPayoutError("already_paid")
    if record.status == "approved":
        return record, "already_approved"

    with transaction.atomic():
        locked = _lock(record.pk)
        if locked.status == "approved":
            return locked, "already_approved"
        if locked.status not in APPROVABLE_STATUSES:
            raise RewardPayoutError("not_qualified", f"status={locked.status}")
        locked.status = "approved"
        locked.approved_by = approved_by
        locked.approved_at = timezone.now()
        locked.approval_note = (note or "")[:300]
        locked.save(
            update_fields=[
                "status",
                "approved_by",
                "approved_at",
                "approval_note",
                "updated_at",
            ]
        )
    return locked, "approved"


def authorize_reward_payment(record, authorized_by, note=""):
    """Stage 2 of the two-person control: an INDEPENDENT officer authorises payment.

    Refuses when the same user performed stage 1 — the two-person rule is enforced
    in code, not by convention.
    """
    if record is None:
        raise RewardPayoutError("missing_record")
    if authorized_by is None:
        raise RewardPayoutError("missing_authorizer")
    _require_staff(authorized_by)
    if not record.program.payouts_enabled:
        raise RewardPayoutError("payouts_disabled")

    with transaction.atomic():
        locked = _lock(record.pk)

        if locked.status == "paid":
            raise RewardPayoutError("already_paid")
        if locked.status != "approved":
            raise RewardPayoutError("not_approved", f"status={locked.status}")
        if locked.approved_by_id and locked.approved_by_id == authorized_by.pk:
            # Same individual cannot authorise their own approval.
            raise RewardPayoutError("same_officer")
        if locked.payment_authorized_by_id is not None:
            if locked.payment_authorized_by_id == authorized_by.pk:
                return locked, "already_authorized"
            raise RewardPayoutError("already_authorized_by_another")

        locked.payment_authorized_by = authorized_by
        locked.payment_authorized_at = timezone.now()
        locked.payment_authorization_note = (note or "")[:300]
        locked.save(
            update_fields=[
                "payment_authorized_by",
                "payment_authorized_at",
                "payment_authorization_note",
                "updated_at",
            ]
        )
    return locked, "authorized"


def reject_reward(record, rejected_by=None, reason=""):
    """Qualified/approved -> rejected. No money moves."""
    if record is None:
        raise RewardPayoutError("missing_record")
    with transaction.atomic():
        locked = _lock(record.pk)
        if locked.status == "paid":
            raise RewardPayoutError("already_paid")
        locked.status = "rejected"
        locked.rejected_reason = (reason or "")[:300]
        if rejected_by is not None:
            locked.approved_by = rejected_by
            locked.approved_at = timezone.now()
        locked.save(
            update_fields=[
                "status",
                "rejected_reason",
                "approved_by",
                "approved_at",
                "updated_at",
            ]
        )
    return locked, "rejected"



def credit_reward(record, actor=None):
    """Approved + payment-authorised -> paid: credit the wallet exactly once.

    Requires the two-person control to be satisfied: a different officer must have
    authorised the payment, and the actor performing the credit must be staff.
    """
    if record is None:
        raise RewardPayoutError("missing_record")
    if actor is not None:
        _require_staff(actor)
    if not record.program.payouts_enabled:
        raise RewardPayoutError("payouts_disabled")
    if record.reward_amount is None or Decimal(record.reward_amount) <= 0:
        raise RewardPayoutError("invalid_amount")

    with transaction.atomic():
        locked = _lock(record.pk)

        # Already paid: return the original movement (retry-safe, never twice).
        if locked.status == "paid":
            return locked, locked.wallet_transaction, "already_paid"
        if locked.status == "rejected":
            raise RewardPayoutError("rejected")
        if locked.status not in PAYABLE_STATUSES:
            raise RewardPayoutError("not_approved", f"status={locked.status}")
        # Two-person control: stage 2 must exist and differ from stage 1.
        if locked.payment_authorized_by_id is None:
            raise RewardPayoutError("not_authorized", "Second-officer authorisation missing.")
        if locked.approved_by_id and locked.approved_by_id == locked.payment_authorized_by_id:
            raise RewardPayoutError("same_officer")

        existing = (
            WalletTransaction.objects.filter(
                reference=reward_reference(locked),
                transaction_type=REWARD_TRANSACTION_TYPE,
            )
            .select_related("wallet")
            .first()
        )
        if existing is not None:
            # Crash between the ledger write and the reward update: adopt the row
            # instead of crediting a second time.
            validate_wallet_transaction(locked, existing)
            locked.wallet_transaction = existing
            locked.status = "paid"
            locked.paid_at = locked.paid_at or timezone.now()
            locked.save(
                update_fields=["wallet_transaction", "status", "paid_at", "updated_at"]
            )
            return locked, existing, "recovered"

        wallet = get_or_create_wallet(locked.driver)
        wallet_transaction = apply_wallet_transaction(
            wallet,
            locked.reward_amount,
            is_credit=True,
            transaction_type=REWARD_TRANSACTION_TYPE,
            reference=reward_reference(locked),
            note=(
                f"YALA Monthly Driver Reward {locked.period_label} "
                f"({locked.qualifying_trips}/{locked.target_trips} trips)"
            ),
        )
        validate_wallet_transaction(locked, wallet_transaction)

        locked.wallet_transaction = wallet_transaction
        locked.status = "paid"
        locked.paid_at = timezone.now()
        locked.save(
            update_fields=["wallet_transaction", "status", "paid_at", "updated_at"]
        )

    logger.info(
        "monthly reward credited: driver=%s period=%s amount=%s tx=%s actor=%s",
        locked.driver_id,
        locked.period_label,
        locked.reward_amount,
        locked.wallet_transaction_id,
        getattr(actor, "pk", None),
    )
    return locked, locked.wallet_transaction, "paid"



def reconcile_period(year: int, month: int):
    """Financial reconciliation for one period: counts, amounts and mismatches."""
    rows = DriverMonthlyReward.objects.filter(
        period_year=year, period_month=month
    ).select_related("program", "wallet_transaction")

    summary = {
        "period": f"{year}-{month:02d}",
        "total_drivers": 0,
        "in_progress": 0,
        "qualified": 0,
        "approved": 0,
        "paid": 0,
        "rejected": 0,
        "void": 0,
        "qualifying_sum": 0,
        "approved_amount": Decimal("0.00"),
        "paid_amount": Decimal("0.00"),
        "mismatches": [],
    }

    for record in rows:
        summary["total_drivers"] += 1
        summary["qualifying_sum"] += record.qualifying_trips
        status_key = "approved" if record.status == "pending_payout" else record.status
        if status_key in summary:
            summary[status_key] += 1

        if status_key in ("approved", "paid"):
            summary["approved_amount"] += Decimal(record.reward_amount or 0)
        if status_key == "paid":
            summary["paid_amount"] += Decimal(record.reward_amount or 0)

            tx = record.wallet_transaction
            if tx is None:
                summary["mismatches"].append(
                    {
                        "driver_id": record.driver_id,
                        "period": record.period_label,
                        "issue": "paid_without_transaction",
                    }
                )
            elif Decimal(tx.amount) != Decimal(record.reward_amount):
                summary["mismatches"].append(
                    {
                        "driver_id": record.driver_id,
                        "period": record.period_label,
                        "issue": "amount_mismatch",
                    }
                )

    return summary

