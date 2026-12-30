import json
import logging
import secrets
from datetime import timedelta
from urllib import error as urllib_error
from urllib import request as urllib_request

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.cache import cache
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from security.services.audit_service import log_from_request

from .models import PhoneVerificationCode


logger = logging.getLogger(__name__)


def phone_verification_required() -> bool:
    """Single control point for the temporary SMS-verification waiver.

    While False, driver/courier activation gates skip the verified-phone
    requirement (CEO-authorized Moorsyl outage exception). Rider/customer
    gates and Settings verification are unaffected either way.
    """
    return getattr(settings, "YALA_PHONE_VERIFICATION_REQUIRED", True)


def phone_otp_language(accept_language=""):
    primary = str(accept_language or "").split(",")[0].split(";")[0].strip().lower()
    if primary.startswith("ar"):
        return "ar"
    if primary.startswith("en"):
        return "en"
    return "fr"


def phone_otp_message(code, accept_language=""):
    if phone_otp_language(accept_language) == "ar":
        return f"رمز التحقق من يالا هو {code}. ينتهي خلال 10 دقائق."
    if phone_otp_language(accept_language) == "en":
        return f"Your Yala verification code is {code}. It expires in 10 minutes."
    return f"Votre code de vérification YALA est {code}. Il expire dans 10 minutes."


