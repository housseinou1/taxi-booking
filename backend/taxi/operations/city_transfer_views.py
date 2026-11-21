"""Driver / courier operating city transfer requests — CEO approval required."""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from cities.models import City as RegistryCity
from deliveries.cities import normalize_city_name
from deliveries.models import DriverDeliverySettings
from operations.executive_permissions import IsCeoStaff, IsExecutiveStaff
from operations.city_transfer_models import OperatingCityTransferRequest
from security.services.audit_service import log_from_request

User = get_user_model()

KIND_DRIVER = OperatingCityTransferRequest.KIND_DRIVER
KIND_COURIER = OperatingCityTransferRequest.KIND_COURIER


def _serialize_transfer(req: OperatingCityTransferRequest) -> dict:
    u = req.user
    return {
        "id": req.id,
        "user_id": req.user_id,
        "user_email": u.email,
        "user_name": u.get_full_name() or u.email,
        "kind": req.kind,
        "initiation": getattr(req, "initiation", OperatingCityTransferRequest.INITIATION_APPLICANT),
        "from_city_id": req.from_city_id,
        "from_city_name": req.from_city.name if req.from_city_id else None,
        "to_city_id": req.to_city_id,
        "to_city_name": req.to_city.name if req.to_city_id else None,
        "reason": req.reason,
        "status": req.status,
        "ceo_notes": req.ceo_notes,
        "requested_at": req.requested_at,
        "decided_at": req.decided_at,
        "decided_by_id": req.decided_by_id,
    }


def _courier_authorized_cities(settings_obj) -> list[str]:
    """Authorized courier cities; compatible with older deliveries.cities helpers."""
    from deliveries import cities as delivery_cities

    effective = getattr(delivery_cities, "effective_delivery_cities", None)
    if callable(effective):
        return list(effective(settings_obj) or [])
    return list(
        delivery_cities.normalize_delivery_cities(
            getattr(settings_obj, "delivery_cities", None) or []
        )
        or []
    )


def _authorized_working_city_name(user) -> str | None:
    """Current assignment city: delivery_cities for couriers, registry city for drivers."""
    settings_obj = DriverDeliverySettings.objects.filter(driver=user).first()
    if settings_obj is not None:
        cities = _courier_authorized_cities(settings_obj)
        if cities:
            return cities[0]
    if user.city_id:
        return user.city.name
    return None


def _apply_authorized_city(*, user, to_city, kind: str, action_type: str) -> None:
    """
    Update authorized working-city records.

    - transfer: always moves registry city; syncs courier delivery_cities.
    - correction: fixes courier delivery_cities; updates registry city only for drivers
      (courier registration city is preserved unless already matching the correction target).
    """
    canon = normalize_city_name(to_city.name) or to_city.name

    if kind == KIND_COURIER:
        settings_obj, _ = DriverDeliverySettings.objects.get_or_create(driver=user)
        settings_obj.delivery_cities = [canon]
        settings_obj.save(update_fields=["delivery_cities"])
        if action_type == "transfer":
            user.city = to_city
            user.save(update_fields=["city"])
        return

    # Drivers: authorized working city is the registry city.
    user.city = to_city
    user.save(update_fields=["city"])


def _is_courier_account(user) -> bool:
    return DriverDeliverySettings.objects.filter(driver_id=user.id).exists()


def _ceo_staff_queryset():
    from django.db.models import Q

    return (
        User.objects.filter(is_active=True, is_staff=True)
        .filter(Q(is_superuser=True) | Q(groups__name__in=["CEO", "Super Admin"]))
        .distinct()
    )


def _notify_ceo_staff(*, title: str, body: str):
    """Best-effort inbox notification for CEO / Super Admin accounts."""
    try:
        from notifications.push import save_notification_history

        for ceo in _ceo_staff_queryset().iterator():
            save_notification_history(
                ceo,
                title,
                body,
                "operating_city_transfer",
            )
    except Exception:
        # Transfer request must succeed even if notification delivery fails.
        pass


