"""Payment settlement, commission splits, wallet movements, and refunds."""

import logging
import uuid
from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from .models import (
    CommissionConfig,
    MerchantWithdrawalRequest,
    PaymentRecord,
    RefundRequest,
    WalletTransaction,
    WithdrawalRequest,
)
from .wallet_ledger import apply_wallet_transaction, get_or_create_wallet

logger = logging.getLogger(__name__)
TWO = Decimal("0.01")
MOBILE_METHODS = {
    "bankily",
    "masrvi",
    "seddad",
    "sedad",
    "masravi",
    "bim_bank",
    "bci_pay",
    "amanty",
}
DELIVERY_PREPAY_METHODS = {
    "card",
    "bankily",
    "sedad",
    "masravi",
    "masrvi",
    "seddad",
    "bim_bank",
    "bci_pay",
    "amanty",
}


class SettlementError(Exception):
    def __init__(self, message, code="settlement_error"):
        self.message = message
        self.code = code
        super().__init__(message)


def _quantize(value):
    return Decimal(str(value or 0)).quantize(TWO, ROUND_HALF_UP)


def get_commission_config(vertical: str) -> CommissionConfig:
    defaults = {
        "delivery": {"courier_rate": Decimal("0.80"), "platform_rate": Decimal("0.20"), "merchant_rate": Decimal("0.90")},
        "merchant": {"courier_rate": Decimal("0.80"), "platform_rate": Decimal("0.10"), "merchant_rate": Decimal("0.90")},
    }
    cfg, _ = CommissionConfig.objects.get_or_create(
        vertical=vertical,
        defaults=defaults.get(vertical, defaults["delivery"]),
    )
    return cfg


def split_delivery_amount(total, tip=Decimal("0")):
    cfg = get_commission_config("delivery")
    base = _quantize(total)
    tip = _quantize(tip)
    combined = base + tip
    courier = _quantize(combined * cfg.courier_rate)
    platform = _quantize(combined * cfg.platform_rate)
    return {
        "total": combined,
        "courier_earning": courier,
        "app_fee": platform,
        "merchant_earning": Decimal("0"),
    }


def split_merchant_order(subtotal, delivery_fee=Decimal("0"), promo_discount=Decimal("0")):
    cfg = get_commission_config("merchant")
    goods = max(_quantize(subtotal) - _quantize(promo_discount), Decimal("0"))
    merchant_goods = _quantize(goods * cfg.merchant_rate)
    platform_goods = _quantize(goods - merchant_goods)
    delivery_split = split_delivery_amount(delivery_fee)
    return {
        "total": _quantize(goods + _quantize(delivery_fee)),
        "merchant_earning": merchant_goods,
        "app_fee": platform_goods + delivery_split["app_fee"],
        "courier_earning": delivery_split["courier_earning"],
    }


def _normalize_method(method: str) -> str:
    method = (method or "card").lower()
    aliases = {
        "masrvi": "masravi",
        "seddad": "sedad",
        "masrivi": "masravi",
        "bimbank": "bim_bank",
        "bcipay": "bci_pay",
        "bci": "bci_pay",
    }
    method = aliases.get(method, method)
    if method in MOBILE_METHODS or method == "card":
        return method
    if method in {"cash", "wallet", "promo_credit"}:
        raise SettlementError("Cash payments are not supported for delivery.", code="invalid_method")
    raise SettlementError("Invalid payment method.", code="invalid_method")


def normalize_delivery_payment_method(method: str) -> str:
    """Normalize customer-facing delivery payment providers."""
    return _normalize_method(method)


def _generate_transaction_id(prefix="YL"):
    return f"{prefix}-{uuid.uuid4().hex[:16].upper()}"


def _payment_timing(method: str, timing: str = "") -> str:
    if timing in {"before_delivery", "after_delivery", "cash_on_delivery"}:
        return timing
    return "before_delivery"


