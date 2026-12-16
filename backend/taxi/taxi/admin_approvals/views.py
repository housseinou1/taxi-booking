"""
Admin Approval Center API views.

Provides endpoints for:
- Dashboard stats
- Approval queues (riders, drivers, couriers)
- Individual actions (approve, reject, suspend, reactivate, request_info)
- Bulk actions
- Approval history

Security:
- CEO Decision Protection: Normal admins cannot override a CEO decision.
  Only another CEO can override a previous CEO action.
- Concurrent Approval Protection: Action endpoints use database transactions
  with select_for_update() to prevent race conditions and duplicate audit entries.
"""
import logging

from django.db import transaction
from django.db.models import Q, Count
from django.utils import timezone

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, IsAdminUser
from rest_framework.response import Response
from rest_framework import status

from authapp.models import User
from authapp.rider_auto_approval import rider_review_label
from legal.services import approval_signature_block
from taxi.drivers.models import DriverProfile, DriverDocument
from .models import ApprovalAction
from taxi.media_security import protected_media_url

logger = logging.getLogger(__name__)

# Actions that represent a decisive CEO override (not just info requests)
CEO_DECISIVE_ACTIONS = {"approve", "reject", "suspend", "reactivate"}


def _is_ceo(user):
    """CEO = superuser or has ceo role marker."""
    return user.is_superuser or getattr(user, "admin_role", "") == "ceo"


