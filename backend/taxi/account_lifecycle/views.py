from django.contrib.auth import get_user_model
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from operations.admin_module_permissions import user_can_access_module

from .models import AccountAuditEvent, AccountRecord
from .services import (
    LifecycleError,
    account_domain,
    admin_can_access_domain,
    admin_can_manage_city,
    anonymize_account,
    deactivate_account,
    dependency_report,
    edit_account,
    is_ceo,
    permanently_delete_account,
    reactivate_account,
    remove_account,
    resolve_status,
    serialize_account,
    suspend_account,
)

User = get_user_model()


def _error(exc: LifecycleError):
    payload = {"error": exc.message, **exc.extra}
    return Response(payload, status=exc.status)


def _require_staff_module(request, domain):
    if not request.user.is_staff:
        return Response({"error": "Administrator access required."}, status=403)
    if not admin_can_access_domain(request.user, domain):
        return Response({"error": "You are not authorized for this department."}, status=403)
    return None


def _target_or_404(user_id):
    return get_object_or_404(User.objects.select_related("city"), pk=user_id)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def account_detail(request, user_id):
    target = _target_or_404(user_id)
    domain = account_domain(target)
    denied = _require_staff_module(request, domain)
    if denied:
        return denied
    if not admin_can_manage_city(request.user, target):
        return Response({"error": "This account is outside your assigned cities."}, status=403)
    payload = serialize_account(target, include_admin_notes=True)
    payload["dependencies"] = dependency_report(target)["items"]
    payload["can_remove"] = is_ceo(request.user)
    payload["can_permanently_delete"] = is_ceo(request.user)
    return Response(payload)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def account_history(request, user_id):
    target = _target_or_404(user_id)
    domain = account_domain(target)
    denied = _require_staff_module(request, domain)
    if denied:
        return denied
    if not admin_can_manage_city(request.user, target):
        return Response({"error": "This account is outside your assigned cities."}, status=403)
    events = AccountAuditEvent.objects.filter(user=target).select_related("actor")[:200]
    return Response(
        {
            "results": [
                {
                    "id": event.id,
                    "action": event.action,
                    "reason": event.reason,
                    "notes": event.notes,
                    "previous_status": event.previous_status,
                    "new_status": event.new_status,
                    "actor": (event.actor.get_full_name() or event.actor.email) if event.actor else "",
                    "created_at": event.created_at,
                }
                for event in events
            ]
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def account_archives(request, domain):
    if domain not in {"driver", "rider", "courier"}:
        return Response({"error": "Unknown archive."}, status=400)
    denied = _require_staff_module(request, domain)
    if denied:
        return denied
    records = AccountRecord.objects.filter(stored_status="removed", domain=domain).select_related(
        "user", "user__city", "removed_by"
    )
    name = (request.query_params.get("name") or "").strip()
    identification = (request.query_params.get("identification") or "").strip()
    phone = (request.query_params.get("phone") or "").strip()
    city = (request.query_params.get("city") or "").strip()
    status_filter = (request.query_params.get("status") or "").strip()
    reason = (request.query_params.get("reason") or "").strip()
    administrator = (request.query_params.get("administrator") or "").strip()
    removed_from = (request.query_params.get("removed_from") or "").strip()
    removed_to = (request.query_params.get("removed_to") or "").strip()
    if name:
        records = records.filter(Q(archive_name__icontains=name) | Q(user__first_name__icontains=name) | Q(user__last_name__icontains=name))
    if identification:
        records = records.filter(archive_identification__icontains=identification)
    if phone:
        records = records.filter(archive_phone__icontains=phone)
    if city:
        records = records.filter(archive_city__icontains=city)
    if status_filter and status_filter != "removed":
        records = records.none()
    if reason:
        records = records.filter(removal_reason__icontains=reason)
    if administrator:
        records = records.filter(
            Q(removed_by__email__icontains=administrator)
            | Q(removed_by__first_name__icontains=administrator)
            | Q(removed_by__last_name__icontains=administrator)
        )
    if removed_from:
        records = records.filter(removed_at__date__gte=removed_from)
    if removed_to:
        records = records.filter(removed_at__date__lte=removed_to)

    results = []
    for record in records.order_by("-removed_at"):
        if not admin_can_manage_city(request.user, record.user) and not is_ceo(request.user):
            continue
        results.append(serialize_account(record.user, include_admin_notes=True))
    return Response({"count": len(results), "results": results})


def _action_view(handler):
    @api_view(["POST", "PATCH"])
    @permission_classes([IsAuthenticated])
    def view(request, user_id):
        target = _target_or_404(user_id)
        try:
            return Response(handler(request, target))
        except LifecycleError as exc:
            return _error(exc)

    return view


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def suspend_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        payload = suspend_account(
            request,
            target,
            reason=request.data.get("reason", ""),
            notes=request.data.get("notes", ""),
            starts_at=request.data.get("starts_at") or request.data.get("start_date"),
            ends_at=request.data.get("ends_at") or request.data.get("end_date"),
        )
        return Response(payload)
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def reactivate_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        return Response(reactivate_account(request, target, reason=request.data.get("reason", "")))
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def deactivate_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        return Response(
            deactivate_account(
                request,
                target,
                reason=request.data.get("reason", ""),
                notes=request.data.get("notes", ""),
            )
        )
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def remove_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        return Response(
            remove_account(
                request,
                target,
                reason=request.data.get("reason", ""),
                notes=request.data.get("notes", ""),
            )
        )
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def delete_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        return Response(
            permanently_delete_account(
                request,
                target,
                reason=request.data.get("reason", ""),
                password=request.data.get("password", ""),
                confirmation=request.data.get("confirmation", ""),
            )
        )
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def anonymize_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        return Response(
            anonymize_account(
                request,
                target,
                reason=request.data.get("reason", ""),
                password=request.data.get("password", ""),
                confirmation=request.data.get("confirmation", ""),
            )
        )
    except LifecycleError as exc:
        return _error(exc)


@api_view(["PATCH", "POST"])
@permission_classes([IsAuthenticated])
def edit_view(request, user_id):
    target = _target_or_404(user_id)
    try:
        return Response(edit_account(request, target, request.data))
    except LifecycleError as exc:
        return _error(exc)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dependency_view(request, user_id):
    target = _target_or_404(user_id)
    domain = account_domain(target)
    denied = _require_staff_module(request, domain)
    if denied:
        return denied
    if not admin_can_manage_city(request.user, target):
        return Response({"error": "This account is outside your assigned cities."}, status=403)
    return Response(dependency_report(target))