@transaction.atomic
def prepay_delivery_request(
    customer,
    amount,
    payment_method: str,
    provider_token: str = "",
) -> PaymentRecord:
    """Charge the customer before a delivery request is created."""
    method = normalize_delivery_payment_method(payment_method)
    total = _quantize(amount)
    if total <= 0:
        raise SettlementError("Invalid payment amount.", code="invalid_amount")

    split = split_delivery_amount(total)
    ledger_method = "masrvi" if method == "masravi" else ("seddad" if method == "sedad" else method)

    record = PaymentRecord.objects.create(
        source="delivery",
        customer=customer,
        amount=split["total"],
        method=ledger_method,
        status="paid",
        payment_timing="before_delivery",
        transaction_id=_generate_transaction_id("DLV"),
        provider_token=(provider_token or "")[:255],
        app_fee=split["app_fee"],
        courier_earning=split["courier_earning"],
        merchant_earning=Decimal("0"),
    )
    return record


@transaction.atomic
def settle_delivery_payment(
    delivery,
    customer,
    payment_method: str,
    tip_amount=0,
    payment_timing: str = "",
    provider_token: str = "",
) -> PaymentRecord:
    if delivery.customer_id != customer.id:
        raise SettlementError("You cannot pay for this delivery.", code="forbidden")
    if delivery.status != "delivered":
        raise SettlementError("Delivery must be completed before payment.", code="not_delivered")

    method = _normalize_method(payment_method)
    tip = _quantize(tip_amount)
    split = split_delivery_amount(delivery.fare, tip)

    existing = PaymentRecord.objects.filter(delivery=delivery, status="paid").first()
    if existing:
        return existing

    timing = _payment_timing(method, payment_timing)
    status = "pending" if method in {"card", *MOBILE_METHODS} else "paid"
    wallet_tx = None

    if method == "wallet":
        wallet = get_or_create_wallet(customer)
        wallet_tx = apply_wallet_transaction(
            wallet,
            split["total"],
            False,
            "delivery_payment",
            reference=f"delivery:{delivery.id}",
            note=f"Delivery #{delivery.id}",
        )
        status = "paid"

    record = PaymentRecord.objects.create(
        source="delivery",
        customer=customer,
        courier=delivery.driver,
        delivery=delivery,
        amount=split["total"],
        method=method,
        status=status,
        payment_timing=timing,
        transaction_id=_generate_transaction_id("DLV"),
        provider_token=(provider_token or "")[:255],
        app_fee=split["app_fee"],
        courier_earning=split["courier_earning"],
        merchant_earning=Decimal("0"),
        wallet_transaction=wallet_tx,
    )

    delivery.payment_method = method
    delivery.tip_amount = tip
    delivery.payment_status = "paid" if status == "paid" else "pending"
    delivery.fare = split["total"]
    delivery.driver_earning = split["courier_earning"]
    delivery.platform_commission = split["app_fee"]
    delivery.save(
        update_fields=[
            "payment_method",
            "tip_amount",
            "payment_status",
            "fare",
            "driver_earning",
            "platform_commission",
        ]
    )

    if status == "paid" and delivery.driver:
        _credit_courier_wallet(delivery.driver, split["courier_earning"], delivery.id)

    return record


@transaction.atomic
def settle_merchant_order_payment(
    order,
    payment_method: str,
    payment_timing: str = "before_delivery",
    provider_token: str = "",
) -> PaymentRecord:
    method = _normalize_method(payment_method)
    split = split_merchant_order(order.subtotal, order.delivery_fee, order.discount_amount)

    existing = PaymentRecord.objects.filter(merchant_order=order, status="paid").first()
    if existing:
        return existing

    status = "paid" if payment_timing == "before_delivery" else "pending"
    ledger_method = "masrvi" if method == "masravi" else ("seddad" if method == "sedad" else method)
    if method == "wallet":
        wallet = get_or_create_wallet(order.customer)
        wallet_tx = apply_wallet_transaction(
            wallet,
            order.total,
            False,
            "merchant_payment",
            reference=f"merchant_order:{order.id}",
            note=f"Order #{order.id}",
        )
        status = "paid"
    else:
        wallet_tx = None

    record = PaymentRecord.objects.create(
        source="merchant_order",
        customer=order.customer,
        merchant=order.merchant,
        merchant_order=order,
        amount=order.total,
        promo_discount=order.discount_amount,
        method=ledger_method,
        status=status,
        payment_timing=payment_timing or "before_delivery",
        transaction_id=_generate_transaction_id("ORD"),
        provider_token=(provider_token or "")[:255],
        app_fee=split["app_fee"],
        courier_earning=split["courier_earning"],
        merchant_earning=split["merchant_earning"],
        wallet_transaction=wallet_tx,
    )

    order.payment_method = method
    order.payment_status = "paid" if status == "paid" else "pending"
    order.save(update_fields=["payment_method", "payment_status"])

    if status == "paid":
        _credit_merchant_wallet(order.merchant.owner, split["merchant_earning"], order.id)
        try:
            from merchants.services.notifications import notify_merchant_order_update

            notify_merchant_order_update(order, "payment_received")
        except Exception:
            pass

    return record


