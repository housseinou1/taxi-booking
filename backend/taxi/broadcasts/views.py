"""Broadcast & Notifications Center API views."""
import logging

from django.conf import settings
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from security.services.audit_service import log_from_request

from .audience import RECIPIENT_GROUPS, group_breakdown
from .dispatch import refresh_read_states
from .models import (
    Broadcast,
    BroadcastCategory,
    BroadcastPriority,
    BroadcastRecipient,
    BroadcastStatus,
    BroadcastTemplate,
    RecipientStatus,
)
from .permissions import (
    CanManageBroadcasts,
    CanViewBroadcasts,
    can_manage_broadcasts,
    can_send_broadcasts,
    can_send_emergency,
    can_view_broadcasts,
)
from .serializers import (
    BroadcastRecipientSerializer,
    BroadcastSerializer,
    BroadcastTemplateSerializer,
)

logger = logging.getLogger(__name__)

TZ = "Africa/Nouakchott"

VALID_CATEGORIES = {c.value for c in BroadcastCategory}
VALID_PRIORITIES = {p.value for p in BroadcastPriority}
VALID_CHANNELS = {"push", "in_app", "email", "sms"}
VALID_PLATFORMS = {"android", "ios"}
VALID_APPS = {"rider", "driver", "delivery"}


def _list(value):
    return value if isinstance(value, list) else []


def _apply_payload(broadcast: Broadcast, data: dict) -> Broadcast:
    for field in (
        "title_en", "title_fr", "title_ar",
        "body_en", "body_fr", "body_ar",
        "action_label", "action_url",
        "target_app_for_update", "announced_version",
    ):
        if field in data:
            setattr(broadcast, field, data[field] or "")
    if "category" in data and data["category"] in VALID_CATEGORIES:
        broadcast.category = data["category"]
    if "priority" in data and data["priority"] in VALID_PRIORITIES:
        broadcast.priority = data["priority"]
    for field, allowed in (
        ("recipient_groups", set(RECIPIENT_GROUPS)),
        ("channels", VALID_CHANNELS),
        ("target_platforms", VALID_PLATFORMS),
        ("target_apps", VALID_APPS),
    ):
        if field in data:
            setattr(broadcast, field, [v for v in _list(data[field]) if v in allowed])
    if "cities" in data:
        broadcast.cities = [str(v) for v in _list(data["cities"])]
    if "target_app_versions" in data:
        broadcast.target_app_versions = [str(v) for v in _list(data["target_app_versions"])]
    if "scheduled_at" in data:
        broadcast.scheduled_at = data["scheduled_at"] or None
    if "expires_at" in data:
        broadcast.expires_at = data["expires_at"] or None
    if "is_test" in data:
        broadcast.is_test = bool(data["is_test"])
    if "sms_approved" in data:
        broadcast.sms_approved = bool(data["sms_approved"])
    return broadcast


def _set_manual_recipients(broadcast: Broadcast, user_ids: list) -> None:
    from .models import BroadcastRecipientGroup

    from django.contrib.auth import get_user_model

    User = get_user_model()
    valid_ids = set(User.objects.filter(id__in=user_ids, is_active=True).values_list("id", flat=True))
    broadcast.manual_recipients.all().delete()
    BroadcastRecipientGroup.objects.bulk_create(
        [BroadcastRecipientGroup(broadcast=broadcast, user_id=uid) for uid in valid_ids]
    )


@api_view(["GET"])
@permission_classes([CanViewBroadcasts])
def lookups_view(request):
    """Everything the composer needs: groups, categories, cities, channels,
    declared app versions and caller capabilities."""
    from cities.operating_catalog import APPROVED_OPERATING_CITIES

    # The recipient filter offers exactly the CEO-approved operational
    # locations (wilaya capitals + Toulel), not arbitrary City rows.
    cities = [spec["name"] for spec in APPROVED_OPERATING_CITIES]
    latest_versions = getattr(settings, "YALA_APP_LATEST_VERSIONS", {}) or {}
    return Response(
        {
            "groups": [{"key": k, "label": v} for k, v in RECIPIENT_GROUPS.items()],
            "categories": [{"key": c.value, "label": c.label} for c in BroadcastCategory],
            "priorities": [{"key": p.value, "label": p.label} for p in BroadcastPriority],
            "channels": [{"key": ch} for ch in ("push", "in_app", "email", "sms")],
            "platforms": ["android", "ios"],
            "apps": ["rider", "driver", "delivery"],
            "cities": cities,
            "latest_app_versions": latest_versions,
            "timezone": TZ,
            "capabilities": {
                "can_manage": can_manage_broadcasts(request.user),
                "can_send": can_send_broadcasts(request.user),
                "can_emergency": can_send_emergency(request.user),
            },
        }
    )


