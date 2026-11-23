"""Public website contact form + admin contact-message inbox.

- POST /operations/contact/            — anonymous, validated, rate-limited
- GET  /operations/contact/            — admin (support module)
- GET/PATCH /operations/contact/<id>/  — admin detail + status/notes updates
"""

import hashlib
import logging
import re
import secrets
from datetime import timedelta

from django.core.cache import cache
from django.core.mail import send_mail
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from security.services.audit_service import log_from_request

from .admin_module_permissions import require_admin_module
from .models import ContactMessage, LaunchAlert

logger = logging.getLogger(__name__)

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
SUPPORT_NOTIFY_EMAIL = "support@yalataxi.live"

IP_RATE_LIMIT = 5  # submissions per hour per IP
EMAIL_RATE_LIMIT = 3  # submissions per day per email
DUPLICATE_WINDOW = timedelta(hours=24)


def _client_ip(request):
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _rate_limited(key, limit, period_seconds):
    """Increment a cache counter; True when the limit is exceeded."""
    try:
        added = cache.add(key, 1, timeout=period_seconds)
        if not added:
            return cache.incr(key) > limit
        return False
    except Exception:  # noqa: BLE001 - cache outages must not block contact
        return False


def _new_reference():
    return f"CM-{secrets.token_hex(4).upper()}"