def send_sms(phone_number, message, idempotency_key=None):
    provider = settings.YALA_SMS_PROVIDER
    if provider == "console":
        logger.info("Yala SMS queued")
        return

    if provider == "mock":
        # Local-development provider (project convention: see
        # employees.services.verification_service.LOCAL_NO_SEND_PROVIDERS).
        # Records the delivery attempt only — never transmits and never logs
        # message contents, which may contain one-time codes. In DEBUG the
        # request-code endpoint still returns debug_code for local testing.
        logger.info("Yala SMS (mock) delivery recorded for %s", phone_number)
        return

    if provider == "http" and settings.YALA_SMS_API_URL and settings.YALA_SMS_API_KEY:
        payload = json.dumps(
            {"to": phone_number, "message": message, "sender": settings.YALA_SMS_SENDER}
        ).encode("utf-8")
        req = urllib_request.Request(
            settings.YALA_SMS_API_URL,
            data=payload,
            headers={
                "Authorization": f"Bearer {settings.YALA_SMS_API_KEY}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib_request.urlopen(req, timeout=10) as response:
            if response.status >= 400:
                raise RuntimeError("SMS provider rejected the message.")
        return

    if provider == "moorsyl":
        # Moorsyl (moorsyl.com) — Mauritania-native SMS gateway covering
        # Mauritel, Mattel, and Chinguitel. POST {to, from, body} with an
        # x-api-key secret; success is signalled by {"accepted": true}.
        if not settings.YALA_SMS_API_KEY:
            raise RuntimeError("Moorsyl SMS provider requires YALA_SMS_API_KEY.")
        api_url = settings.YALA_SMS_API_URL or "https://api.moorsyl.com/api/sms"
        sender = settings.YALA_SMS_SENDER or "moorsyl"
        request_body = {"to": phone_number, "from": sender, "body": message}
        if idempotency_key:
            request_body["idempotencyKey"] = idempotency_key
        payload = json.dumps(request_body).encode("utf-8")
        req = urllib_request.Request(
            api_url,
            data=payload,
            headers={
                "x-api-key": settings.YALA_SMS_API_KEY,
                "Content-Type": "application/json",
                # Moorsyl sits behind Cloudflare, which rejects the default
                # Python-urllib agent with HTTP 403 (error 1010).
                "User-Agent": "YALA-Platform/1.0 (+https://www.yalataxi.live)",
            },
            method="POST",
        )
        try:
            with urllib_request.urlopen(req, timeout=10) as response:
                body = json.loads(response.read() or b"{}")
                if response.status >= 400 or not body.get("accepted"):
                    raise RuntimeError("Moorsyl rejected the message.")
        except urllib_error.HTTPError as exc:
            # The provider returns {"code", "message"} — surface the machine
            # code (UNAUTHORIZED, INSUFFICIENT_BALANCE, PLAN_REQUIRED, …) so
            # config/billing outages are distinguishable from carrier failures.
            provider_code = ""
            try:
                provider_code = json.loads(exc.read() or b"{}").get("code") or ""
            except (ValueError, AttributeError):
                pass
            logger.warning(
                "Moorsyl send failed: http=%s code=%s", exc.code, provider_code
            )
            raise RuntimeError(
                f"Moorsyl rejected the message ({provider_code or exc.code})."
            ) from exc
        notice = body.get("notice") or {}
        if notice.get("code"):
            logger.warning(
                "Moorsyl notice: %s (requested sender %r, sent as %r)",
                notice["code"],
                notice.get("requestedFrom"),
                body.get("from"),
            )
        logger.info(
            "Moorsyl accepted message %s for %s", body.get("messageId"), phone_number
        )
        return

    raise RuntimeError("SMS provider is not configured.")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def request_phone_verification(request):
    user = request.user
    if not user.phone_number:
        return Response(
            {"error": "Add a phone number before requesting verification."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if user.is_phone_verified:
        return Response({"message": "Phone number is already verified."})

    throttle_key = f"phone-verification:{user.id}"
    if cache.get(throttle_key):
        return Response(
            {"error": "Please wait one minute before requesting another code."},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    # Arm the throttle BEFORE attempting delivery — previously the
    # phone_ownership failure path returned without setting it, letting
    # callers generate a new code every few seconds.
    cache.set(throttle_key, True, timeout=60)

    PhoneVerificationCode.objects.filter(user=user, consumed_at__isnull=True).update(
        consumed_at=timezone.now()
    )
    code = f"{secrets.randbelow(1_000_000):06d}"
    verification = PhoneVerificationCode.objects.create(
        user=user,
        code_hash=make_password(code),
        expires_at=timezone.now() + timedelta(minutes=10),
    )

    try:
        send_sms(
            user.phone_number,
            phone_otp_message(code, request.META.get("HTTP_ACCEPT_LANGUAGE", "")),
            idempotency_key=f"pvc-{verification.id}",
        )
    except Exception:
        logger.exception("Could not send phone verification code by SMS")
        # Callers proving PHONE OWNERSHIP (e.g. courier go-online) get an honest
        # failure — an email code can never satisfy that gate and would only
        # mislead the user into a dead end.
        if str(request.data.get("purpose") or "").strip() == "phone_ownership":
            log_from_request(
                request,
                action="verification_event",
                entity_type="customer",
                entity_id=user.id,
                summary="Phone-ownership code request — SMS delivery failed",
            )
            return Response(
                {
                    "error": "We could not send the SMS code to your phone. "
                    "Please try again shortly or contact Yala support.",
                    "sms_failed": True,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        # Channel fallback (CEO decision: email OTP replaces SMS for account
        # verification). When SMS is unconfigured or fails, deliver the code to
        # the driver's registered EMAIL instead — the installed Driver app
        # calls this same endpoint, so verification keeps working without an
        # app update. The code is stored in EmailVerificationCode and a match
        # marks email_verified (never phone_verified_at).
        try:
            from .email_views import send_email_otp

            send_email_otp(user)
        except RuntimeError as email_exc:
            if str(email_exc) == "email_otp_cooldown":
                return Response(
                    {"error": "Please wait one minute before requesting another code."},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            log_from_request(
                request,
                action="verification_event",
                entity_type="customer",
                entity_id=user.id,
                summary="Verification code request — SMS failed, email delivery failed",
            )
            return Response(
                {
                    "error": "Code delivery is temporarily unavailable. "
                    "Please try again shortly or contact Yala support.",
                    "sms_failed": True,
                    "email_failed": True,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        log_from_request(
            request,
            action="verification_event",
            entity_type="customer",
            entity_id=user.id,
            summary="Verification code delivered by email (SMS unavailable)",
        )
        return Response(
            {
                "message": "Verification code sent to your email address. "
                "Check your inbox (and spam folder).",
                "delivered_via": "email",
                "expires_in_seconds": 600,
            }
        )

    log_from_request(
        request,
        action="verification_event",
        entity_type="customer",
        entity_id=user.id,
        summary="Phone verification code requested",
    )
    response = {"message": "Verification code sent.", "expires_in_seconds": 600}
    if settings.DEBUG:
        response["debug_code"] = code
    return Response(response)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def verify_phone(request):
    code = str(request.data.get("code", "")).strip()
    if len(code) != 6 or not code.isdigit():
        return Response(
            {"error": "Enter the six-digit verification code."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    verification = request.user.phone_verification_codes.filter(
        consumed_at__isnull=True
    ).first()
    email_verification = request.user.email_verification_codes.filter(
        consumed_at__isnull=True
    ).first()

    phone_ok = verification and verification.is_active and check_password(
        code, verification.code_hash
    )
    email_ok = (
        email_verification
        and email_verification.is_active
        and check_password(code, email_verification.code_hash)
    )

    if not phone_ok and not email_ok:
        # Burn an attempt on whichever active code exists, then report.
        target = verification if verification and verification.is_active else (
            email_verification if email_verification and email_verification.is_active else None
        )
        if target is None:
            return Response(
                {"error": "The verification code has expired. Request a new code."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target.attempts += 1
        target.save(update_fields=["attempts"])
        return Response(
            {"error": "Incorrect verification code."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    now = timezone.now()
    if phone_ok:
        verification.consumed_at = now
        verification.save(update_fields=["consumed_at"])
        request.user.phone_verified_at = now
        request.user.save(update_fields=["phone_verified_at"])
        log_from_request(
            request,
            action="verification_event",
            entity_type="customer",
            entity_id=request.user.id,
            summary="Phone number verified",
        )
        from authapp.rider_auto_approval import maybe_auto_approve_rider

        maybe_auto_approve_rider(request.user, request.META.get("HTTP_ACCEPT_LANGUAGE", ""))
        return Response({"message": "Phone number verified.", "phone_verified": True})

    email_verification.consumed_at = now
    email_verification.save(update_fields=["consumed_at"])
    request.user.email_verified = True
    request.user.save(update_fields=["email_verified"])
    log_from_request(
        request,
        action="verification_event",
        entity_type="customer",
        entity_id=request.user.id,
        summary="Email verified via verification-code endpoint",
    )
    from authapp.rider_auto_approval import maybe_auto_approve_rider

    maybe_auto_approve_rider(request.user, request.META.get("HTTP_ACCEPT_LANGUAGE", ""))
    return Response({"message": "Email verified.", "email_verified": True})