def _get_client_ip(request):
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _check_ceo_protection(request, target_user, target_type):
    """
    Enforce CEO decision protection.

    If the most recent decisive action on this application was made by a CEO,
    a normal admin cannot override it. Returns an error Response if blocked,
    or None if the action is allowed.
    """
    if _is_ceo(request.user):
        # CEOs can always override
        return None

    last_ceo_action = (
        ApprovalAction.objects.filter(
            target_user=target_user,
            target_type=target_type,
            is_ceo_override=True,
            action__in=CEO_DECISIVE_ACTIONS,
        )
        .order_by("-created_at")
        .first()
    )

    if not last_ceo_action:
        return None

    # Check if there's a more recent non-CEO action that supersedes it
    # (this shouldn't happen if protection is working, but handle gracefully)
    last_any_action = (
        ApprovalAction.objects.filter(
            target_user=target_user,
            target_type=target_type,
            action__in=CEO_DECISIVE_ACTIONS,
        )
        .order_by("-created_at")
        .first()
    )

    # If the most recent decisive action was by a CEO, block normal admins
    if last_any_action and last_any_action.id == last_ceo_action.id:
        return Response(
            {
                "detail": (
                    f"This application was {last_ceo_action.action}d by CEO "
                    f"({last_ceo_action.admin_name}) on "
                    f"{last_ceo_action.created_at.strftime('%b %d, %Y at %H:%M')}. "
                    f"Only a CEO can override this decision."
                ),
                "code": "ceo_decision_protected",
                "ceo_action": last_ceo_action.action,
                "ceo_admin": last_ceo_action.admin_name,
                "ceo_date": last_ceo_action.created_at.isoformat(),
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    return None


def _log_action(request, target_user, target_type, action, reason=""):
    """Create an immutable audit record."""
    ApprovalAction.objects.create(
        admin=request.user,
        admin_name=request.user.get_full_name() or request.user.email,
        target_user=target_user,
        target_type=target_type,
        action=action,
        reason=reason,
        ip_address=_get_client_ip(request),
        user_agent=request.META.get("HTTP_USER_AGENT", "")[:500],
        is_ceo_override=_is_ceo(request.user),
    )


def _serialize_rider(user, request=None):
    """Serialize a rider for the approval queue."""
    history = ApprovalAction.objects.filter(
        target_user=user, target_type="rider"
    ).values("action", "admin_name", "reason", "created_at")[:10]

    return {
        "id": user.id,
        "full_name": user.get_full_name() or user.email,
        "email": user.email,
        "phone_number": user.phone_number or "",
        "gender": user.gender or "",
        "city_name": getattr(user.city, "name", "") if user.city else "",
        "national_id_number": user.national_id_number or "",
        "profile_picture": user.profile_picture.url if user.profile_picture else None,
        "status": user.rider_status or "pending",
        "status_label": rider_review_label(user),
        "rider_approval_source": user.rider_approval_source or "",
        "date_joined": user.date_joined.isoformat() if user.date_joined else None,
        "documents": [
            {
                "document_type": "national_id",
                "document_type_display": "National ID",
                "file_url": protected_media_url(request, user.national_id_document) if user.national_id_document else None,
                "status": "pending_review" if user.national_id_document else "missing",
            }
        ] if user.national_id_document else [],
        "approval_history": [
            {
                "action": h["action"],
                "admin_name": h["admin_name"],
                "reason": h["reason"],
                "timestamp": h["created_at"].isoformat() if h["created_at"] else None,
            }
            for h in history
        ],
    }


def _serialize_driver(profile, target_type="driver", request=None):
    """Serialize a driver/courier for the approval queue."""
    user = profile.user
    documents = (
        DriverDocument.objects.filter(driver=profile)
        .select_related("reviewed_by")
        .order_by("document_type", "-uploaded_at")
    )

    history = ApprovalAction.objects.filter(
        target_user=user, target_type=target_type
    ).values("action", "admin_name", "reason", "created_at")[:10]

    doc_list = []
    for doc in documents:
        reviewer = doc.reviewed_by
        doc_list.append({
            "id": doc.id,
            "document_type": doc.document_type,
            "document_type_display": doc.get_document_type_display(),
            "file_url": protected_media_url(request, doc.file.name) if doc.file else None,
            "status": doc.status,
            "rejection_reason": doc.rejection_reason or "",
            "issued_at": doc.issued_at.isoformat() if doc.issued_at else None,
            "expires_at": doc.expires_at.isoformat() if doc.expires_at else None,
            "uploaded_at": doc.uploaded_at.isoformat() if doc.uploaded_at else None,
            "reviewed_at": doc.reviewed_at.isoformat() if doc.reviewed_at else None,
            "reviewed_by": (
                (reviewer.get_full_name() or reviewer.email)
                if reviewer
                else None
            ),
            "reviewed_by_id": doc.reviewed_by_id,
        })

    from authapp.views import _user_roles

    return {
        "id": user.id,
        "profile_id": profile.id,
        "full_name": user.get_full_name() or user.email,
        "email": user.email,
        "phone_number": profile.phone_number or user.phone_number or "",
        "phone_verified": bool(getattr(user, "is_phone_verified", False)),
        "roles": _user_roles(user, profile),
        "gender": user.gender or "",
        "city_name": getattr(user.city, "name", "") if user.city else "",
        "national_id_number": user.national_id_number or "",
        "profile_picture": protected_media_url(request, profile.driver_photo) if profile.driver_photo else (
            protected_media_url(request, user.profile_picture) if user.profile_picture else None
        ),
        "status": profile.status,
        "date_joined": user.date_joined.isoformat() if user.date_joined else None,
        "created_at": user.date_joined.isoformat() if user.date_joined else None,
        "car_type": profile.car_type or "",
        "vehicle_make": profile.vehicle_make or "",
        "vehicle_model": profile.vehicle_model or "",
        "vehicle_color": profile.vehicle_color or "",
        "plate_number": profile.plate_number or profile.vehicle_plate or "",
        "vehicle_photo": protected_media_url(request, profile.vehicle_photo) if profile.vehicle_photo else None,
        "documents": doc_list,
        "approval_history": [
            {
                "action": h["action"],
                "admin_name": h["admin_name"],
                "reason": h["reason"],
                "timestamp": h["created_at"].isoformat() if h["created_at"] else None,
            }
            for h in history
        ],
    }


@api_view(["GET"])
@permission_classes([IsAuthenticated, IsAdminUser])
def approval_stats(request):
    """Dashboard statistics for the approval center.

    Deliberately staff-wide (not module-gated): this payload is aggregate COUNTS
    only - pending/active riders, drivers and couriers - with no personal data,
    and it feeds the home dashboard that every admin role lands on. Gating it
    would blank four KPI tiles for Finance, HR and Platform. The row-level
    approval queues next to it remain module-gated.
    """
    today = timezone.now().date()

    pending_riders = User.objects.filter(user_type="rider", rider_status="pending").count()
    pending_drivers = DriverProfile.objects.filter(
        status__in=["pending", "pending_review"]
    ).exclude(
        user__user_type="driver",
        user__is_active=False,
    ).count()

    # Couriers are users with delivery settings; approval lives on the
    # independent courier_status field.
    from deliveries.models import DriverDeliverySettings
    pending_couriers = DriverDeliverySettings.objects.filter(
        courier_status__in=["pending", "pending_review"],
        delivery_mode_enabled=True,
    ).count()

    approved_today = ApprovalAction.objects.filter(
        action="approve", created_at__date=today
    ).count()
    rejected_today = ApprovalAction.objects.filter(
        action="reject", created_at__date=today
    ).count()

    # Suspended: an explicit administrative suspension (B7) or the legacy review-flag
    # marker, plus couriers suspended on the delivery side.
    suspended_drivers = DriverProfile.objects.filter(
        Q(suspension_active=True) | Q(account_under_review=True)
    ).count()
    suspended_couriers = DriverDeliverySettings.objects.filter(is_suspended=True).count()
    suspended_accounts = suspended_drivers + suspended_couriers

    active_riders = User.objects.filter(user_type="rider", rider_status="approved", is_active=True).count()
    active_drivers = DriverProfile.objects.filter(status="approved", user__is_active=True).count()
    active_couriers = DriverDeliverySettings.objects.filter(
        courier_status="approved",
        delivery_mode_enabled=True,
        driver__is_active=True,
    ).count()

    return Response({
        "pending_riders": pending_riders,
        "pending_drivers": pending_drivers,
        "pending_couriers": pending_couriers,
        "approved_today": approved_today,
        "rejected_today": rejected_today,
        "suspended_accounts": suspended_accounts,
        "active_riders": active_riders,
        "active_drivers": active_drivers,
        "active_couriers": active_couriers,
        "is_ceo": _is_ceo(request.user),
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated, IsAdminUser])
def rider_queue(request):
    """Rider approval queue with search, filter, sort, pagination."""
    search = request.GET.get("search", "").strip()
    status_filter = request.GET.get("status", "all")
    sort_order = request.GET.get("sort", "newest")
    page = int(request.GET.get("page", 1))
    page_size = int(request.GET.get("page_size", 20))

    qs = User.objects.filter(user_type="rider")

    if status_filter and status_filter != "all":
        qs = qs.filter(rider_status=status_filter)

    if search:
        qs = qs.filter(
            Q(first_name__icontains=search) |
            Q(last_name__icontains=search) |
            Q(email__icontains=search) |
            Q(phone_number__icontains=search) |
            Q(national_id_number__icontains=search)
        )

    if sort_order == "oldest":
        qs = qs.order_by("date_joined")
    elif sort_order == "name_asc":
        qs = qs.order_by("first_name", "last_name")
    elif sort_order == "name_desc":
        qs = qs.order_by("-first_name", "-last_name")
    else:
        qs = qs.order_by("-date_joined")

    total = qs.count()
    start = (page - 1) * page_size
    items = qs[start:start + page_size]

    return Response({
        "results": [_serialize_rider(u, request) for u in items],
        "count": total,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "page": page,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated, IsAdminUser])
def driver_queue(request):
    """Driver approval queue with search, filter, sort, pagination."""
    search = request.GET.get("search", "").strip()
    status_filter = request.GET.get("status", "all")
    sort_order = request.GET.get("sort", "newest")
    page = int(request.GET.get("page", 1))
    page_size = int(request.GET.get("page_size", 20))

    # Exclude couriers (they have their own queue). Settings.driver is the
    # USER FK — compare against user_id, not the profile pk.
    from deliveries.models import DriverDeliverySettings
    courier_user_ids = set(
        DriverDeliverySettings.objects.filter(delivery_mode_enabled=True)
        .values_list("driver_id", flat=True)
    )

    qs = DriverProfile.objects.select_related("user", "user__city").exclude(
        user_id__in=courier_user_ids
    )

    if status_filter and status_filter != "all":
        if status_filter == "suspended":
            qs = qs.filter(Q(suspension_active=True) | Q(account_under_review=True))
        else:
            qs = qs.filter(status=status_filter)

    if search:
        qs = qs.filter(
            Q(user__first_name__icontains=search) |
            Q(user__last_name__icontains=search) |
            Q(user__email__icontains=search) |
            Q(phone_number__icontains=search) |
            Q(vehicle_plate__icontains=search)
        )

    if sort_order == "oldest":
        qs = qs.order_by("user__date_joined")
    elif sort_order == "name_asc":
        qs = qs.order_by("user__first_name", "user__last_name")
    elif sort_order == "name_desc":
        qs = qs.order_by("-user__first_name", "-user__last_name")
    else:
        qs = qs.order_by("-user__date_joined")

    total = qs.count()
    start = (page - 1) * page_size
    items = qs[start:start + page_size]

    return Response({
        "results": [_serialize_driver(p, request=request) for p in items],
        "count": total,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "page": page,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated, IsAdminUser])
def courier_queue(request):
    """Courier approval queue."""
    search = request.GET.get("search", "").strip()
    status_filter = request.GET.get("status", "all")
    sort_order = request.GET.get("sort", "newest")
    page = int(request.GET.get("page", 1))
    page_size = int(request.GET.get("page_size", 20))

    from deliveries.models import DriverDeliverySettings
    courier_user_ids = set(
        DriverDeliverySettings.objects.filter(delivery_mode_enabled=True)
        .values_list("driver_id", flat=True)
    )

    qs = DriverProfile.objects.select_related("user", "user__city").filter(
        user_id__in=courier_user_ids
    )

    if status_filter and status_filter != "all":
        if status_filter == "suspended":
            qs = qs.filter(user__delivery_settings__is_suspended=True)
        else:
            qs = qs.filter(user__delivery_settings__courier_status=status_filter)

    if search:
        qs = qs.filter(
            Q(user__first_name__icontains=search) |
            Q(user__last_name__icontains=search) |
            Q(user__email__icontains=search) |
            Q(phone_number__icontains=search)
        )

    if sort_order == "oldest":
        qs = qs.order_by("user__date_joined")
    else:
        qs = qs.order_by("-user__date_joined")

    total = qs.count()
    start = (page - 1) * page_size
    items = qs[start:start + page_size]

    return Response({
        "results": [_serialize_driver(p, target_type="courier", request=request) for p in items],
        "count": total,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "page": page,
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated, IsAdminUser])
def rider_action(request, user_id, action):
    """Execute an approval action on a rider.

    Protected by:
    - Database transaction with select_for_update() (prevents concurrent modifications)
    - CEO decision protection (normal admins cannot override CEO decisions)
    """
    valid_actions = {"approve", "reject", "suspend", "reactivate", "request_info"}
    if action not in valid_actions:
        return Response({"detail": f"Invalid action: {action}"}, status=status.HTTP_400_BAD_REQUEST)

    reason = request.data.get("reason", "")

    # Validate reason requirements before acquiring lock
    if action in ("reject", "suspend") and not reason:
        return Response(
            {"detail": f"Reason is required for {action}."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        try:
            user = User.objects.select_for_update().get(id=user_id, user_type="rider")
        except User.DoesNotExist:
            return Response({"detail": "Rider not found."}, status=status.HTTP_404_NOT_FOUND)

        # CEO decision protection
        ceo_block = _check_ceo_protection(request, user, "rider")
        if ceo_block is not None:
            return ceo_block

        if action == "approve":
            user.rider_status = "approved"
            user.rider_approval_source = "manual"
            user.rider_rejection_reason = ""
        elif action == "reject":
            user.rider_status = "rejected"
            user.rider_rejection_reason = reason
        elif action == "suspend":
            user.is_active = False
            user.rider_status = "rejected"
            user.rider_rejection_reason = f"Suspended: {reason}"
        elif action == "reactivate":
            user.is_active = True
            user.rider_status = "approved"
            user.rider_approval_source = "manual"
            user.rider_rejection_reason = ""
        elif action == "request_info":
            user.rider_status = "pending"
            user.rider_rejection_reason = reason or "Additional information required."

        user.save()
        _log_action(request, user, "rider", action, reason)

    # Send notification outside the transaction (non-blocking)
    try:
        from notifications.push import send_push_to_user
        titles = {
            "approve": "Account Approved",
            "reject": "Account Rejected",
            "suspend": "Account Suspended",
            "reactivate": "Account Reactivated",
            "request_info": "More Information Required",
        }
        bodies = {
            "approve": "Your Yala rider account has been approved. You can now request rides.",
            "reject": f"Your account was not approved. Reason: {reason}",
            "suspend": f"Your account has been suspended. Reason: {reason}",
            "reactivate": "Your account has been reactivated. Welcome back!",
            "request_info": f"Please update your application: {reason}",
        }
        send_push_to_user(user, titles[action], bodies[action], {"type": f"account_{action}"}, app_type="rider")
    except Exception:
        logger.exception("Failed to send approval notification to rider %s", user_id)
    if action == "approve":
        from authapp.rider_approval_sms import queue_rider_approval_sms

        queue_rider_approval_sms(user.pk)

    return Response({"detail": f"Rider {action}d successfully.", "status": user.rider_status})


def _log_driver_audit_row(request, profile, action, reason=""):
    """Mirror an approval-center driver action into the admin audit trail.

    The ApprovalAction table already records the approval-center workflow; this
    adds a security.AuditLog row (entity_type="driver") so driver history shows
    up in the unified audit feed and in the driver drawer. Never stores
    documents or signature images. Auditing must not break the action.
    """
    try:
        from security.services.audit_service import log_from_request

        log_from_request(
            request,
            action=action if action in {"approve", "reject", "suspend", "reactivate"} else "status_change",
            entity_type="driver",
            entity_id=str(profile.pk),
            summary=f"Approval center {action}: {profile.user.email}"[:255],
            details={
                "previous_status": getattr(profile, "_audit_previous_status", ""),
                "new_status": profile.status,
                "reason": reason,
                "source": "approval_center",
            },
        )
    except Exception:
        logger.exception("Failed to write audit row for approval-center driver %s", profile.pk)


@api_view(["POST"])
@permission_classes([IsAuthenticated, IsAdminUser])
def driver_action(request, user_id, action):
    """Execute an approval action on a driver.

    Protected by:
    - Database transaction with select_for_update() (prevents concurrent modifications)
    - CEO decision protection (normal admins cannot override CEO decisions)
    """
    valid_actions = {"approve", "reject", "suspend", "reactivate", "request_info"}
    if action not in valid_actions:
        return Response({"detail": f"Invalid action: {action}"}, status=status.HTTP_400_BAD_REQUEST)

    reason = request.data.get("reason", "")

    if action in ("reject", "suspend") and not reason:
        return Response(
            {"detail": f"Reason is required for {action}."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        try:
            profile = DriverProfile.objects.select_for_update().select_related("user").get(user_id=user_id)
        except DriverProfile.DoesNotExist:
            return Response({"detail": "Driver not found."}, status=status.HTTP_404_NOT_FOUND)

        user = profile.user

        # CEO decision protection
        ceo_block = _check_ceo_protection(request, user, "driver")
        if ceo_block is not None:
            return ceo_block

        # E-signature gate: approving, or reactivating a rejected driver back to
        # approved, requires a complete driver signature. Nothing is written yet.
        if action == "approve" or (action == "reactivate" and profile.status == "rejected"):
            signature_block = approval_signature_block(profile, "driver", request)
            if signature_block is not None:
                return Response(
                    {**signature_block, "detail": signature_block["error"]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        profile._audit_previous_status = profile.status

        if action == "approve":
            profile.status = "approved"
            profile.application_rejection_reason = ""
            profile.account_under_review = False
        elif action == "reject":
            profile.status = "rejected"
            profile.application_rejection_reason = reason
        elif action == "suspend":
            profile.account_under_review = True
            profile.account_risk_reason = reason
            profile.is_available = False
        elif action == "reactivate":
            profile.account_under_review = False
            profile.account_risk_reason = ""
            if profile.status == "rejected":
                profile.status = "approved"
                profile.application_rejection_reason = ""
        elif action == "request_info":
            profile.status = "pending"
            profile.application_rejection_reason = reason or "Additional documents or information required."

        profile.save()
        _log_action(request, user, "driver", action, reason)

    # Send notification outside the transaction
    try:
        from notifications.push import send_push_to_user
        titles = {
            "approve": "Driver Account Approved",
            "reject": "Driver Application Rejected",
            "suspend": "Account Suspended",
            "reactivate": "Account Reactivated",
            "request_info": "More Information Required",
        }
        bodies = {
            "approve": "Your driver account has been approved. Go online to start accepting rides!",
            "reject": f"Your driver application was not approved. Reason: {reason}",
            "suspend": f"Your driver account has been suspended. Reason: {reason}",
            "reactivate": "Your driver account has been reactivated. You can go online again.",
            "request_info": f"Please update your application: {reason}",
        }
        send_push_to_user(user, titles[action], bodies[action], {"type": f"driver_{action}"}, app_type="driver")
    except Exception:
        logger.exception("Failed to send approval notification to driver %s", user_id)

    _log_driver_audit_row(request, profile, action, reason)

    return Response({"detail": f"Driver {action}d successfully.", "status": profile.status})


@api_view(["POST"])
@permission_classes([IsAuthenticated, IsAdminUser])
def courier_action(request, user_id, action):
    """Execute an approval action on a courier.

    Protected by:
    - Database transaction with select_for_update() (prevents concurrent modifications)
    - CEO decision protection (normal admins cannot override CEO decisions)
    """
    valid_actions = {"approve", "reject", "suspend", "reactivate", "request_info"}
    if action not in valid_actions:
        return Response({"detail": f"Invalid action: {action}"}, status=status.HTTP_400_BAD_REQUEST)

    reason = request.data.get("reason", "")

    if action in ("reject", "suspend") and not reason:
        return Response(
            {"detail": f"Reason is required for {action}."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        try:
            profile = DriverProfile.objects.select_for_update().select_related("user").get(user_id=user_id)
        except DriverProfile.DoesNotExist:
            return Response({"detail": "Courier not found."}, status=status.HTTP_404_NOT_FOUND)

        user = profile.user

        # CEO decision protection
        ceo_block = _check_ceo_protection(request, user, "courier")
        if ceo_block is not None:
            return ceo_block

        from deliveries.models import DriverDeliverySettings

        delivery_settings, _ = DriverDeliverySettings.objects.get_or_create(
            driver=user
        )
        courier_status = delivery_settings.courier_status

        # E-signature gate for couriers uses the COURIER agreement fields, which
        # are separate from the taxi driver agreement.
        if action == "approve" or (
            action == "reactivate" and courier_status == "rejected"
        ):
            signature_block = approval_signature_block(profile, "courier", request)
            if signature_block is not None:
                return Response(
                    {**signature_block, "detail": signature_block["error"]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Phase 12 — vehicle-type document requirement gate (same canonical
            # helper used by security.views.admin_courier_action, so both approval
            # screens enforce identical rules).
            from deliveries.courier_onboarding import get_courier_approval_blockers

            blockers = get_courier_approval_blockers(profile)
            if blockers["blocked"]:
                return Response(
                    {
                        "detail": "Courier requirements are incomplete. Cannot approve.",
                        "error": "Courier requirements are incomplete. Cannot approve.",
                        "reasons": blockers["reasons"],
                        "vehicle_type": blockers["vehicle_type"],
                        "vehicle_label": blockers["vehicle_label"],
                        "required_document_types": blockers["required_document_types"],
                        "missing_document_types": blockers["missing_document_types"],
                        "expired_document_types": blockers["expired_document_types"],
                        "signature_complete": blockers["signature_complete"],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Courier approval lives on DriverDeliverySettings.courier_status —
        # courier decisions must never grant, revoke or suspend the person's
        # driver approval (DriverProfile.status) or account access.
        if action == "approve":
            delivery_settings.courier_status = "approved"
            delivery_settings.save(update_fields=["courier_status"])
            profile.application_rejection_reason = ""
            profile.save(update_fields=["application_rejection_reason"])
        elif action == "reject":
            delivery_settings.courier_status = "rejected"
            delivery_settings.delivery_mode_enabled = False
            delivery_settings.save(
                update_fields=["courier_status", "delivery_mode_enabled"]
            )
            profile.application_rejection_reason = reason
            profile.save(update_fields=["application_rejection_reason"])
        elif action == "suspend":
            delivery_settings.is_suspended = True
            delivery_settings.suspension_reason = reason
            delivery_settings.delivery_mode_enabled = False
            delivery_settings.save(
                update_fields=[
                    "is_suspended",
                    "suspension_reason",
                    "delivery_mode_enabled",
                ]
            )
        elif action == "reactivate":
            delivery_settings.is_suspended = False
            delivery_settings.suspension_reason = ""
            update_fields = ["is_suspended", "suspension_reason"]
            if delivery_settings.courier_status == "rejected":
                delivery_settings.courier_status = "approved"
                update_fields.append("courier_status")
            delivery_settings.save(update_fields=update_fields)
        elif action == "request_info":
            delivery_settings.courier_status = "pending"
            delivery_settings.save(update_fields=["courier_status"])
            profile.application_rejection_reason = (
                reason or "Additional documents required."
            )
            profile.save(update_fields=["application_rejection_reason"])

        _log_action(request, user, "courier", action, reason)

    # Send notification outside the transaction
    try:
        from notifications.push import send_push_to_user
        send_push_to_user(
            user,
            f"Courier Account {action.replace('_', ' ').title()}",
            reason or f"Your courier application has been {action}d.",
            {"type": f"courier_{action}"},
            app_type="delivery",
        )
    except Exception:
        logger.exception("Failed to send notification to courier %s", user_id)

    return Response(
        {
            "detail": f"Courier {action}d successfully.",
            "status": delivery_settings.courier_status,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated, IsAdminUser])
def bulk_action(request, target_type):
    """Execute bulk actions on multiple applications.

    Each item is processed in its own transaction with select_for_update().
    CEO-protected items are skipped (counted as blocked, not failed).
    """
    ids = request.data.get("ids", [])
    action = request.data.get("action", "")
    reason = request.data.get("reason", "")

    if not ids or not action:
        return Response({"detail": "ids and action are required."}, status=status.HTTP_400_BAD_REQUEST)

    if action in ("reject", "suspend") and not reason:
        return Response({"detail": "Reason is required for bulk reject/suspend."}, status=status.HTTP_400_BAD_REQUEST)

    success = 0
    blocked = 0
    unsigned = 0

    for user_id in ids:
        try:
            with transaction.atomic():
                if target_type == "riders":
                    user = User.objects.select_for_update().get(id=user_id, user_type="rider")
                    # CEO protection check
                    if _check_ceo_protection(request, user, "rider") is not None:
                        blocked += 1
                        continue
                    if action == "approve":
                        user.rider_status = "approved"
                        user.rider_approval_source = "manual"
                        user.rider_rejection_reason = ""
                    elif action == "reject":
                        user.rider_status = "rejected"
                        user.rider_rejection_reason = reason
                    user.save()
                    _log_action(request, user, "rider", action, reason)
                    if action == "approve":
                        from authapp.rider_approval_sms import queue_rider_approval_sms

                        queue_rider_approval_sms(user.pk)
                else:
                    profile = DriverProfile.objects.select_for_update().select_related("user").get(user_id=user_id)
                    t_type = "courier" if target_type == "couriers" else "driver"
                    # CEO protection check
                    if _check_ceo_protection(request, profile.user, t_type) is not None:
                        blocked += 1
                        continue
                    if action == "approve":
                        # Unsigned profiles are counted as blocked and left untouched.
                        sig_kind = "courier" if target_type == "couriers" else "driver"
                        if approval_signature_block(profile, sig_kind, request) is not None:
                            unsigned += 1
                            continue
                        if target_type == "couriers":
                            from deliveries.models import DriverDeliverySettings

                            dsettings, _ = DriverDeliverySettings.objects.get_or_create(
                                driver=profile.user
                            )
                            dsettings.courier_status = "approved"
                            dsettings.save(update_fields=["courier_status"])
                        else:
                            profile.status = "approved"
                        profile.application_rejection_reason = ""
                    elif action == "reject":
                        if target_type == "couriers":
                            from deliveries.models import DriverDeliverySettings

                            dsettings, _ = DriverDeliverySettings.objects.get_or_create(
                                driver=profile.user
                            )
                            dsettings.courier_status = "rejected"
                            dsettings.delivery_mode_enabled = False
                            dsettings.save(
                                update_fields=["courier_status", "delivery_mode_enabled"]
                            )
                        else:
                            profile.status = "rejected"
                        profile.application_rejection_reason = reason
                    profile.save()
                    _log_action(request, profile.user, t_type, action, reason)
                success += 1
        except Exception:
            continue

    detail = f"Bulk {action} completed."
    if blocked > 0:
        detail += f" {blocked} item(s) skipped due to CEO decision protection."

    if unsigned > 0:
        detail += f" {unsigned} item(s) skipped: electronic signature incomplete."

    http_status = status.HTTP_200_OK
    if unsigned > 0 and success == 0 and blocked == 0 and unsigned == len(ids):
        # Nothing could be approved only because of missing signatures.
        http_status = status.HTTP_400_BAD_REQUEST

    return Response(
        {
            "detail": detail,
            "success_count": success,
            "blocked_count": blocked,
            "unsigned_count": unsigned,
            "total": len(ids),
        },
        status=http_status,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated, IsAdminUser])
def approval_history(request):
    """Audit log of all approval actions."""
    page = int(request.GET.get("page", 1))
    page_size = int(request.GET.get("page_size", 50))

    qs = ApprovalAction.objects.all()

    target_type = request.GET.get("target_type")
    if target_type:
        qs = qs.filter(target_type=target_type)

    action_filter = request.GET.get("action")
    if action_filter:
        qs = qs.filter(action=action_filter)

    total = qs.count()
    start = (page - 1) * page_size
    items = qs[start:start + page_size]

    results = [
        {
            "id": a.id,
            "admin_name": a.admin_name,
            "target_type": a.target_type,
            "target_user_id": a.target_user_id,
            "action": a.action,
            "reason": a.reason,
            "ip_address": a.ip_address,
            "is_ceo_override": a.is_ceo_override,
            "created_at": a.created_at.isoformat(),
        }
        for a in items
    ]

    return Response({
        "results": results,
        "count": total,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "page": page,
    })
