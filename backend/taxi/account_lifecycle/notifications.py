"""User-facing lifecycle notices. Administrative notes are never included."""

from __future__ import annotations

import logging

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)

SUPPORT_CONTACT = "YALA Support: yala@yalataxi.live · +222 45 25 00 00"

MESSAGES = {
    "en": {
        "suspended": "Your YALA account has been suspended. Reason: {reason}. Contact {contact}.",
        "deactivated": "Your YALA account has been deactivated. Reason: {reason}. Contact {contact}.",
        "reactivated": "Your YALA account has been reactivated. You may use the platform again. Contact {contact}.",
        "removed": "Your YALA account has been removed from the platform. Reason: {reason}. Contact {contact}.",
        "subject": "YALA account update",
    },
    "fr": {
        "suspended": "Votre compte YALA a été suspendu. Motif : {reason}. Contactez {contact}.",
        "deactivated": "Votre compte YALA a été désactivé. Motif : {reason}. Contactez {contact}.",
        "reactivated": "Votre compte YALA a été réactivé. Vous pouvez à nouveau utiliser la plateforme. Contactez {contact}.",
        "removed": "Votre compte YALA a été retiré de la plateforme. Motif : {reason}. Contactez {contact}.",
        "subject": "Mise à jour de votre compte YALA",
    },
    "ar": {
        "suspended": "تم تعليق حسابك في YALA. السبب: {reason}. للتواصل: {contact}.",
        "deactivated": "تم إلغاء تنشيط حسابك في YALA. السبب: {reason}. للتواصل: {contact}.",
        "reactivated": "تمت إعادة تنشيط حسابك في YALA. يمكنك استخدام المنصة مجدداً. للتواصل: {contact}.",
        "removed": "تمت إزالة حسابك من منصة YALA. السبب: {reason}. للتواصل: {contact}.",
        "subject": "تحديث حساب YALA",
    },
}


def _language_for(user) -> str:
    language = str(getattr(user, "language", "") or "").strip().lower()
    if language in MESSAGES:
        return language
    try:
        from taxi.drivers.models import DriverProfile

        profile = DriverProfile.objects.filter(user=user).select_related("settings").first()
        language = getattr(getattr(profile, "settings", None), "language", "") or ""
        if language in MESSAGES:
            return language
    except Exception:
        pass
    return "fr"


def notify_account_event(user, event: str, reason: str) -> None:
    language = _language_for(user)
    copy = MESSAGES.get(language) or MESSAGES["fr"]
    template = copy.get(event)
    if not template:
        return
    body = template.format(reason=reason or "—", contact=SUPPORT_CONTACT)
    title = copy["subject"]

    try:
        from notifications.push import send_push_to_user

        send_push_to_user(user, title, body, data={"type": f"account_{event}"})
    except Exception:
        logger.info("Lifecycle in-app notice skipped")

    phone = getattr(user, "phone_number", "") or ""
    if phone:
        try:
            from authapp.phone_views import send_sms

            send_sms(phone, body)
        except Exception:
            logger.info("Lifecycle SMS notice skipped")

    email = getattr(user, "email", "") or ""
    if email and not email.endswith("@deleted.yalataxi.live"):
        try:
            send_mail(
                title,
                body,
                getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@yalataxi.live"),
                [email],
                fail_silently=True,
            )
        except Exception:
            logger.info("Lifecycle email notice skipped")
