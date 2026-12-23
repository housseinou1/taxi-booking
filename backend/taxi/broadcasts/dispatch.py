"""Per-recipient channel dispatch for broadcasts.

Channels:
- ``push``    FCM tokens matching the broadcast's platform/app/version targeting
- ``in_app``  ``NotificationHistory`` rows (power the in-app notification list
              and the announcement surface of released apps)
- ``email``   Django SMTP
- ``sms``     authorized provider — only when ``broadcast.sms_approved`` is set
              (paid SMS requires separate CEO approval)
"""
import logging

from django.conf import settings
from django.utils import timezone

from .models import Broadcast, BroadcastCategory, BroadcastRecipient, RecipientStatus

logger = logging.getLogger(__name__)

# The released Android apps already own the yala_rides channel with the
# default sound — broadcasts reuse it so released builds display correctly
# without an app update (a dedicated broadcast channel needs an app release).
BROADCAST_ANDROID_CHANNEL = "yala_rides"


def _payload(broadcast: Broadcast) -> dict:
    data = {
        "type": f"broadcast_{broadcast.category}",
        "broadcast_reference": broadcast.reference,
        "category": broadcast.category,
        "priority": broadcast.priority,
    }
    if broadcast.action_url:
        data["deep_link"] = broadcast.action_url
        data["action_url"] = broadcast.action_url
        data["action_label"] = broadcast.action_label or ""
    if broadcast.image:
        try:
            data["image"] = broadcast.image.url
        except Exception:
            pass
    if broadcast.category == BroadcastCategory.APP_UPDATE and broadcast.target_app_for_update:
        data["target_app"] = broadcast.target_app_for_update
        data["announced_version"] = broadcast.announced_version or ""
    return data


def _user_language(user) -> str:
    """Recipient's preferred language.

    Drivers store theirs in ``DriverSettings.language``; riders and other
    users have no persisted preference yet, so they get the platform default
    (French) unless a future profile field supplies one.
    """
    code = ""
    try:
        code = user.driver_profile.settings.language or ""
    except Exception:  # no driver profile/settings on this user
        pass
    if not code:
        code = getattr(user, "language", "") or ""
    code = (code or "fr")[:2]
    return code if code in {"en", "fr", "ar"} else "fr"


def _push_tokens(broadcast: Broadcast, user):
    """Active FCM tokens for one user honoring the broadcast's targeting."""
    from notifications.models import FCMToken

    qs = FCMToken.objects.filter(user=user, is_active=True)
    apps = broadcast.target_apps or []
    if apps:
        # Each app_type token also reaches web sessions, matching push.py.
        qs = qs.filter(app_type__in=list(apps) + ["web"])
    if broadcast.target_platforms:
        qs = qs.filter(device_type__in=broadcast.target_platforms)
    if broadcast.target_app_versions:
        qs = qs.filter(app_version__in=broadcast.target_app_versions)
    return list(qs)


def dispatch_to_recipient(broadcast: Broadcast, recipient: BroadcastRecipient) -> None:
    """Send the broadcast to one recipient across its configured channels.

    Idempotent: a recipient already at a terminal state is left untouched so
    retries and beat re-runs never double-send.
    """
    if recipient.status != RecipientStatus.PENDING:
        return

    user = recipient.user
    localized = broadcast.localized(_user_language(user))
    title, body = localized["title"], localized["body"]
    channels = broadcast.channels or ["push", "in_app"]
    attempted: list[str] = []
    errors: list[str] = []
    submitted = 0
    failed = 0

    if "in_app" in channels:
        from notifications.models import NotificationHistory

        data = _payload(broadcast)
        notification = NotificationHistory.objects.create(
            user=user,
            title=title,
            body=body,
            notification_type=data["type"],
            data=data,
            deep_link=data.get("deep_link", ""),
        )
        recipient.notification = notification
        attempted.append("in_app")
        submitted += 1  # in-app record is immediately readable by the user

    if "push" in channels:
        from notifications.push import send_push_notification

        attempted.append("push")
        for token in _push_tokens(broadcast, user):
            result = send_push_notification(
                token.token, title, body, _payload(broadcast),
                android_channel_id=BROADCAST_ANDROID_CHANNEL,
            )
            if result == "sent":
                submitted += 1
                recipient.push_submitted += 1
            elif result == "invalid":
                token.is_active = False
                token.save(update_fields=["is_active"])
                recipient.push_failed += 1
            else:
                failed += 1
                recipient.push_failed += 1

    if "email" in channels and getattr(user, "email", ""):
        from django.core.mail import send_mail

        attempted.append("email")
        try:
            send_mail(
                subject=title,
                message=body,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=False,
            )
            submitted += 1
        except Exception as exc:  # pragma: no cover - provider dependent
            failed += 1
            errors.append(f"email: {exc}")
            logger.warning("Broadcast %s email failed for user %s: %s", broadcast.reference, user.pk, exc)

    if "sms" in channels:
        # Paid SMS campaigns require explicit per-broadcast CEO approval.
        if not broadcast.sms_approved:
            attempted.append("sms")
            errors.append("sms: not approved")
        elif getattr(user, "phone_number", ""):
            attempted.append("sms")
            try:
                from authapp.phone_views import send_sms

                send_sms(user.phone_number, f"{title}\n{body[:280]}")
                submitted += 1
            except Exception as exc:  # pragma: no cover - provider dependent
                failed += 1
                errors.append(f"sms: {exc}")
                logger.warning("Broadcast %s sms failed for user %s: %s", broadcast.reference, user.pk, exc)

    recipient.channels_attempted = attempted
    recipient.provider_error = "; ".join(errors)[:2000]
    recipient.submitted_at = timezone.now()
    if submitted:
        recipient.status = RecipientStatus.SUBMITTED
    elif errors or failed:
        recipient.status = RecipientStatus.FAILED
    else:
        # No reachable channel (no token, no email/phone) — not a failure.
        recipient.status = RecipientStatus.SKIPPED
    recipient.save()


def refresh_read_states(broadcast: Broadcast) -> int:
    """Copy read state from NotificationHistory into recipient rows.

    "Read" is only ever a real signal: it is set when the user actually opened
    the in-app notification — never estimated or invented.
    """
    updated = 0
    for recipient in broadcast.recipients.filter(read_at__isnull=True, notification__isnull=False):
        if recipient.notification.is_read:
            recipient.read_at = timezone.now()
            recipient.save(update_fields=["read_at", "updated_at"])
            updated += 1
    return updated