def _credit_courier_wallet(courier, amount, delivery_id):
    amount = _quantize(amount)
    if amount <= 0:
        return
    wallet = get_or_create_wallet(courier)
    apply_wallet_transaction(
        wallet,
        amount,
        True,
        "courier_earning",
        reference=f"delivery:{delivery_id}",
        note="Delivery earning",
    )


def _credit_merchant_wallet(merchant_user, amount, order_id):
    amount = _quantize(amount)
    if amount <= 0:
        return
    wallet = get_or_create_wallet(merchant_user)
    apply_wallet_transaction(
        wallet,
        amount,
        True,
        "merchant_earning",
        reference=f"merchant_order:{order_id}",
        note="Merchant order earning",
    )


@transaction.atomic
def wallet_top_up(user, amount, method="bankily", provider_token="", idempotency_key=""):
    """Record a top-up request. A customer token is not payment confirmation.

    The available balance changes only after an independently verified provider
    callback. The token argument is accepted so older clients do not error, and
    it is never stored or returned.
    """
    del provider_token
    amount = _quantize(amount)
    if amount <= 0:
        raise SettlementError("Amount must be positive.", code="invalid_amount")
    method = _normalize_method(method)
    wallet = get_or_create_wallet(user)
    reference = str(idempotency_key or "").strip()[:120]
    if reference:
        existing = WalletTransaction.objects.filter(wallet=wallet, reference=reference).first()
        if existing:
            return {
                "status": existing.status,
                "amount": str(existing.amount),
                "wallet_balance": str(wallet.balance),
                "transaction": existing,
                "credited": False,
            }
    else:
        reference = _generate_transaction_id("TOP")
    wallet_tx = WalletTransaction.objects.create(
        wallet=wallet,
        transaction_type="top_up",
        status="pending",
        amount=amount,
        is_credit=True,
        balance_after=wallet.balance,
        reference=reference,
        note=f"Top up requested via {method}. Awaiting verified payment confirmation.",
    )
    return {
        "status": "pending",
        "amount": str(amount),
        "wallet_balance": str(wallet.balance),
        "transaction": wallet_tx,
        "credited": False,
    }


def courier_balance_summary(courier):
    paid_deliveries = PaymentRecord.objects.filter(
        courier=courier, source="delivery", status="paid"
    )
    total_earned = paid_deliveries.aggregate(total=Sum("courier_earning"))["total"] or Decimal("0")

    ride_earned = Decimal("0")
    try:
        from taxi.rides.models import Ride

        ride_earned = Ride.objects.filter(driver=courier, status="completed").aggregate(
            total=Sum("driver_earning")
        )["total"] or Decimal("0")
    except Exception:
        pass

    reserved = WithdrawalRequest.objects.filter(
        driver=courier, status__in=["pending", "approved", "paid"]
    ).aggregate(total=Sum("amount"))["total"] or Decimal("0")

    wallet = get_or_create_wallet(courier)
    pending = PaymentRecord.objects.filter(
        courier=courier, source="delivery", status="pending"
    ).aggregate(total=Sum("courier_earning"))["total"] or Decimal("0")

    available = max(total_earned + ride_earned - reserved, Decimal("0"))

    now = timezone.now()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today - timezone.timedelta(days=today.weekday())
    month_start = today.replace(day=1)

    def bucket(start):
        qs = paid_deliveries.filter(created_at__gte=start)
        return {
            "count": qs.count(),
            "earnings": str(qs.aggregate(total=Sum("courier_earning"))["total"] or Decimal("0")),
        }

    return {
        "wallet_balance": str(wallet.balance),
        "available_balance": str(available),
        "pending_balance": str(pending),
        "total_earned": str(total_earned + ride_earned),
        "daily": bucket(today),
        "weekly": bucket(week_start),
        "monthly": bucket(month_start),
        "completed_deliveries": paid_deliveries.count(),
    }


