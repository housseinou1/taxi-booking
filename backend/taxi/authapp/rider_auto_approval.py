"""Automatic YALA Rider activation after the existing verification checks.

Driver profiles and courier settings are never updated here. A rider who does
not clear every check stays pending for an administrator.
"""

from __future__ import annotations

import logging

from django.db import transaction
from django.db.models import Q
from rest_framework import serializers

from authapp.models import User
from authapp.validators import (
    normalize_international_phone,
    normalize_national_id,
    validate_person_name,
)
from security.models import FraudFlag
from security.services.audit_service import log_audit
from authapp.rider_approval_sms import remember_rider_sms_language, approval_sms_language
from taxi.admin_approvals.models import ApprovalAction
from taxi.drivers.services.document_image_quality import analyze_national_id_image

logger = logging.getLogger(__name__)

_ADMIN_HOLDS = {"reject", "suspend", "request_info"}


def rider_review_label(user) -> str:
    """Admin-facing status. Rider apps keep the stored status code."""
    status = getattr(user, "rider_status", "") or ""
    source = getattr(user, "rider_approval_source", "") or ""
    if status == "pending":
        return "Pending"
    if status == "approved" and source == "automatic":
        return "Automatically approved"
    if status == "approved" and source == "manual":
        return "Manually approved"
    return user.get_rider_status_display()


def maybe_auto_approve_rider(user, accept_language: str = "") -> bool:
    """Approve one pending rider when every existing requirement is already met.

    Returns True only when this call changes the account to approved. Failures
    leave the account pending and do not notify the rider.
    """
    if user is None or getattr(user, "user_type", "") != "rider":
        return False
    if getattr(user, "is_staff", False) or getattr(user, "is_superuser", False):
        return False
    remember_rider_sms_language(user, accept_language)

    with transaction.atomic():
        locked = User.objects.select_for_update().get(pk=user.pk)
        if not _is_eligible_rider(locked):
            return False
        if _approval_blockers(locked):
            return False

        locked.rider_status = "approved"
        locked.rider_approval_source = "automatic"
        locked.rider_rejection_reason = ""
        locked.is_active = True
        locked.save(
            update_fields=[
                "rider_status",
                "rider_approval_source",
                "rider_rejection_reason",
                "is_active",
            ]
        )
        ApprovalAction.objects.create(
            admin=None,
            admin_name="YALA",
            target_user=locked,
            target_type="rider",
            action="approve",
            reason=(
                "Automatic approval after registration, contact verification, "
                "and document checks."
            ),
        )
        log_audit(
            action="approve",
            entity_type="customer",
            entity_id=locked.pk,
            summary=f"Rider account approved automatically for {locked.email}",
            details={"rider_approval_source": "automatic"},
        )
        user.rider_status = locked.rider_status
        user.rider_approval_source = locked.rider_approval_source
        user.rider_rejection_reason = ""
        user.is_active = True
        language = approval_sms_language(accept_language)
        transaction.on_commit(lambda pk=locked.pk, lang=language: _notify_rider(pk, lang))
        return True


def _is_eligible_rider(user) -> bool:
    if user.user_type != "rider" or user.rider_status != "pending" or not user.is_active:
        return False
    if (user.rider_rejection_reason or "").strip():
        return False
    if _latest_admin_hold(user):
        return False
    if _has_driver_or_courier_record(user):
        return False
    return True


def _latest_admin_hold(user) -> bool:
    latest = (
        ApprovalAction.objects.filter(target_user=user, target_type="rider")
        .order_by("-created_at", "-id")
        .first()
    )
    return bool(latest and latest.action in _ADMIN_HOLDS)


def _has_driver_or_courier_record(user) -> bool:
    from deliveries.models import DriverDeliverySettings
    from taxi.drivers.models import DriverProfile

    if DriverProfile.objects.filter(user=user).exists():
        return True
    return DriverDeliverySettings.objects.filter(driver=user).exists()


def _approval_blockers(user) -> list[str]:
    blockers = []
    if not (user.is_phone_verified or user.email_verified):
        blockers.append("contact_unverified")
    if not user.profile_picture:
        blockers.append("profile_photo_missing")
    if not user.national_id_document:
        blockers.append("national_id_missing")
    if not str(user.phone_number or "").strip():
        blockers.append("phone_missing")
    if not str(user.national_id_number or "").strip():
        blockers.append("national_id_number_missing")
    if not _identity_fields_valid(user):
        blockers.append("identity_invalid")
    if _duplicate_account(user):
        blockers.append("duplicate_account")
    if FraudFlag.objects.filter(user=user, status="open").exists():
        blockers.append("security_review")
    if _identity_document_expired(user):
        blockers.append("document_expired")
    elif user.national_id_document and not _identity_document_valid(user):
        blockers.append("document_invalid")
    return blockers


def _identity_fields_valid(user) -> bool:
    try:
        validate_person_name(user.first_name, "First name")
        validate_person_name(user.last_name, "Last name")
        normalize_international_phone(user.phone_number)
        normalize_national_id(user.national_id_number)
    except serializers.ValidationError:
        return False
    return True


def _duplicate_account(user) -> bool:
    phone = str(user.phone_number or "").strip()
    national_id = str(user.national_id_number or "").strip()
    email = str(user.email or "").strip()
    query = Q()
    if email:
        query |= Q(email__iexact=email)
    if phone:
        query |= Q(phone_number=phone)
    if national_id:
        query |= Q(national_id_number__iexact=national_id)
    if not query:
        return False
    return User.objects.filter(query).exclude(pk=user.pk).exists()


def _identity_document_expired(user) -> bool:
    """Rider identity files do not store an expiry date.

    An expired National ID attached through a driver document record still
    keeps the rider pending. A rider document with no recorded expiry is not
    treated as expired.
    """
    from django.utils import timezone

    from taxi.drivers.models import DriverDocument

    today = timezone.localdate()
    return DriverDocument.objects.filter(
        driver__user=user,
        document_type__in=["national_id", "national_id_front", "national_id_back"],
        expires_at__isnull=False,
        expires_at__lt=today,
    ).exists()


def _identity_document_valid(user) -> bool:
    try:
        with user.national_id_document.open("rb") as handle:
            result = analyze_national_id_image(handle)
    except Exception:
        logger.info("Rider identity document could not be validated for user %s", user.pk)
        return False
    return bool(result.passed)


def _notify_rider(user_id: int, language: str = "fr") -> None:
    try:
        from notifications.push import send_push_to_user

        rider = User.objects.get(pk=user_id)
        send_push_to_user(
            rider,
            "Account approved",
            "Your YALA Rider account is approved. You can book a ride when service is available.",
            {"type": "account_approve"},
            app_type="rider",
        )
    except Exception:
        logger.exception("Failed to send automatic rider approval notification to %s", user_id)
    try:
        from authapp.rider_approval_sms import deliver_rider_approval_sms

        result = deliver_rider_approval_sms(user_id, language)
        if result == "retry":
            from authapp.tasks import send_rider_approval_sms_task

            send_rider_approval_sms_task.apply_async(args=[user_id], countdown=120)
    except Exception:
        logger.exception("Rider approval SMS was not delivered for user %s", user_id)