def _notify_user(user, *, title: str, body: str, notification_type: str):
    try:
        from notifications.push import save_notification_history

        save_notification_history(user, title, body, notification_type)
    except Exception:
        pass


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def request_operating_city_transfer(request):
    """Applicant submits a pending transfer (does not change city until CEO approves)."""
    to_id = request.data.get("to_city_id") or request.data.get("city_id")
    reason = str(request.data.get("reason", "") or "").strip()
    try:
        to_id = int(to_id)
    except (TypeError, ValueError):
        return Response({"detail": "to_city_id is required (integer)."}, status=status.HTTP_400_BAD_REQUEST)

    if len(reason) < 5:
        return Response(
            {"detail": "A reason for the city change is required (5+ characters)."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user = request.user
    if user.is_staff:
        return Response(
            {"detail": "Staff accounts must use internal tooling, not self-service transfer."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    to_city = RegistryCity.objects.filter(pk=to_id).first()
    if to_city is None:
        return Response({"detail": "Target city not found."}, status=status.HTTP_404_NOT_FOUND)
    from cities.operating_catalog import is_approved_operating_city_name

    if not is_approved_operating_city_name(to_city.name):
        return Response(
            {
                "detail": (
                    "Working city must be one of Mauritania’s principal regional cities. "
                    "Smaller towns remain in the registry but cannot be selected."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not to_city.is_active:
        return Response({"detail": "Target city is not active for registration."}, status=status.HTTP_400_BAD_REQUEST)

    kind = KIND_COURIER if _is_courier_account(user) else KIND_DRIVER
    if kind == KIND_DRIVER and getattr(user, "user_type", "") != "driver":
        return Response(
            {"detail": "Only driver accounts may request driver city transfers."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if user.city_id == to_id:
        return Response({"detail": "You are already registered in this city."}, status=status.HTTP_400_BAD_REQUEST)

    pending = OperatingCityTransferRequest.objects.filter(
        user=user,
        status=OperatingCityTransferRequest.STATUS_PENDING,
    ).exists()
    if pending:
        return Response(
            {"detail": "You already have a pending city transfer request."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    req = OperatingCityTransferRequest.objects.create(
        user=user,
        kind=kind,
        from_city=user.city,
        to_city=to_city,
        reason=reason,
        status=OperatingCityTransferRequest.STATUS_PENDING,
    )
    log_from_request(
        request,
        action="create",
        entity_type=kind,
        entity_id=user.id,
        summary=f"Submitted {kind} city transfer request → {to_city.name}",
        details={"transfer_request_id": req.id},
    )
    from_name = user.city.name if user.city_id else "N/A"
    _notify_ceo_staff(
        title="Courier city transfer request" if kind == KIND_COURIER else "Driver city transfer request",
        body=(
            f"{user.get_full_name() or user.email} (ID {user.id}) requested "
            f"{from_name} → {to_city.name}. Reason: {reason}"
        ),
    )
    return Response(_serialize_transfer(req), status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsExecutiveStaff])
def list_operating_city_transfers(request):
    status_filter = (request.query_params.get("status") or "").strip()
    qs = OperatingCityTransferRequest.objects.select_related(
        "user", "from_city", "to_city", "decided_by"
    ).order_by("-requested_at")
    if status_filter:
        qs = qs.filter(status=status_filter)
    return Response({"results": [_serialize_transfer(r) for r in qs[:500]]})


@api_view(["POST"])
@permission_classes([IsCeoStaff])
def decide_operating_city_transfer(request, request_id: int):
    action = (request.data.get("action") or "").strip().lower()
    notes = str(request.data.get("notes") or "").strip()

    if action not in {"approve", "reject"}:
        return Response({"detail": 'action must be "approve" or "reject".'}, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        tr = (
            OperatingCityTransferRequest.objects.select_for_update()
            .select_related("user", "to_city", "from_city")
            .filter(pk=request_id)
            .first()
        )
        if tr is None:
            return Response({"detail": "Request not found."}, status=status.HTTP_404_NOT_FOUND)
        if tr.status != OperatingCityTransferRequest.STATUS_PENDING:
            return Response({"detail": "Request is no longer pending."}, status=status.HTTP_400_BAD_REQUEST)

        if action == "reject":
            if len(notes) < 5:
                return Response(
                    {"detail": "A rejection reason is required (5+ characters)."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            tr.status = OperatingCityTransferRequest.STATUS_REJECTED
            tr.ceo_notes = notes
            tr.decided_at = timezone.now()
            tr.decided_by = request.user
            tr.save(update_fields=["status", "ceo_notes", "decided_at", "decided_by"])
            log_from_request(
                request,
                action="reject",
                entity_type=tr.kind,
                entity_id=tr.user_id,
                summary=f"Rejected {tr.kind} city transfer for user {tr.user_id}",
                details={"transfer_request_id": tr.id},
            )
            _notify_user(
                tr.user,
                title="City transfer rejected",
                body=(
                    f"Your request to work in {tr.to_city.name if tr.to_city_id else 'the requested city'} "
                    f"was rejected. Reason: {notes}"
                ),
                notification_type="operating_city_transfer_rejected",
            )
            return Response(_serialize_transfer(tr))

        # Approve: move registry city; sync delivery service cities for couriers.
        u = User.objects.select_for_update().get(pk=tr.user_id)
        _apply_authorized_city(
            user=u,
            to_city=tr.to_city,
            kind=tr.kind,
            action_type="transfer",
        )

        tr.status = OperatingCityTransferRequest.STATUS_APPROVED
        tr.ceo_notes = notes
        tr.decided_at = timezone.now()
        tr.decided_by = request.user
        tr.save(update_fields=["status", "ceo_notes", "decided_at", "decided_by"])

        log_from_request(
            request,
            action="approve",
            entity_type=tr.kind,
            entity_id=tr.user_id,
            summary=f"Approved {tr.kind} city transfer for user {tr.user_id} → {tr.to_city.name}",
            details={"transfer_request_id": tr.id},
        )
        previous = tr.from_city.name if tr.from_city_id else "N/A"
        _notify_user(
            tr.user,
            title="City transfer approved",
            body=(
                f"Your authorized working city changed from {previous} to {tr.to_city.name}. "
                "New assignments will use this city."
            ),
            notification_type="operating_city_transfer_approved",
        )

    return Response(_serialize_transfer(tr))


@api_view(["POST"])
@permission_classes([IsCeoStaff])
def admin_change_operating_city(request):
    """
    CEO-initiated working-city change for a driver or courier.

    action_type:
      - correction: fix incorrect authorized city (e.g. leftover default delivery city)
      - transfer: authorized relocation to another working city
    """
    action_type = str(request.data.get("action_type") or "").strip().lower()
    reason = str(request.data.get("reason") or "").strip()
    confirm = request.data.get("confirm")
    user_id = request.data.get("user_id")
    to_id = request.data.get("to_city_id") or request.data.get("city_id")

    if action_type not in {"correction", "transfer"}:
        return Response(
            {"detail": 'action_type must be "correction" or "transfer".'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if confirm is not True and str(confirm).lower() not in {"1", "true", "yes"}:
        return Response(
            {"detail": "Confirmation is required (confirm=true)."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if len(reason) < 5:
        return Response(
            {"detail": "A written reason is required (5+ characters)."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        user_id = int(user_id)
        to_id = int(to_id)
    except (TypeError, ValueError):
        return Response(
            {"detail": "user_id and to_city_id are required integers."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    to_city = RegistryCity.objects.filter(pk=to_id, is_active=True).first()
    if to_city is None:
        return Response(
            {"detail": "Target city not found or not active."},
            status=status.HTTP_404_NOT_FOUND,
        )
    from cities.operating_catalog import is_approved_operating_city_name

    if not is_approved_operating_city_name(to_city.name):
        return Response(
            {
                "detail": (
                    "Working city must be one of Mauritania’s principal regional cities. "
                    "Smaller towns remain in the registry but cannot be selected."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        user = User.objects.select_for_update().filter(pk=user_id).first()
        if user is None:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        if user.is_staff:
            return Response(
                {"detail": "Staff accounts cannot receive operating-city changes."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        kind = KIND_COURIER if _is_courier_account(user) else KIND_DRIVER
        if kind == KIND_DRIVER and getattr(user, "user_type", "") != "driver":
            return Response(
                {"detail": "Target user is not a driver or courier."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        previous_name = _authorized_working_city_name(user)
        registered_name = user.city.name if user.city_id else None
        target_name = normalize_city_name(to_city.name) or to_city.name

        if action_type == "transfer":
            if previous_name and normalize_city_name(previous_name) == normalize_city_name(target_name):
                return Response(
                    {
                        "detail": (
                            "New working city must differ from the current authorized city "
                            "for a transfer. Use administrative correction to repair a mismatched record."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            # Correction may target the registered city even when it matches the intended fix.
            # Block only true no-ops (authorized already equals target).
            if previous_name and normalize_city_name(previous_name) == normalize_city_name(target_name):
                if kind == KIND_COURIER:
                    settings_obj = DriverDeliverySettings.objects.filter(driver=user).first()
                    stored = list(settings_obj.delivery_cities) if settings_obj else []
                    from deliveries.cities import normalize_delivery_cities

                    stored_norm = normalize_delivery_cities(stored)
                    if stored_norm == [target_name]:
                        return Response(
                            {"detail": "Authorized working city already matches the selected city."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                else:
                    return Response(
                        {"detail": "Authorized working city already matches the selected city."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

        initiation = (
            OperatingCityTransferRequest.INITIATION_ADMIN_CORRECTION
            if action_type == "correction"
            else OperatingCityTransferRequest.INITIATION_ADMIN_TRANSFER
        )

        from_city = None
        if previous_name:
            # Resolve from_city from the actual authorized city assignment.
            # For couriers this is the delivery_cities value; for drivers it's the registry city.
            # Do NOT fall back to user.city as that would create inaccurate audit records.
            normalized = normalize_city_name(previous_name)
            if normalized:
                # Look up by normalized name in the registry
                from_city = RegistryCity.objects.filter(
                    name__iexact=normalized
                ).order_by("id").first()
            
            # If still not found, try exact match against previous_name
            if from_city is None:
                from_city = RegistryCity.objects.filter(
                    name__iexact=previous_name
                ).order_by("id").first()
            
            # If still cannot resolve, from_city remains None — this is intentional.
            # The caller must check for None and return a 400/409 response rather than
            # fabricating a fallback value like user.city.
        # NOTE: No fallback to user.city here — that would misrepresent the audit trail.

        # If from_city could not be resolved, return a controlled error rather than
        # proceeding with a fabricated fallback value.
        if from_city is None:
            return Response(
                {
                    "detail": (
                        f"Cannot resolve current authorized working city '{previous_name}'. "
                        "Transfer request cannot be created without a valid from_city."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Supersede any open applicant requests so a later CEO approval cannot
        # overwrite this administrative change with an outdated destination.
        pending_qs = OperatingCityTransferRequest.objects.select_for_update().filter(
            user=user,
            status=OperatingCityTransferRequest.STATUS_PENDING,
        )
        cancelled_ids = list(pending_qs.values_list("id", flat=True))
        cancelled_count = 0
        if cancelled_ids:
            cancelled_count = pending_qs.update(
                status=OperatingCityTransferRequest.STATUS_CANCELLED,
                decided_at=timezone.now(),
                decided_by=request.user,
                ceo_notes=(
                    f"Automatically cancelled: superseded by CEO administrative "
                    f"{action_type} to {to_city.name}."
                ),
            )

        _apply_authorized_city(
            user=user,
            to_city=to_city,
            kind=kind,
            action_type=action_type,
        )
        user.refresh_from_db()

        record = OperatingCityTransferRequest.objects.create(
            user=user,
            kind=kind,
            initiation=initiation,
            from_city=from_city,
            to_city=to_city,
            reason=reason,
            status=OperatingCityTransferRequest.STATUS_APPROVED,
            ceo_notes=f"CEO {action_type}: {reason}",
            decided_at=timezone.now(),
            decided_by=request.user,
        )

        log_from_request(
            request,
            action=f"admin_{action_type}",
            entity_type=kind,
            entity_id=user.id,
            summary=(
                f"CEO {action_type} for {kind} user {user.id}: "
                f"{previous_name or 'N/A'} → {to_city.name}"
                + (f" (superseded {cancelled_count} pending request(s))" if cancelled_count else "")
            ),
            details={"transfer_request_id": record.id},
        )

        if action_type == "correction":
            title = "Working city corrected"
            body = (
                f"Your authorized working city was corrected from {previous_name or 'N/A'} "
                f"to {to_city.name}. Reason: {reason}"
            )
            ntype = "operating_city_admin_correction"
        else:
            title = "Working city changed"
            body = (
                f"Your authorized working city changed from {previous_name or 'N/A'} "
                f"to {to_city.name}. Reason: {reason}"
            )
            ntype = "operating_city_admin_transfer"
        _notify_user(user, title=title, body=body, notification_type=ntype)
        if cancelled_count:
            _notify_user(
                user,
                title="City transfer request cancelled",
                body=(
                    f"Your pending city transfer request was cancelled because a CEO "
                    f"administrative {action_type} set your working city to {to_city.name}."
                ),
                notification_type="operating_city_transfer_cancelled",
            )

    return Response(
        {
            "message": f"Working city {action_type} applied.",
            "previous_authorized_city": previous_name,
            "registered_city": registered_name,
            "new_authorized_city": to_city.name,
            "action_type": action_type,
            "transfer": _serialize_transfer(record),
            "pending_requests_cancelled": cancelled_count,
            "cancelled_pending_request_ids": cancelled_ids,
        },
        status=status.HTTP_200_OK,
    )
