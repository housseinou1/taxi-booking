"""Automatic refunds for prepaid deliveries cancelled before pickup.

CEO policy (approved): every prepaid delivery cancelled before pickup —
regardless of service category — is refunded automatically at 100% of the
verified payment through the approved wallet mechanism. Manual refunds and
disputes still follow the administrative approval flow.
"""

import logging
from decimal import Decimal

logger = logging.getLogger(__name__)

# Statuses in which a delivery has not been picked up yet. Cancellation in any
# of these is eligible for the automatic refund.
PRE_PICKUP_STATUSES = ("requested", "accepted", "courier_arriving")


def refund_prepaid_cancellation(delivery, cancelled_by, previous_status):
    """Auto-refund prepaid records for a delivery cancelled before pickup.

    Must be called while the caller's transaction still holds the delivery
    state — the caller flips ``delivery.status`` to ``cancelled`` inside the
    same atomic block so a refund failure rolls the cancellation back too
    (no cancelled-but-unpaid deliveries).

    ``previous_status`` is the delivery status BEFORE the caller flipped it to
    ``cancelled``: only pre-pickup cancellations are auto-refund eligible.
    Admin dispute resolutions on in-flight deliveries keep the manual refund
    path untouched.
    """
    if previous_status not in PRE_PICKUP_STATUSES:
        return []

    from payments.settlement_service import auto_refund_delivery_prepayments

    refunds = auto_refund_delivery_prepayments(delivery, cancelled_by=cancelled_by)
    if not refunds:
        return []

    # Reverse the courier earning and YALA commission recorded on the delivery
    # row — the PaymentRecord flip already removes them from every ledger, this
    # keeps the delivery's own denormalized fields consistent.
    total = sum(refund.amount for refund in refunds)
    delivery.payment_status = "refunded"
    delivery.driver_earning = Decimal("0")
    delivery.platform_commission = Decimal("0")
    delivery.save(
        update_fields=["payment_status", "driver_earning", "platform_commission"]
    )

    try:
        from .notifications import notify_delivery_refund_event

        notify_delivery_refund_event(delivery, total)
    except Exception:
        logger.exception(
            "Refund notification failed for delivery %s", delivery.id
        )

    return refunds