def merchant_payout_summary(merchant):
    paid = PaymentRecord.objects.filter(merchant=merchant, status="paid")
    total_sales = paid.aggregate(total=Sum("amount"))["total"] or Decimal("0")
    commission = paid.aggregate(total=Sum("app_fee"))["total"] or Decimal("0")
    net = paid.aggregate(total=Sum("merchant_earning"))["total"] or Decimal("0")

    pending_payout = MerchantWithdrawalRequest.objects.filter(
        merchant=merchant, status="pending"
    ).aggregate(total=Sum("amount"))["total"] or Decimal("0")

    paid_payout = MerchantWithdrawalRequest.objects.filter(
        merchant=merchant, status__in=["approved", "paid"]
    ).aggregate(total=Sum("amount"))["total"] or Decimal("0")

    wallet = get_or_create_wallet(merchant.owner)
    available = max(net - pending_payout - paid_payout, Decimal("0"))

    return {
        "total_sales": str(total_sales),
        "yala_commission": str(commission),
        "net_earnings": str(net),
        "wallet_balance": str(wallet.balance),
        "available_payout": str(available),
        "pending_payout": str(pending_payout),
        "paid_payout": str(paid_payout),
    }


def _fraud_check_refund(customer, amount) -> bool:
    recent = RefundRequest.objects.filter(
        customer=customer,
        created_at__gte=timezone.now() - timezone.timedelta(days=7),
    ).count()
    return recent >= 3 or _quantize(amount) > Decimal("50000")


@transaction.atomic
def request_refund(payment_record, customer, reason, note=""):
    if payment_record.customer_id != customer.id:
        raise SettlementError("Not your payment.", code="forbidden")
    if payment_record.status not in {"paid", "pending"}:
        raise SettlementError("Payment cannot be refunded.", code="invalid_status")

    fraud = _fraud_check_refund(customer, payment_record.amount)
    refund = RefundRequest.objects.create(
        payment_record=payment_record,
        customer=customer,
        amount=payment_record.amount,
        reason=reason,
        note=note,
        fraud_flag=fraud,
    )
    return refund


@transaction.atomic
def approve_refund(refund: RefundRequest, admin_note=""):
    # Atomic compare-and-set on the status guard.
    #
    # A plain `if refund.status != "requested"` is a read-then-write and does NOT
    # serialise concurrent approvals: every racing transaction reads "requested"
    # before any of them writes, so they all proceed and all credit the wallet.
    # Reproduced on PostgreSQL: 4 concurrent approvals returned 200 and credited
    # the customer 4x (wallet 200.00 instead of 50.00).
    #
    # A conditional UPDATE is evaluated under the row lock, so only ONE
    # transaction can move the refund out of "requested"; the losers match zero
    # rows and are rejected. This is what actually closes the race.
    claimed = RefundRequest.objects.filter(pk=refund.pk, status="requested").update(
        status="approved", admin_note=admin_note
    )
    if not claimed:
        raise SettlementError("Refund already processed.", code="invalid_status")

    # Re-read so the caller and the checks below see the committed state.
    refund.refresh_from_db(fields=["status", "admin_note"])

    if refund.fraud_flag:
        raise SettlementError("Flagged for fraud review.", code="fraud_flag")

    # Record-level guard: the compare-and-set above serializes approvals of the
    # SAME refund row, but two DIFFERENT RefundRequests on one PaymentRecord
    # would both pass it and double-credit the customer. Locking the record row
    # for the rest of the transaction makes "already refunded" impossible.
    record = PaymentRecord.objects.select_for_update().get(pk=refund.payment_record_id)
    if record.status == "refunded":
        raise SettlementError("Payment already refunded.", code="invalid_status")
    if refund.amount > record.amount:
        raise SettlementError("Refund exceeds original payment.", code="invalid_amount")

    wallet = get_or_create_wallet(refund.customer)
    wallet_tx = apply_wallet_transaction(
        wallet,
        refund.amount,
        True,
        "refund",
        reference=f"refund:{refund.id}",
        note=refund.get_reason_display(),
    )
    refund.payment_record.status = "refunded"
    refund.payment_record.save(update_fields=["status"])
    refund.status = "refunded"
    refund.wallet_refund_tx = wallet_tx
    refund.resolved_at = timezone.now()
    refund.save(update_fields=["status", "wallet_refund_tx", "resolved_at"])
    try:
        from ambassadors.services import reverse_source

        record = refund.payment_record
        if record.ride_id:
            reverse_source(f"ride:{record.ride_id}")
        if record.delivery_id:
            reverse_source(f"delivery:{record.delivery_id}")
    except Exception:
        import logging

        logging.getLogger(__name__).exception("Ambassador reversal failed refund=%s", refund.id)
    return refund


