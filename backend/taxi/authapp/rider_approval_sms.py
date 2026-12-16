"""Welcome SMS sent once after a YALA Rider account is approved.

The text is French or Arabic only. English preferences use the French message.
Delivery failure never changes the approval.
"""

from __future__ import annotations

import logging
import re

from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone

from authapp.models import RiderApprovalNotice, User

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3


def approval_sms_language(accept_language: str = "") -> str:
    """French, unless the rider's preferred language is Arabic."""
    primary = str(accept_language or "").split(",")[0].split(";")[0].strip().lower()
    if primary.startswith("ar") or primary == "arabic":
        return "ar"
    return "fr"


def approval_sms_text(first_name: str, language: str) -> str:
    name = _greeting_name(first_name)
    if language == "ar":
        greeting = f"مرحباً {name}،" if name else "مرحباً،"
        return (
            f"{greeting}\n\n"
            "تمت الموافقة على تسجيلك في تطبيق YALA Rider. "
            "حسابك الآن نشط ويمكنك حجز رحلاتك بكل سهولة.\n\n"
            "أهلاً وسهلاً بك في يالا تكنولوجيز – موريتانيا!\n\n"
            "www.yalataxi.live"
        )
    greeting = f"Bonjour {name}," if name else "Bonjour,"
    return (
        f"{greeting}\n\n"
        "Votre inscription sur YALA Rider a été approuvée. "
        "Votre compte est désormais actif et vous pouvez réserver vos déplacements.\n\n"
        "Bienvenue chez YALA Technologies – Mauritanie !\n\n"
        "www.yalataxi.live"
    )


def remember_rider_sms_language(user, accept_language: str = "") -> None:
    """Keep the rider's own language for the welcome SMS. Does not send it."""
    if not accept_language or getattr(user, "user_type", "") != "rider":
        return
    language = approval_sms_language(accept_language)
    notice, created = RiderApprovalNotice.objects.get_or_create(
        user=user,
        defaults={"language": language, "status": "queued"},
    )
    if created or notice.status == "sent" or notice.language == language:
        return
    notice.language = language
    notice.save(update_fields=["language", "updated_at"])


def queue_rider_approval_sms(user_id: int, language: str = "fr") -> None:
    """Send after the approval transaction commits. A failure does not undo it."""

    def _send(pk=user_id, lang=language):
        try:
            result = deliver_rider_approval_sms(pk, lang)
            if result == "retry":
                from authapp.tasks import send_rider_approval_sms_task

                send_rider_approval_sms_task.apply_async(args=[pk], countdown=120)
        except Exception:
            logger.exception("Rider approval SMS was not delivered for user %s", pk)

    transaction.on_commit(_send)


def deliver_rider_approval_sms(user_id: int, language: str = "fr") -> str:
    """Send the welcome SMS once. Returns sent, skipped, retry, or failed."""
    language = "ar" if language == "ar" else "fr"
    try:
        rider = User.objects.get(pk=user_id)
    except User.DoesNotExist:
        return "skipped"
    if rider.user_type != "rider" or rider.rider_status != "approved":
        return "skipped"

    notice = _notice_for(rider, language)
    if notice is None:
        return "skipped"
    phone = str(rider.phone_number or "").strip()
    last4 = re.sub(r"\D", "", phone)[-4:]
    claimed = RiderApprovalNotice.objects.filter(pk=notice.pk).exclude(status="sent").filter(
        attempts__lt=MAX_ATTEMPTS
    ).update(attempts=F("attempts") + 1, phone_last4=last4)
    if not claimed:
        return "skipped"
    notice.refresh_from_db()

    message = approval_sms_text(rider.first_name, notice.language)
    if not phone:
        notice.status = "failed"
        notice.provider_error = "no_phone"
        notice.save(update_fields=["attempts", "phone_last4", "status", "provider_error", "updated_at"])
        _record_history(rider, message, "failed")
        return "failed"

    try:
        from authapp.phone_views import send_sms

        send_sms(phone, message)
    except Exception:
        logger.exception("Rider approval SMS failed for user %s", rider.pk)
        notice.status = "failed"
        notice.provider_error = "delivery_failed"
        notice.save(update_fields=["attempts", "phone_last4", "status", "provider_error", "updated_at"])
        _record_history(rider, message, "failed")
        if notice.attempts < MAX_ATTEMPTS:
            return "retry"
        return "failed"

    notice.status = "sent"
    notice.provider_error = ""
    notice.sent_at = timezone.now()
    notice.save(
        update_fields=["attempts", "phone_last4", "status", "provider_error", "sent_at", "updated_at"]
    )
    _record_history(rider, message, "sent")
    return "sent"


def _notice_for(rider, language: str):
    try:
        notice, created = RiderApprovalNotice.objects.get_or_create(
            user=rider,
            defaults={"language": language, "status": "queued"},
        )
    except IntegrityError:
        notice = RiderApprovalNotice.objects.filter(user=rider).first()
        created = False
    if notice is None:
        return None
    if created:
        return notice
    return notice


def _greeting_name(first_name: str) -> str:
    name = re.sub(r"\s+", " ", str(first_name or "")).strip()
    return name[:50] or ""


def _record_history(rider, message: str, delivery_status: str) -> None:
    try:
        from notifications.models import NotificationHistory

        title = "تمت الموافقة على التسجيل" if message.startswith("مرحباً") else "Inscription approuvée"
        NotificationHistory.objects.create(
            user=rider,
            title=title,
            body=message,
            notification_type="rider_approval_sms",
            data={"delivery_status": delivery_status, "channel": "sms"},
        )
    except Exception:
        logger.exception("Rider approval SMS history failed for user %s", rider.pk)