@api_view(["GET"])
@permission_classes([CanViewBroadcasts])
def dashboard_view(request):
    qs = Broadcast.objects.all()
    recipient_totals = BroadcastRecipient.objects.aggregate(
        total=Count("id"),
        submitted=Count("id", filter=Q(status=RecipientStatus.SUBMITTED)),
        failed=Count("id", filter=Q(status=RecipientStatus.FAILED)),
        read=Count("id", filter=Q(read_at__isnull=False)),
    )
    return Response(
        {
            "totals": {
                "broadcasts": qs.count(),
                "scheduled": qs.filter(status=BroadcastStatus.SCHEDULED).count(),
                "sent": qs.filter(status=BroadcastStatus.SENT).count(),
                "drafts": qs.filter(status=BroadcastStatus.DRAFT).count(),
                "recipients_targeted": recipient_totals["total"],
                "submitted": recipient_totals["submitted"],
                "failed": recipient_totals["failed"],
                "read": recipient_totals["read"],
            },
            "by_category": list(qs.values("category").annotate(count=Count("id")).order_by("-count")),
            "recent": BroadcastSerializer(qs[:10], many=True).data,
        }
    )


@api_view(["GET", "POST"])
@permission_classes([CanViewBroadcasts])
def broadcasts_view(request):
    if request.method == "GET":
        qs = Broadcast.objects.all()
        cat = request.query_params.get("category")
        st = request.query_params.get("status")
        if cat in VALID_CATEGORIES:
            qs = qs.filter(category=cat)
        if st:
            qs = qs.filter(status=st)
        return Response(BroadcastSerializer(qs[:300], many=True).data)

    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized to create broadcasts."}, status=403)
    data = request.data or {}
    category = data.get("category") or BroadcastCategory.GENERAL
    if category == BroadcastCategory.EMERGENCY and not can_send_emergency(request.user):
        return Response({"detail": "Emergency alerts require CEO authorization."}, status=403)
    if not (data.get("title_en") or data.get("title_fr") or data.get("title_ar")):
        return Response({"detail": "A title is required."}, status=400)

    import uuid

    broadcast = Broadcast.objects.create(
        reference=f"tmp-{uuid.uuid4().hex[:24]}",
        category=category if category in VALID_CATEGORIES else BroadcastCategory.GENERAL,
        created_by=request.user,
    )
    _apply_payload(broadcast, data)
    broadcast.reference = f"BC-{broadcast.created_at.year}-{broadcast.pk:06d}"
    if not broadcast.channels:
        broadcast.channels = ["push", "in_app"]
    if not broadcast.expires_at:
        broadcast.expires_at = timezone.now() + timezone.timedelta(hours=72)
    broadcast.save()
    if _list(data.get("user_ids")):
        _set_manual_recipients(broadcast, data["user_ids"])
    log_from_request(
        request,
        action="admin_action",
        entity_type="system",
        entity_id=broadcast.pk,
        summary=f"Broadcast {broadcast.reference} created ({broadcast.category})",
        details={"module": "broadcasts", "event": "broadcast.created", "reference": broadcast.reference},
    )
    return Response(BroadcastSerializer(broadcast).data, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([CanViewBroadcasts])
def broadcast_detail_view(request, pk: int):
    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)

    if request.method == "GET":
        refresh_read_states(broadcast)
        return Response(BroadcastSerializer(broadcast).data)

    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    if not broadcast.is_editable:
        return Response({"detail": "Only draft or scheduled broadcasts can be modified."}, status=409)

    if request.method == "DELETE":
        log_from_request(
            request,
            action="admin_action",
            entity_type="system",
            entity_id=broadcast.pk,
            summary=f"Broadcast {broadcast.reference} deleted ({broadcast.status})",
            details={"module": "broadcasts", "event": "broadcast.deleted", "reference": broadcast.reference},
        )
        broadcast.delete()
        return Response(status=204)

    data = request.data or {}
    if data.get("category") == BroadcastCategory.EMERGENCY and not can_send_emergency(request.user):
        return Response({"detail": "Emergency alerts require CEO authorization."}, status=403)
    _apply_payload(broadcast, data)
    broadcast.save()
    if "user_ids" in data:
        _set_manual_recipients(broadcast, _list(data["user_ids"]))
    return Response(BroadcastSerializer(broadcast).data)