@transaction.atomic
def reject_refund(refund: RefundRequest, admin_note=""):
    # Guard against re-deciding a settled refund. Without this, an ALREADY
    # REFUNDED refund could be flipped to "rejected": the customer keeps the
    # wallet credit while the record claims the refund was refused, leaving the
    # ledger and the record permanently inconsistent.
    if refund.status != "requested":
        raise SettlementError("Refund already processed.", code="invalid_status")
    refund.status = "rejected"
    refund.admin_note = admin_note
    refund.resolved_at = timezone.now()
    refund.save(update_fields=["status", "admin_note", "resolved_at"])
    return refund


def admin_payment_dashboard():
    records = PaymentRecord.objects.all()
    refunds = RefundRequest.objects.all()
    withdrawals = WithdrawalRequest.objects.filter(status="pending")
    merchant_withdrawals = MerchantWithdrawalRequest.objects.filter(status="pending")

    return {
        "total_revenue": str(
            records.filter(status="paid").aggregate(total=Sum("app_fee"))["total"] or Decimal("0")
        ),
        "gross_volume": str(
            records.filter(status="paid").aggregate(total=Sum("amount"))["total"] or Decimal("0")
        ),
        "pending_payouts": withdrawals.count() + merchant_withdrawals.count(),
        "completed_payouts": WithdrawalRequest.objects.filter(status="approved").count()
        + MerchantWithdrawalRequest.objects.filter(status="paid").count(),
        "refund_requests": refunds.filter(status="requested").count(),
        "failed_payments": records.filter(status="failed").count(),
        "cash_orders": records.filter(method="cash", status="paid").count(),
        "wallet_transactions": records.filter(method="wallet").count(),
    }


@transaction.atomic
def auto_refund_delivery_prepayments(delivery, cancelled_by="customer"):
    """Refund every verified prepaid PaymentRecord on a cancelled delivery.

    CEO policy (approved): a prepaid delivery cancelled before pickup is
    refunded automatically — 100% of each verified payment, no monetary
    ceiling, no manual approval gate. Applies to every delivery category
    (package, food, documents, walking courier, ...).

    Safety properties:
      * ``select_for_update`` on the PaymentRecord serializes this call against
        any concurrent manual/auto refund — only the first can still see
        ``status="paid"``; the second is skipped below by ``approve_refund``.
      * Each RefundRequest carries the exact record amount, so a refund can
        never exceed the original payment.
      * Refunds credit the customer wallet — the single approved channel — so
        a provider chargeback can never double-credit the same payment.
      * Records flip to ``status="refunded"``, which removes their
        courier_earning/app_fee from every earnings and commission ledger
        (``courier_balance_summary``, ``admin_payment_dashboard``), so the
        courier cannot withdraw earnings for the cancelled delivery and the
        platform commission is reversed automatically.
      * RefundRequest + WalletTransaction rows are kept forever — the full
        audit trail survives.

    The fraud heuristic and dual-approval fields intentionally do NOT apply
    here: the system initiates these refunds, so flagging legitimate
    cancellations would only stall customer's money. Manual refunds and
    disputes still go through ``request_refund`` + admin approval unchanged.
    """
    refunds = []
    records = PaymentRecord.objects.select_for_update().filter(
        delivery=delivery, status="paid"
    )
    for record in records:
        refund = RefundRequest.objects.create(
            payment_record=record,
            customer=record.customer,
            amount=record.amount,
            reason="cancelled_order",
            note=(
                f"Automatic refund — delivery #{delivery.id} cancelled "
                f"before pickup by {cancelled_by}."
            ),
            fraud_flag=False,
        )
        refunds.append(
            approve_refund(refund, admin_note=f"auto:pre_pickup_cancel:{cancelled_by}")
        )
    return refunds
