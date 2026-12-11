import csv
import io

import qrcode
import qrcode.image.svg
from django.http import HttpResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from ambassadors.models import AmbassadorReferral, AmbassadorWithdrawal
from ambassadors.services import (
    AmbassadorError,
    admin_summary,
    approve_withdrawal,
    attribute_referral,
    dashboard,
    get_settings,
    mru,
    process_withdrawal,
    record_withdrawal_result,
    reject_withdrawal,
    request_withdrawal,
    review_referral,
)


def _qr_svg(text):
    image = qrcode.make(text, image_factory=qrcode.image.svg.SvgImage, box_size=8, border=2)
    buffer = io.BytesIO()
    image.save(buffer)
    return buffer.getvalue().decode("utf-8")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me(request):
    data = dashboard(request.user)
    data["qr_svg"] = {
        app: _qr_svg(link) for app, link in data["links"].items()
    }
    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def attribute(request):
    code = request.data.get("code") or request.data.get("referral_code")
    device_id = str(request.META.get("HTTP_X_DEVICE_ID") or "")[:128]
    app_type = str(request.META.get("HTTP_X_APP_TYPE") or request.data.get("app") or "")
    try:
        referral = attribute_referral(
            request.user, code, app_type=app_type, device_id=device_id
        )
    except AmbassadorError as exc:
        return Response({"detail": str(exc), "code": exc.code}, status=400)
    return Response({"status": referral.status if referral else "ignored", "category": getattr(referral, "category", "")})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def withdraw(request):
    try:
        item = request_withdrawal(
            request.user,
            request.data.get("method"),
            request.data.get("destination"),
            request.data.get("amount"),
            str(request.data.get("idempotency_key") or ""),
        )
    except AmbassadorError as exc:
        return Response({"detail": str(exc), "code": exc.code}, status=400)
    except Exception:
        return Response({"detail": "Amount is not valid.", "code": "amount"}, status=400)
    return Response({
        "id": item.id,
        "status": item.status,
        "amount_mru": str(item.amount_mru),
        "method": item.method,
        "currency": "MRU",
    })


@api_view(["GET"])
@permission_classes([AllowAny])
def resolve_code(request, code):
    from ambassadors.models import AmbassadorIdentity
    from ambassadors.services import referral_link

    identity = AmbassadorIdentity.objects.filter(code=str(code).upper()).first()
    if not identity or not get_settings().enabled:
        return Response({"detail": "Referral code was not found."}, status=404)
    return Response({
        "code": identity.code,
        "links": {
            "rider": referral_link(identity.code, "rider"),
            "driver": referral_link(identity.code, "driver"),
            "delivery": referral_link(identity.code, "delivery"),
        },
    })


@api_view(["GET"])
@permission_classes([IsAdminUser])
def summary(request):
    return Response(admin_summary())


@api_view(["GET"])
@permission_classes([IsAdminUser])
def referrals(request):
    status_filter = request.GET.get("status")
    rows = AmbassadorReferral.objects.select_related("referrer", "referee").order_by("-id")
    if status_filter:
        rows = rows.filter(status=status_filter)
    if request.GET.get("suspicious") == "1":
        rows = rows.filter(suspicious=True)
    payload = [
        {
            "id": row.id,
            "referrer": row.referrer.email,
            "referee": row.referee.email,
            "category": row.category,
            "status": row.status,
            "city": row.city,
            "points": row.points_awarded,
            "suspicious": row.suspicious,
            "reason": row.suspicious_reason,
            "source": row.qualifying_source,
        }
        for row in rows[:200]
    ]
    return Response(payload)


def _referral_payload(row):
    return {"id": row.id, "status": row.status, "points": row.points_awarded, "suspicious": row.suspicious}


@api_view(["POST"])
@permission_classes([IsAdminUser])
def reject_referral(request, referral_id):
    try:
        row = review_referral(
            request.user,
            referral_id,
            "reject",
            request.data.get("reason") or "Rejected after investigation",
        )
    except AmbassadorError as exc:
        return Response({"detail": str(exc), "code": exc.code}, status=400)
    return Response(_referral_payload(row))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def review(request, referral_id):
    try:
        row = review_referral(
            request.user,
            referral_id,
            request.data.get("action"),
            request.data.get("reason"),
        )
    except AmbassadorError as exc:
        return Response({"detail": str(exc), "code": exc.code}, status=400)
    return Response(_referral_payload(row))


def _withdrawal_payload(item):
    return {
        "id": item.id,
        "user": item.user.email,
        "method": item.method,
        "amount_mru": mru(item.amount_mru),
        "status": item.status,
        "destination": item.destination,
        "provider_reference": item.provider_reference,
        "transaction_reference": item.transaction_reference,
        "provider_mode": item.provider_mode,
        "failure_reason": item.failure_reason,
        "currency": "MRU",
    }


@api_view(["GET"])
@permission_classes([IsAdminUser])
def withdrawal_list(request):
    rows = AmbassadorWithdrawal.objects.select_related("user").order_by("-id")[:200]
    return Response([_withdrawal_payload(item) for item in rows])


def _payout_action(request, withdrawal_id, func):
    try:
        item = func()
    except AmbassadorError as exc:
        return Response({"detail": str(exc), "code": exc.code}, status=400)
    return Response(_withdrawal_payload(item))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def approve_payout(request, withdrawal_id):
    return _payout_action(
        request,
        withdrawal_id,
        lambda: approve_withdrawal(request.user, withdrawal_id, request.data.get("reason") or ""),
    )


@api_view(["POST"])
@permission_classes([IsAdminUser])
def reject_payout(request, withdrawal_id):
    return _payout_action(
        request,
        withdrawal_id,
        lambda: reject_withdrawal(request.user, withdrawal_id, request.data.get("reason")),
    )


@api_view(["POST"])
@permission_classes([IsAdminUser])
def process_payout(request, withdrawal_id):
    return _payout_action(request, withdrawal_id, lambda: process_withdrawal(request.user, withdrawal_id))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def record_payout(request, withdrawal_id):
    return _payout_action(
        request,
        withdrawal_id,
        lambda: record_withdrawal_result(
            request.user,
            withdrawal_id,
            request.data.get("outcome"),
            request.data.get("transaction_reference"),
            request.data.get("reason") or "",
        ),
    )


@api_view(["POST"])
@permission_classes([IsAdminUser])
def update_settings(request):
    row = get_settings()
    allowed = [
        "enabled",
        "driver_points",
        "rider_points",
        "courier_points",
        "driver_reward_mru",
        "rider_reward_mru",
        "courier_reward_mru",
        "point_threshold",
        "monthly_budget_alert_mru",
    ]
    for field in allowed:
        if field in request.data:
            setattr(row, field, request.data.get(field))
    row.save()
    return Response(admin_summary())


@api_view(["GET"])
@permission_classes([IsAdminUser])
def export_csv(request):
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["id", "referrer", "referee", "category", "status", "city", "points", "suspicious", "source"])
    for row in AmbassadorReferral.objects.select_related("referrer", "referee").order_by("id"):
        writer.writerow([
            row.id, row.referrer.email, row.referee.email, row.category, row.status,
            row.city, row.points_awarded, row.suspicious, row.qualifying_source,
        ])
    response = HttpResponse(buffer.getvalue(), content_type="text/csv")
    response["Content-Disposition"] = "attachment; filename=yala-ambassador-referrals.csv"
    return response