@api_view(["POST"])
@permission_classes([CanViewBroadcasts])
def broadcast_image_view(request, pk: int):
    """Attach an optional image to a draft broadcast."""
    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)
    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    if not broadcast.is_editable:
        return Response({"detail": "Only draft or scheduled broadcasts can be modified."}, status=409)
    image = request.FILES.get("image")
    if not image:
        return Response({"detail": "image file is required."}, status=400)
    broadcast.image = image
    broadcast.save(update_fields=["image", "updated_at"])
    return Response(BroadcastSerializer(broadcast).data)


@api_view(["POST"])
@permission_classes([CanViewBroadcasts])
def broadcast_preview_view(request, pk: int):
    """Resolve the audience and return the confirmation payload shown before
    send: groups breakdown, deduplicated estimate, channels, schedule."""
    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)
    breakdown = group_breakdown(broadcast)
    return Response(
        {
            "reference": broadcast.reference,
            "title_en": broadcast.title_en,
            "category": broadcast.category,
            "priority": broadcast.priority,
            "channels": broadcast.channels,
            "scheduled_at": broadcast.scheduled_at,
            "expires_at": broadcast.expires_at,
            "sms_approved": broadcast.sms_approved,
            **breakdown,
        }
    )


@api_view(["POST"])
@permission_classes([CanViewBroadcasts])
def broadcast_send_view(request, pk: int):
    """Release a broadcast now. Requires send authorization; SMS additionally
    requires the explicit sms_approved flag on the broadcast."""
    from .tasks import dispatch_broadcast_task

    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)
    if not can_send_broadcasts(request.user):
        return Response({"detail": "Only the CEO or an authorized administrator may send broadcasts."}, status=403)
    if broadcast.category == BroadcastCategory.EMERGENCY and not can_send_emergency(request.user):
        return Response({"detail": "Emergency alerts require CEO authorization."}, status=403)
    if not broadcast.is_editable:
        return Response({"detail": f"Cannot send a broadcast in status {broadcast.status}."}, status=409)
    if "sms" in (broadcast.channels or []) and not broadcast.sms_approved:
        return Response(
            {"detail": "SMS channel requires explicit approval — set sms_approved before sending."},
            status=409,
        )
    if broadcast.is_test:
        # Test notifications only reach the requesting administrator.
        from .models import BroadcastRecipientGroup

        broadcast.manual_recipients.all().delete()
        BroadcastRecipientGroup.objects.create(broadcast=broadcast, user=request.user)
        broadcast.recipient_groups = []
        broadcast.cities = []
        broadcast.target_platforms = []
        broadcast.target_app_versions = []

    broadcast.status = BroadcastStatus.SENDING
    broadcast.save(update_fields=["status", "recipient_groups", "cities", "target_platforms", "target_app_versions", "updated_at"])
    log_from_request(
        request,
        action="admin_action",
        entity_type="system",
        entity_id=broadcast.pk,
        summary=f"Broadcast {broadcast.reference} released by {request.user.email}",
        details={
            "module": "broadcasts",
            "event": "broadcast.sent",
            "reference": broadcast.reference,
            "channels": broadcast.channels,
            "estimated": broadcast.estimated_recipients,
            "test": broadcast.is_test,
        },
    )
    dispatch_broadcast_task.delay(broadcast.pk)
    return Response(BroadcastSerializer(broadcast).data)


