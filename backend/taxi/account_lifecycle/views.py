from django.contrib.auth import get_user_model
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from operations.admin_module_permissions import user_can_access_module

from .models import AccountAuditEvent, AccountRecord, RegistrationArchive
from .services import (
    LifecycleError,
    _registration_dependency_check,
    account_domain,
    admin_can_access_domain,
    admin_can_manage_city,
    anonymize_account,
    archive_pending_registrations,
    archive_registration,
    deactivate_account,
    dependency_report,
    edit_account,
    is_ceo,
    list_registration_archives,
    permanently_delete_account,
    permanently_delete_registration,
    reactivate_account,
    remove_account,
    resolve_status,
    restore_registration,
    serialize_account,
    serialize_registration_archive,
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


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def registration_archives(request, domain):
    """List archived pending registrations for a domain (driver/rider/courier).

    Query params: search (name/email/phone), city, reason, administrator,
    archived_from, archived_to (dates), state (archived|restored|deleted),
    all=1 to include restored/deleted rows (default lists active archives).
    """
    if domain not in {"driver", "rider", "courier"}:
        return Response({"error": "Unknown archive category."}, status=400)
    denied = _require_staff_module(request, domain)
    if denied:
        return denied
    show_all = str(request.query_params.get("all") or "") in {"1", "true", "yes"}
    qs = list_registration_archives(domain, active_only=not show_all, params=request.query_params)
    results = [
        serialize_registration_archive(a)
        for a in qs
        if admin_can_manage_city(request.user, a.user) or is_ceo(request.user)
    ]
    return Response({
        "count": len(results),
        "results": results,
        "summary": _archives_summary(request.user, domain),
    })


def _archives_summary(user, domain):
    """Compact archive statistics and filter-option sources for one domain.

    Counts honour the same city-scope rule as the listing itself: a scoped
    administrator sees numbers for the archives they may manage, the CEO sees
    the domain-wide totals.
    """
    all_qs = RegistrationArchive.objects.filter(domain=domain).select_related(
        "user", "user__city", "archived_by"
    )
    visible = [
        a for a in all_qs
        if admin_can_manage_city(user, a.user) or is_ceo(user)
    ]
    active = [a for a in visible if a.restored_at is None and a.deleted_at is None]
    cities = sorted({
        (a.snapshot or {}).get("city") or getattr(getattr(a.user, "city", None), "name", "") or ""
        for a in active
    } - {""})
    administrators = sorted({
        a.archived_by.get_full_name() or a.archived_by.email
        for a in active if a.archived_by
    })
    previous_statuses = sorted({a.previous_status for a in active if a.previous_status})
    return {
        "total": len(visible),
        "restorable": len(active),
        "deletion_eligible": sum(
            1 for a in active
            if _registration_dependency_check(a.user, a.domain) is None
        ),
        "cities": cities,
        "administrators": administrators,
        "previous_statuses": previous_statuses,
    }


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def archive_registration_view(request, user_id):
    target = _target_or_404(user_id)
    domain = (request.data.get("domain") or "").strip()
    try:
        return Response(archive_registration(
            request, target, domain,
            reason=request.data.get("reason", ""),
            notes=request.data.get("notes", ""),
        ))
    except LifecycleError as exc:
        return _error(exc)


def _archive_or_404(request, archive_id):
    archive = get_object_or_404(
        RegistrationArchive.objects.select_related("user", "user__city"),
        pk=archive_id,
    )
    denied = _require_staff_module(request, archive.domain)
    if denied:
        return archive, denied
    return archive, None


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def restore_registration_view(request, archive_id):
    archive, denied = _archive_or_404(request, archive_id)
    if denied:
        return denied
    try:
        return Response(restore_registration(
            request, archive, reason=request.data.get("reason", "")
        ))
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def delete_registration_view(request, archive_id):
    archive, denied = _archive_or_404(request, archive_id)
    if denied:
        return denied
    try:
        return Response(permanently_delete_registration(
            request, archive,
            reason=request.data.get("reason", ""),
            password=request.data.get("password", ""),
            confirmation=request.data.get("confirmation", ""),
        ))
    except LifecycleError as exc:
        return _error(exc)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def bulk_archive_registrations(request, domain):
    try:
        return Response(archive_pending_registrations(
            request, domain,
            reason=request.data.get("reason", ""),
            notes=request.data.get("notes", ""),
            user_ids=request.data.get("user_ids"),
        ))
    except LifecycleError as exc:
        return _error(exc)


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
