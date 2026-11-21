"""CV Builder payment flow — mirrors the certificate-order guarantees.

One pending payment per CV at a time (row lock prevents duplicate charges),
a paid CV is never charged again, and `paid` is reachable ONLY through the
signature-verified provider webhook.
"""

from __future__ import annotations

from decimal import Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone

from academy.models import CVDocument, CVPayment

CV_PRICE_MRU = Decimal("150.00")


class CVPaymentError(ValueError):
    pass


def create_cv_payment(*, cv: CVDocument, ordered_by, provider: str) -> tuple[CVPayment, bool]:
    """Return (payment, created). Idempotent: an existing pending payment is
    re-used rather than charging twice; a paid CV raises."""
    with transaction.atomic():
        locked = CVDocument.objects.select_for_update().get(pk=cv.pk)
        if locked.status == "paid":
            raise CVPaymentError("CV already paid — download is free after payment.")
        pending = locked.payments.filter(status="pending_payment").first()
        if pending:
            # Switching Bankily / Masravi / Sedad reuses the same unpaid intent.
            if pending.provider != provider:
                pending.provider = provider
                pending.save(update_fields=["provider"])
            return pending, False
        try:
            with transaction.atomic():
                payment = CVPayment.objects.create(
                    cv=locked, ordered_by=ordered_by, provider=provider, price_mru=CV_PRICE_MRU
                )
        except IntegrityError:
            pending = locked.payments.filter(status="pending_payment").first()
            if pending is None:
                raise
            return pending, False
        return payment, True


def apply_cv_payment_confirmation(*, payment: CVPayment, provider_reference: str) -> CVPayment:
    """Webhook-confirmed payment → entitlement granted."""
    with transaction.atomic():
        locked = CVPayment.objects.select_for_update().get(pk=payment.pk)
        if locked.status == "paid":
            return locked
        reference = (provider_reference or "").strip()
        if reference and (
            CVPayment.objects.select_for_update()
            .filter(provider_reference=reference, status="paid")
            .exclude(pk=locked.pk)
            .exists()
        ):
            raise CVPaymentError("This provider confirmation was already used.")
        locked.status = "paid"
        locked.provider_reference = reference or locked.provider_reference
        locked.paid_at = timezone.now()
        locked.save(update_fields=["status", "provider_reference", "paid_at"])
        cv = locked.cv
        cv.status = "paid"
        cv.paid_at = locked.paid_at
        cv.save(update_fields=["status", "paid_at"])
        return locked


def apply_cv_payment_failure(*, payment: CVPayment) -> CVPayment:
    with transaction.atomic():
        locked = CVPayment.objects.select_for_update().get(pk=payment.pk)
        if locked.status == "pending_payment":
            locked.status = "failed"
            locked.save(update_fields=["status"])
        return locked