@api_view(["POST"])
@permission_classes([CanViewBroadcasts])
def broadcast_schedule_view(request, pk: int):
    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)
    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    if not broadcast.is_editable:
        return Response({"detail": f"Cannot schedule a broadcast in status {broadcast.status}."}, status=409)
    scheduled_at = (request.data or {}).get("scheduled_at")
    if not scheduled_at:
        return Response({"detail": "scheduled_at is required."}, status=400)
    parsed = timezone.datetime.fromisoformat(str(scheduled_at).replace("Z", "+00:00"))
    if timezone.is_naive(parsed):
        import zoneinfo

        parsed = parsed.replace(tzinfo=zoneinfo.ZoneInfo(TZ))
    broadcast.scheduled_at = parsed
    broadcast.status = BroadcastStatus.SCHEDULED
    broadcast.save(update_fields=["scheduled_at", "status", "updated_at"])
    log_from_request(
        request,
        action="admin_action",
        entity_type="system",
        entity_id=broadcast.pk,
        summary=f"Broadcast {broadcast.reference} scheduled for {parsed.isoformat()}",
        details={"module": "broadcasts", "event": "broadcast.scheduled", "reference": broadcast.reference},
    )
    return Response(BroadcastSerializer(broadcast).data)


@api_view(["POST"])
@permission_classes([CanViewBroadcasts])
def broadcast_cancel_view(request, pk: int):
    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)
    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    if broadcast.status not in {BroadcastStatus.DRAFT, BroadcastStatus.SCHEDULED, BroadcastStatus.SENDING}:
        return Response({"detail": f"Cannot cancel a broadcast in status {broadcast.status}."}, status=409)
    broadcast.status = BroadcastStatus.CANCELLED
    broadcast.save(update_fields=["status", "updated_at"])
    log_from_request(
        request,
        action="admin_action",
        entity_type="system",
        entity_id=broadcast.pk,
        summary=f"Broadcast {broadcast.reference} cancelled",
        details={"module": "broadcasts", "event": "broadcast.cancelled", "reference": broadcast.reference},
    )
    return Response(BroadcastSerializer(broadcast).data)


@api_view(["GET"])
@permission_classes([CanViewBroadcasts])
def broadcast_report_view(request, pk: int):
    """Per-recipient delivery report — statuses are real provider/user events,
    never estimates."""
    try:
        broadcast = Broadcast.objects.get(pk=pk)
    except Broadcast.DoesNotExist:
        return Response(status=404)
    refresh_read_states(broadcast)
    recipients = broadcast.recipients.select_related("user", "notification")[:500]
    return Response(
        {
            "broadcast": BroadcastSerializer(broadcast).data,
            "recipients": BroadcastRecipientSerializer(recipients, many=True).data,
        }
    )


@api_view(["GET"])
@permission_classes([CanViewBroadcasts])
def recipient_search_view(request):
    """Search users for the 'Selected individual users' option."""
    from django.contrib.auth import get_user_model

    User = get_user_model()
    needle = (request.query_params.get("q") or "").strip()
    if len(needle) < 2:
        return Response([])
    qs = User.objects.filter(is_active=True).filter(
        Q(email__icontains=needle)
        | Q(first_name__icontains=needle)
        | Q(last_name__icontains=needle)
        | Q(phone_number__icontains=needle)
    )[:20]
    return Response(
        [
            {
                "id": u.pk,
                "name": u.get_full_name() or u.email,
                "email": u.email,
                "user_type": u.user_type,
                "city": getattr(u.city, "name", "") if u.city_id else "",
            }
            for u in qs
        ]
    )


@api_view(["GET", "POST"])
@permission_classes([CanViewBroadcasts])
def templates_view(request):
    if request.method == "GET":
        qs = BroadcastTemplate.objects.filter(is_active=True)
        return Response(BroadcastTemplateSerializer(qs, many=True).data)
    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    serializer = BroadcastTemplateSerializer(data=request.data or {})
    serializer.is_valid(raise_exception=True)
    template = serializer.save(created_by=request.user)
    return Response(BroadcastTemplateSerializer(template).data, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([CanViewBroadcasts])
def template_detail_view(request, pk: int):
    try:
        template = BroadcastTemplate.objects.get(pk=pk)
    except BroadcastTemplate.DoesNotExist:
        return Response(status=404)
    if request.method == "GET":
        return Response(BroadcastTemplateSerializer(template).data)
    if not can_manage_broadcasts(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    if request.method == "DELETE":
        template.is_active = False
        template.save(update_fields=["is_active", "updated_at"])
        return Response(status=204)
    serializer = BroadcastTemplateSerializer(template, data=request.data or {}, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data)