def _notify_contact_team(message):
    """LaunchAlert for ops visibility + email to the department inbox.

    Delivery failures are audit-logged, never raised to the client.
    """
    severity = "high" if message.department == "trust_safety" else "medium"
    LaunchAlert.objects.create(
        alert_type="other",
        severity=severity,
        title=f"Contact {message.reference}: {message.get_topic_display()}",
        message=(
            f"{message.name} <{message.email}> → {message.get_department_display()}\n"
            f"{message.message[:500]}"
        ),
        metadata={
            "contact_message_id": message.id,
            "reference": message.reference,
            "department": message.department,
            "topic": message.topic,
        },
    )
    try:
        send_mail(
            subject=f"[YALA contact] {message.reference} — {message.get_topic_display()}",
            message=(
                f"Reference: {message.reference}\n"
                f"Name: {message.name}\n"
                f"Email: {message.email}\n"
                f"Phone: {message.phone or '—'}\n"
                f"Department: {message.get_department_display()}\n\n"
                f"{message.message}\n"
            ),
            from_email=None,
            recipient_list=[SUPPORT_NOTIFY_EMAIL],
            fail_silently=False,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("Contact notification email failed for %s: %s", message.reference, exc)


def _serialize(message):
    return {
        "id": message.id,
        "reference": message.reference,
        "name": message.name,
        "email": message.email,
        "phone": message.phone,
        "topic": message.topic,
        "topic_display": message.get_topic_display(),
        "department": message.department,
        "department_display": message.get_department_display(),
        "message": message.message,
        "language": message.language,
        "status": message.status,
        "internal_notes": message.internal_notes,
        "handled_by_id": message.handled_by_id,
        "ip_address": message.ip_address,
        "created_at": message.created_at.isoformat() if message.created_at else None,
        "updated_at": message.updated_at.isoformat() if message.updated_at else None,
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
def contact_messages(request):
    if request.method == "GET":
        # Admin inbox — support module RBAC.
        perm = require_admin_module("support")()
        if not perm.has_permission(request, None):
            return Response({"detail": "Support module access required."}, status=status.HTTP_403_FORBIDDEN)

        qs = ContactMessage.objects.all()
        topic = request.query_params.get("topic")
        department = request.query_params.get("department")
        msg_status = request.query_params.get("status")
        search = (request.query_params.get("search") or "").strip()
        if topic:
            qs = qs.filter(topic=topic)
        if department:
            qs = qs.filter(department=department)
        if msg_status:
            qs = qs.filter(status=msg_status)
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(email__icontains=search)
                | Q(reference__icontains=search)
                | Q(message__icontains=search)
            )

        total = qs.count()
        try:
            page = max(int(request.query_params.get("page", 1)), 1)
            page_size = min(max(int(request.query_params.get("page_size", 25)), 1), 100)
        except (TypeError, ValueError):
            page, page_size = 1, 25
        rows = qs[(page - 1) * page_size : page * page_size]

        counts = {
            row["status"]: row["n"]
            for row in ContactMessage.objects.values("status").annotate(n=Count("id"))
        }
        return Response(
            {
                "messages": [_serialize(m) for m in rows],
                "total": total,
                "page": page,
                "page_size": page_size,
                "counts": {
                    "new": counts.get("new", 0),
                    "in_progress": counts.get("in_progress", 0),
                    "resolved": counts.get("resolved", 0),
                    "closed": counts.get("closed", 0),
                    "spam": counts.get("spam", 0),
                },
            }
        )

    # ---- POST: anonymous public submission ----
    data = request.data or {}
    name = str(data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    phone = str(data.get("phone") or "").strip()
    topic = str(data.get("topic") or "").strip()
    body = str(data.get("message") or "").strip()
    consent = data.get("consent") in (True, "true", "on", "1", 1)
    language = str(data.get("language") or "")[:8]

    # Honeypot — bots filling the hidden field get a silent fake success.
    if str(data.get("website") or "").strip():
        return Response({"detail": "Message received.", "reference": ""}, status=status.HTTP_200_OK)

    errors = {}
    if not (1 <= len(name) <= 80):
        errors["name"] = "Full name is required."
    if not EMAIL_RE.match(email):
        errors["email"] = "A valid email address is required."
    if len(phone) > 30:
        errors["phone"] = "Phone number is too long."
    if topic not in dict(ContactMessage.TOPIC_CHOICES):
        errors["topic"] = "Please choose a topic."
    if not (10 <= len(body) <= 2000):
        errors["message"] = "Message must be between 10 and 2000 characters."
    if not consent:
        errors["consent"] = "Consent is required."
    if errors:
        return Response({"detail": "Please check the highlighted fields.", "errors": errors}, status=status.HTTP_400_BAD_REQUEST)

    ip = _client_ip(request)
    if _rate_limited(f"contact:ip:{ip}", IP_RATE_LIMIT, 3600) or _rate_limited(
        f"contact:email:{email}", EMAIL_RATE_LIMIT, 86400
    ):
        return Response(
            {"detail": "Too many submissions. Please try again later."},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    # Idempotent duplicates — same sender + identical message within 24h.
    digest = hashlib.sha256(body.encode("utf-8")).hexdigest()
    duplicate = next(
        (
            m
            for m in ContactMessage.objects.filter(
                email=email, created_at__gte=timezone.now() - DUPLICATE_WINDOW
            ).only("id", "reference", "message")
            if hashlib.sha256(m.message.encode("utf-8")).hexdigest() == digest
        ),
        None,
    )
    if duplicate:
        return Response(
            {"detail": "Message received. Our team will reply shortly.", "reference": duplicate.reference},
            status=status.HTTP_200_OK,
        )

    message = ContactMessage.objects.create(
        reference=_new_reference(),
        name=name,
        email=email,
        phone=phone,
        topic=topic,
        department=ContactMessage.TOPIC_DEPARTMENT[topic],
        message=body,
        consent_given=True,
        language=language,
        ip_address=ip,
        user_agent=request.META.get("HTTP_USER_AGENT", "")[:500],
    )
    log_from_request(
        request,
        action="contact_message_create",
        entity_type="contact_message",
        entity_id=message.id,
        summary=f"Website contact {message.reference} → {message.department}",
    )
    try:
        _notify_contact_team(message)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Contact notification failed for %s: %s", message.reference, exc)

    return Response(
        {
            "detail": "Message received. Our team will reply shortly.",
            "reference": message.reference,
            "department": message.department,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET", "PATCH"])
@permission_classes([require_admin_module("support")])
def contact_message_detail(request, message_id):
    try:
        message = ContactMessage.objects.get(id=message_id)
    except ContactMessage.DoesNotExist:
        return Response({"detail": "Message not found."}, status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(_serialize(message))

    data = request.data or {}
    new_status = data.get("status")
    if new_status is not None:
        if new_status not in dict(ContactMessage.STATUS_CHOICES):
            return Response({"detail": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)
        message.status = new_status
    if "internal_notes" in data:
        note = str(data.get("internal_notes") or "")[:2000]
        if note:
            stamp = timezone.now().strftime("%Y-%m-%d %H:%M")
            author = getattr(request.user, "email", "") or str(request.user)
            entry = f"[{stamp}] {author}: {note}"
            message.internal_notes = f"{message.internal_notes}\n{entry}".strip() if message.internal_notes else entry
    message.handled_by = request.user
    message.save(update_fields=["status", "internal_notes", "handled_by", "updated_at"])

    log_from_request(
        request,
        action="contact_message_update",
        entity_type="contact_message",
        entity_id=message.id,
        summary=f"Contact {message.reference} → {message.status}",
    )
    return Response(_serialize(message))
