from __future__ import annotations

import csv
import uuid
from datetime import timedelta

from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from correspondence.catalog import catalog_payload, template_by_key
from correspondence.identity import identity_for_language
from correspondence.models import (
    CompanyIdentitySettings,
    CorrespondenceDocument,
    CorrespondenceTemplate,
    DocumentStatus,
)
from correspondence.permissions import (
    CanConfigureCompanyIdentity,
    CanEditCorrespondence,
    CanViewCorrespondence,
    can_apply_ceo_signature,
    can_approve_correspondence,
    can_configure_company_identity,
    can_edit_correspondence,
    can_view_confidential,
    can_view_correspondence,
)
from correspondence.serializers import (
    CorrespondenceDocumentSerializer,
    CorrespondenceTemplateSerializer,
    _person_name,
)
from correspondence.services.reference import allocate_reference
from correspondence.services.render import (
    render_blank_letterhead_pdf,
    render_blank_letterhead_word,
    render_pdf,
    render_word,
)
from correspondence.services.workflow import WorkflowError, record_version, transition
from security.services.audit_service import log_audit


def _error(exc: WorkflowError):
    payload = {"detail": str(exc)}
    if getattr(exc, "fields", None):
        payload["missing_fields"] = exc.fields
    return Response(payload, status=exc.status)


def _parse_issued_on(value):
    if not value:
        return None
    if hasattr(value, "date") and not isinstance(value, str):
        return value.date() if hasattr(value, "hour") else value
    text = str(value).strip()
    parsed_dt = parse_datetime(text)
    if parsed_dt:
        return parsed_dt.date()
    return parse_date(text[:10])


def _identity_payload(request, language: str) -> dict:
    payload = identity_for_language(language)
    payload["can_configure"] = can_configure_company_identity(request.user)
    return payload


def _visible_queryset(user):
    # Voided documents are preserved in the protected administrative archive
    # (record + files + audit history stay in the database) but never appear
    # in any active register, list or employee record.
    qs = CorrespondenceDocument.objects.filter(voided_at__isnull=True)
    if not can_view_confidential(user):
        qs = qs.filter(confidential=False)
    return qs


def _accessible_queryset(user):
    """Visible queryset plus the protected archive for approver-tier users.

    Voided documents stay hidden from regular correspondence viewers; only
    CEO / Super Admin / Administrator may open them — for direct access to
    the original content, references, removal reasons and audit history.
    """
    if can_approve_correspondence(user):
        qs = CorrespondenceDocument.objects.all()
    else:
        qs = CorrespondenceDocument.objects.filter(voided_at__isnull=True)
    if not can_view_confidential(user):
        qs = qs.filter(confidential=False)
    return qs


@api_view(["GET", "PUT", "PATCH"])
@permission_classes([CanConfigureCompanyIdentity])
def identity_view(request):
    language = request.query_params.get("language") or (request.data or {}).get("language") or "fr"
    if request.method == "GET":
        return Response(_identity_payload(request, language))

    data = request.data or {}
    nif = str(data.get("nif") or "").strip()
    registration = str(data.get("registration_number") or "").strip()
    if len(nif) > 64 or len(registration) > 64:
        return Response({"detail": "NIF and registration numbers must be 64 characters or fewer."}, status=400)
    row = CompanyIdentitySettings.load()
    previous = {"nif_configured": bool(row.nif), "registration_configured": bool(row.registration_number)}
    row.nif = nif
    row.registration_number = registration
    row.updated_by = request.user
    row.save()
    log_audit(
        action="admin_action",
        entity_type="system",
        entity_id=row.pk,
        summary="Company NIF and registration numbers updated",
        actor=request.user,
        details={
            "module": "correspondence",
            "event": "correspondence.identity",
            "previous": previous,
            "nif_configured": bool(row.nif),
            "registration_configured": bool(row.registration_number),
        },
    )
    return Response(_identity_payload(request, language))


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def catalog_view(request):
    language = request.query_params.get("language") or "fr"
    payload = catalog_payload(language)
    custom = CorrespondenceTemplate.objects.filter(is_active=True)
    payload["custom_templates"] = CorrespondenceTemplateSerializer(custom, many=True).data
    payload["capabilities"] = {
        "can_edit": can_edit_correspondence(request.user),
        "can_sign_ceo": can_apply_ceo_signature(request.user),
        "can_configure_identity": can_configure_company_identity(request.user),
        "can_view_confidential": can_view_confidential(request.user),
    }
    return Response(payload)


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def lookups_view(request):
    cities = []
    try:
        from cities.operating_catalog import APPROVED_OPERATING_CITIES

        cities = [row["name"] for row in APPROVED_OPERATING_CITIES]
    except Exception:
        cities = []
    employees = []
    try:
        from employees.models import StaffEmployee

        employees = [
            {
                "id": row.id,
                "kind": "employee",
                "name": row.full_name or str(row),
                "detail": " — ".join(part for part in (row.job_title, row.department) if part),
                "email": (row.user.email if row.user else "") or "",
                "phone": (row.user.phone_number if row.user else "") or "",
                "city": (row.user.city.name if row.user and row.user.city_id else "") or "",
            }
            for row in StaffEmployee.objects.select_related("user", "user__city")[:200]
        ]
    except Exception:
        employees = []
    drivers = []
    try:
        from taxi.drivers.models import DriverProfile

        drivers = [
            {
                "id": row.id,
                "kind": "driver",
                "name": (row.user.get_full_name() or row.user.email or str(row)),
                "detail": row.driver_code or "",
                "email": row.user.email or "",
                "phone": row.user.phone_number or "",
                "city": (row.user.city.name if row.user.city_id else "") or "",
            }
            for row in DriverProfile.objects.select_related("user", "user__city")[:200]
        ]
    except Exception:
        drivers = []
    ambassadors = []
    try:
        from ambassadors.models import AmbassadorIdentity

        ambassadors = [
            {
                "id": row.id,
                "kind": "ambassador",
                "name": (row.user.get_full_name() or row.user.email or row.code),
                "detail": row.code or "",
                "email": row.user.email or "",
                "phone": row.user.phone_number or "",
                "city": (row.user.city.name if row.user.city_id else "") or "",
            }
            for row in AmbassadorIdentity.objects.select_related("user", "user__city")[:200]
        ]
    except Exception:
        ambassadors = []
    riders = []
    try:
        from django.contrib.auth import get_user_model

        User = get_user_model()
        riders = [
            {
                "id": row.id,
                "kind": "rider",
                "name": (row.get_full_name() or row.email),
                "detail": "",
                "email": row.email or "",
                "phone": row.phone_number or "",
                "city": (row.city.name if row.city_id else "") or "",
            }
            for row in User.objects.select_related("city")
            .filter(is_active=True)
            .exclude(driver_profile__isnull=False)
            .exclude(is_staff=True)[:200]
        ]
    except Exception:
        riders = []
    return Response(
        {
            "cities": cities,
            "employees": employees,
            "drivers": drivers,
            "riders": riders,
            "couriers": [{**row, "kind": "courier"} for row in drivers],
            "ambassadors": ambassadors,
            "departments": [
                "Administration",
                "Human Resources",
                "Finance",
                "Operations",
                "City Management",
                "System Administration",
            ],
            "signatories": [
                {
                    "name": "Housseinou Sakho",
                    "title": "Founder and CEO",
                    "profession": "Computer Engineer and Full Stack Developer",
                }
            ],
        }
    )


def _filter_documents(qs, params):
    for field in (
        "status",
        "direction",
        "category",
        "city_name",
        "language",
        "department",
        "signatory_name",
    ):
        value = params.get(field)
        if value:
            qs = qs.filter(**{field: value})
    recipient = (params.get("recipient") or "").strip()
    if recipient:
        qs = qs.filter(
            Q(recipient_name__icontains=recipient)
            | Q(employee_links__employee__full_name__icontains=recipient)
        ).distinct()
    register_category = (params.get("register_category") or "").strip()
    if register_category:
        if register_category == "archives":
            # Archives documentaires covers the archives catalog category,
            # any document that reached the archived status, and voided
            # documents (voided rows only reach this filter for approver-tier
            # users — regular viewers never see them in the base queryset).
            qs = qs.filter(
                Q(register_category="archives")
                | Q(status=DocumentStatus.ARCHIVED)
                | Q(voided_at__isnull=False)
            ).distinct()
        else:
            qs = qs.filter(register_category=register_category)
    employee = (params.get("employee") or "").strip()
    if employee:
        qs = qs.filter(
            Q(employee_links__employee__employee_number__iexact=employee)
            | Q(employee_links__employee_id=employee if employee.isdigit() else -1)
        ).distinct()
    reference = (params.get("reference") or "").strip()
    if reference:
        qs = qs.filter(reference__icontains=reference)
    issued_from = params.get("issued_from")
    issued_to = params.get("issued_to")
    effective_from = params.get("effective_from")
    effective_to = params.get("effective_to")
    if issued_from:
        qs = qs.filter(issued_on__gte=issued_from)
    if issued_to:
        qs = qs.filter(issued_on__lte=issued_to)
    if effective_from:
        qs = qs.filter(effective_on__gte=effective_from)
    if effective_to:
        qs = qs.filter(effective_on__lte=effective_to)
    created_from = params.get("created_from")
    created_to = params.get("created_to")
    approved_from = params.get("approved_from")
    approved_to = params.get("approved_to")
    if created_from:
        qs = qs.filter(created_at__date__gte=created_from)
    if created_to:
        qs = qs.filter(created_at__date__lte=created_to)
    if approved_from:
        qs = qs.filter(approved_at__date__gte=approved_from)
    if approved_to:
        qs = qs.filter(approved_at__date__lte=approved_to)
    query = (params.get("q") or "").strip()
    if query:
        qs = qs.filter(
            Q(reference__icontains=query)
            | Q(subject__icontains=query)
            | Q(recipient_name__icontains=query)
        )
    sortable = {
        "reference": "reference",
        "subject": "subject",
        "recipient_name": "recipient_name",
        "department": "department",
        "status": "status",
        "created_at": "created_at",
        "approved_at": "approved_at",
        "issued_at": "issued_at",
        "issued_on": "issued_on",
        "effective_on": "effective_on",
        "register_category": "register_category",
    }
    order = (params.get("order") or "").strip()
    field = order.lstrip("-")
    if field in sortable:
        qs = qs.order_by(("-" if order.startswith("-") else "") + sortable[field])
    return qs


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def dashboard_view(request):
    qs = _visible_queryset(request.user)
    counts = {status: qs.filter(status=status).count() for status, _label in DocumentStatus.choices}
    pending_qs = qs.filter(status=DocumentStatus.PENDING_APPROVAL).order_by("created_at")
    return Response(
        {
            "counts": counts,
            "incoming": qs.filter(direction="incoming").count(),
            "outgoing": qs.filter(direction="outgoing").count(),
            "recent": CorrespondenceDocumentSerializer(qs[:8], many=True).data,
            "pending_actions": CorrespondenceDocumentSerializer(pending_qs[:8], many=True).data,
        }
    )


@api_view(["GET"])
@permission_classes([CanEditCorrespondence])
def documents_export_view(request):
    qs = _filter_documents(_visible_queryset(request.user), request.query_params)
    log_audit(
        action="admin_action",
        entity_type="system",
        entity_id=0,
        summary="Correspondence register exported",
        actor=request.user,
        details={"module": "correspondence", "event": "correspondence.export"},
    )
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = 'attachment; filename="correspondence-register.csv"'
    writer = csv.writer(response)
    writer.writerow(
        [
            "Reference",
            "Direction",
            "Category",
            "Template",
            "Subject",
            "Recipient",
            "Department",
            "City",
            "Language",
            "Status",
            "Signatory",
            "Created",
            "Approved",
            "Issued",
            "Responsible",
        ]
    )
    for document in qs[:2000]:
        writer.writerow(
            [
                document.reference,
                document.direction,
                document.category,
                document.template_key,
                document.subject,
                document.recipient_name,
                document.department,
                document.city_name,
                document.language,
                document.status,
                document.signatory_name,
                document.created_at and document.created_at.isoformat(),
                document.approved_at and document.approved_at.isoformat(),
                document.issued_at and document.issued_at.isoformat(),
                _person_name(document.created_by),
            ]
        )
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def letterhead_pdf_view(request):
    language = request.query_params.get("language") or "fr"
    payload = render_blank_letterhead_pdf(language)
    response = HttpResponse(payload, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="yala-letterhead-{language}.pdf"'
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def letterhead_word_view(request):
    language = request.query_params.get("language") or "fr"
    payload = render_blank_letterhead_word(language)
    response = HttpResponse(payload, content_type="application/msword")
    response["Content-Disposition"] = f'attachment; filename="yala-letterhead-{language}.doc"'
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def stamp_preview_view(request):
    """Authorized preview of the official stamp. The raw file stays in
    protected storage — it is never served as a public static asset."""
    from pathlib import Path

    from django.conf import settings
    from django.http import FileResponse, Http404

    from correspondence.services.render import stamp_artwork_path

    artwork = stamp_artwork_path()
    if artwork is None:
        raise Http404("Official stamp artwork is not stored on this server.")
    response = FileResponse(open(artwork, "rb"), content_type="image/png")
    response["Content-Disposition"] = 'inline; filename="company-stamp.png"'
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def signature_preview_view(request):
    """Authorized preview of the official CEO signature artwork. The raw file
    stays in protected storage — never served as a public static asset."""
    from django.http import FileResponse, Http404

    from correspondence.services.render import signature_artwork_bytes

    artwork = signature_artwork_bytes()
    if artwork is None:
        raise Http404("Official signature artwork is not stored on this server.")
    import io

    response = FileResponse(io.BytesIO(artwork), content_type="image/png")
    response["Content-Disposition"] = 'inline; filename="ceo-signature.png"'
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def stamp_usage_view(request):
    qs = (
        _visible_queryset(request.user)
        .filter(stamp_applied=True)
        .select_related("signed_by")
        .order_by("-signed_at")
    )
    rows = [
        {
            "id": document.pk,
            "reference": document.reference,
            "subject": document.subject,
            "status": document.status,
            "signed_at": document.signed_at,
            "signed_by": _person_name(document.signed_by),
            "created_by": _person_name(document.created_by),
        }
        for document in qs[:500]
    ]
    return Response(
        {
            "can_apply": can_apply_ceo_signature(request.user) or can_approve_correspondence(request.user),
            "rows": rows,
        }
    )


@api_view(["GET", "POST"])
@permission_classes([CanEditCorrespondence])
def documents_view(request):
    if request.method == "GET":
        base = _visible_queryset(request.user)
        # Approver-tier users browsing Archives documentaires also see the
        # voided (invalidated) documents preserved in the protected archive.
        if (
            request.query_params.get("register_category") == "archives"
            and can_approve_correspondence(request.user)
        ):
            base = _accessible_queryset(request.user)
        qs = _filter_documents(
            base.prefetch_related("employee_links__employee"),
            request.query_params,
        )
        return Response(CorrespondenceDocumentSerializer(qs[:500], many=True).data)

    data = request.data or {}
    category = data.get("category") or "administration"
    template_key = data.get("template_key") or ""
    template = template_by_key(template_key)
    language = (data.get("language") or "fr").lower()[:2]
    if language not in {"en", "fr", "ar"}:
        language = "fr"
    from correspondence.catalog_content import compose

    composed = compose(template_key, language) if template else None
    recipient_name = data.get("recipient_name") or ""
    from correspondence.recipients import sanitize_recipient_link

    recipient_kind, recipient_record_id = sanitize_recipient_link(
        data.get("recipient_kind"),
        data.get("recipient_record_id"),
        recipient_name,
    )
    city = data.get("city_name") or "Nouakchott"

    def _fill(text: str) -> str:
        return (
            (text or "")
            .replace("{recipient_name}", recipient_name or "—")
            .replace("{city}", city or "Nouakchott")
        )

    document = CorrespondenceDocument.objects.create(
        reference=allocate_reference(category),
        direction=data.get("direction") or "outgoing",
        category=category,
        template_key=template_key,
        department=data.get("department") or "",
        language=language,
        subject=data.get("subject") or (template["subjects"][language] if template else "Lettre officielle"),
        recipient_name=recipient_name,
        recipient_address=data.get("recipient_address") or "",
        recipient_kind=recipient_kind,
        recipient_record_id=recipient_record_id,
        recipient_email=(data.get("recipient_email") or "").strip(),
        city_name=city,
        place_of_issuance=data.get("place_of_issuance") or identity_for_language(language)["place_of_issuance_display"],
        greeting=_fill(data.get("greeting") or (composed["greeting"] if composed else "")),
        body=_fill(data.get("body") or (composed["body"] if composed else (template["bodies"][language] if template else ""))),
        closing=_fill(data.get("closing") or (composed["closing"] if composed else "")),
        attachments_note=data.get("attachments_note") or "",
        ceo_required=bool(template["ceo_required"]) if template else bool(data.get("ceo_required")),
        confidential=bool(data.get("confidential")),
        created_by=request.user,
    )
    issued_on = _parse_issued_on(data.get("issued_on"))
    if issued_on:
        document.issued_on = issued_on
        document.save(update_fields=["issued_on"])
    effective_on = _parse_issued_on(data.get("effective_on"))
    register_category = (data.get("register_category") or "").strip()
    updates = {}
    if effective_on:
        updates["effective_on"] = effective_on
        document.effective_on = effective_on
    from correspondence.register import REGISTER_CATEGORY_KEYS

    if register_category and register_category in REGISTER_CATEGORY_KEYS:
        updates["register_category"] = register_category
        document.register_category = register_category
    if updates:
        document.save(update_fields=list(updates))
    record_version(document, request.user)
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"Created {document.reference}",
        actor=request.user,
        details={"module": "correspondence", "event": "correspondence.create", "reference": document.reference},
    )
    return Response(CorrespondenceDocumentSerializer(document).data, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([CanEditCorrespondence])
def document_detail_view(request, pk: int):
    document = get_object_or_404(_accessible_queryset(request.user), pk=pk)
    if request.method == "GET":
        return Response(CorrespondenceDocumentSerializer(document).data)
    if document.is_voided:
        return Response(
            {"detail": "Voided documents are preserved in the protected archive and cannot be modified or deleted."},
            status=409,
        )
    if request.method == "DELETE":
        # Permanent deletion is restricted to letters that never became
        # official — drafts and pending submissions. Signed, issued,
        # archived and cancelled documents go through the CEO-authorized
        # void workflow (protected archival) instead.
        deletable = {
            DocumentStatus.DRAFT,
            DocumentStatus.PENDING_APPROVAL,
        }
        if document.status not in deletable:
            return Response(
                {"detail": "Only drafts and pending documents can be permanently deleted; official documents use the archival workflow."},
                status=409,
            )
        reference = document.reference
        status_before = document.status
        document_id = document.pk
        document.delete()
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document_id,
            summary=f"Deleted {reference} ({status_before})",
            actor=request.user,
            details={
                "module": "correspondence",
                "event": "correspondence.delete",
                "reference": reference,
                "status": status_before,
            },
        )
        return Response(status=204)
    if document.is_locked:
        return Response({"detail": "Issued documents cannot be modified."}, status=409)
    serializer = CorrespondenceDocumentSerializer(document, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    record_version(document, request.user)
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"Updated {document.reference}",
        actor=request.user,
        details={"module": "correspondence", "event": "correspondence.update", "reference": document.reference},
    )
    return Response(CorrespondenceDocumentSerializer(document).data)


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def document_void_view(request, pk: int):
    """CEO-authorized invalidation of an official document.

    Draft/pending/cancelled documents are permanently removable through the
    standard DELETE workflow. Everything that ever became official —
    approved, signed, issued or archived — is never hard-deleted: it is
    voided instead. The record, rendered files, signatures, stamps and audit
    history are preserved in the protected administrative archive; the
    document leaves every active register and its QR/share verification
    reports it as revoked.
    """
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    if document.status in {
        DocumentStatus.DRAFT,
        DocumentStatus.PENDING_APPROVAL,
    }:
        return Response(
            {"detail": "Drafts and pending documents use the standard deletion workflow."},
            status=409,
        )
    if not can_apply_ceo_signature(request.user):
        return Response(
            {"detail": "Only the CEO or a Super Admin may invalidate an official document."},
            status=403,
        )
    data = request.data or {}
    reason = (data.get("reason") or "").strip()
    if not reason:
        return Response({"detail": "A reason is required to invalidate an official document."}, status=400)
    if data.get("confirm") is not True:
        return Response({"detail": "Explicit confirmation is required."}, status=400)
    document.voided_at = timezone.now()
    document.voided_by = request.user
    document.void_reason = reason
    document.save(update_fields=["voided_at", "voided_by", "void_reason", "updated_at"])
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"Voided {document.reference} ({document.status}) — {reason}",
        actor=request.user,
        details={
            "module": "correspondence",
            "event": "correspondence.void",
            "reference": document.reference,
            "status": document.status,
            "reason": reason,
        },
    )
    return Response(
        {
            "detail": "Document invalidated and moved to the protected administrative archive.",
            "reference": document.reference,
        }
    )


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def translate_fields_view(request):
    """Stateless field translation for the letter editor.

    The administrator changes the document language, the editor sends the
    current (unsaved) field values, and the translated text comes back for
    review — nothing is persisted here. Personal names, company names,
    references, identifiers and dates are preserved verbatim.
    """
    from correspondence.services.translate import (
        LANGUAGES,
        TRANSLATABLE_FIELDS,
        TranslationUnavailable,
        translate_html,
        translate_protected,
    )

    data = request.data or {}
    source = str(data.get("source_language") or "").lower()[:2]
    target = str(data.get("target_language") or "").lower()[:2]
    if target not in LANGUAGES or source not in LANGUAGES:
        return Response({"detail": "Languages must be two of: fr, ar, en."}, status=400)
    if source == target:
        return Response({"detail": "Source and target languages are identical."}, status=400)
    if data.get("confidential"):
        # Confidential documents are never sent to an external translation
        # provider — manual translation only.
        return Response(
            {"detail": "Confidential documents cannot be translated by an external service."},
            status=403,
        )
    fields = data.get("fields") or {}
    if not isinstance(fields, dict):
        return Response({"detail": "fields must be an object."}, status=400)
    protect = data.get("protect") or []
    if not isinstance(protect, list):
        protect = []
    extra = [str(value).strip() for value in protect if str(value or "").strip()][:20]
    try:
        translated = {}
        for field in TRANSLATABLE_FIELDS:
            value = fields.get(field)
            if not isinstance(value, str) or not value.strip():
                continue
            if field == "body":
                translated[field] = translate_html(value, source, target, extra)
            else:
                translated[field] = translate_protected(value, source, target, extra)
    except TranslationUnavailable as exc:
        return Response({"detail": f"Translation service unavailable: {exc}"}, status=503)
    return Response({"source_language": source, "target_language": target, "fields": translated})


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def document_translate_view(request, pk: int):
    """Author a translated version of a document through the standard
    workflow — mandatory for signed/issued/archived originals, which are
    never silently modified. The translated copy is created as a new draft
    linked to its source; it goes through approval, stamping, signature and
    issuance like any official letter."""
    from correspondence.services.translate import (
        LANGUAGES,
        TranslationUnavailable,
        create_translated_copy,
    )

    document = get_object_or_404(_accessible_queryset(request.user), pk=pk)
    if document.is_voided:
        return Response({"detail": "Voided documents cannot be translated."}, status=409)
    if document.confidential:
        # Confidential documents are never sent to an external translation
        # provider — manual translation only.
        return Response(
            {"detail": "Confidential documents cannot be translated by an external service."},
            status=403,
        )
    target = str((request.data or {}).get("target_language") or "").lower()[:2]
    if target not in LANGUAGES:
        return Response({"detail": "target_language must be one of: fr, ar, en."}, status=400)
    if target == document.language:
        return Response({"detail": "The document is already in that language."}, status=400)
    try:
        copy = create_translated_copy(document, target, request.user)
    except TranslationUnavailable as exc:
        return Response({"detail": f"Translation service unavailable: {exc}"}, status=503)
    record_version(copy, request.user)
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=copy.pk,
        summary=f"Translated {document.reference} ({document.language} → {target}) as {copy.reference}",
        actor=request.user,
        details={
            "module": "correspondence",
            "event": "correspondence.translate",
            "reference": copy.reference,
            "source_reference": document.reference,
            "source_language": document.language,
            "target_language": target,
        },
    )
    return Response(CorrespondenceDocumentSerializer(copy).data, status=201)


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def document_transition_view(request, pk: int):
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    target = (request.data or {}).get("status")
    reason = (request.data or {}).get("reason") or ""
    try:
        document = transition(document, target, request.user, reason=reason, request=request)
    except WorkflowError as exc:
        return _error(exc)
    return Response(CorrespondenceDocumentSerializer(document).data)


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def document_pdf_view(request, pk: int):
    document = get_object_or_404(_accessible_queryset(request.user), pk=pk)
    payload = render_pdf(document)
    response = HttpResponse(payload, content_type="application/pdf")
    preview = str(request.GET.get("preview") or "").strip().lower() in {"1", "true", "yes"}
    disposition = "inline" if preview else "attachment"
    response["Content-Disposition"] = f'{disposition}; filename="{document.reference}.pdf"'
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def document_word_view(request, pk: int):
    document = get_object_or_404(_accessible_queryset(request.user), pk=pk)
    payload = render_word(document)
    response = HttpResponse(payload, content_type="application/msword")
    response["Content-Disposition"] = f'attachment; filename="{document.reference}.doc"'
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["POST", "DELETE"])
@permission_classes([CanEditCorrespondence])
def document_share_view(request, pk: int):
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    if document.status not in {DocumentStatus.ISSUED, DocumentStatus.ARCHIVED}:
        return Response({"detail": "Only issued documents can be shared."}, status=409)
    if request.method == "DELETE":
        # Revocation: the token and its expiry are cleared, so every link
        # already distributed immediately stops resolving.
        document.share_token = None
        document.share_expires_at = None
        document.save(update_fields=["share_token", "share_expires_at", "updated_at"])
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document.pk,
            summary=f"Share link revoked for {document.reference}",
            actor=request.user,
            details={"module": "correspondence", "event": "correspondence.share.revoke", "reference": document.reference},
        )
        return Response({"revoked": True})
    from django.utils import timezone

    try:
        days = int((request.data or {}).get("expires_in_days") or 30)
    except (TypeError, ValueError):
        days = 30
    days = max(1, min(days, 365))
    document.share_token = uuid.uuid4()
    document.share_expires_at = timezone.now() + timedelta(days=days)
    document.save(update_fields=["share_token", "share_expires_at", "updated_at"])
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"Share token issued for {document.reference} (expires in {days}d)",
        actor=request.user,
        details={"module": "correspondence", "event": "correspondence.share", "reference": document.reference},
    )
    return Response({
        "share_path": f"/admin/correspondence/shared/{document.share_token}",
        "share_expires_at": document.share_expires_at.isoformat(),
    })


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def custom_template_view(request):
    if not can_edit_correspondence(request.user):
        return Response({"detail": "Not authorized."}, status=403)
    data = request.data or {}
    key = (data.get("key") or "").strip()
    if not key:
        return Response({"detail": "Template key is required."}, status=400)
    template, _created = CorrespondenceTemplate.objects.update_or_create(
        key=key,
        defaults={
            "category": data.get("category") or "custom",
            "subcategory": data.get("subcategory") or "",
            "name_en": data.get("name_en") or key,
            "name_fr": data.get("name_fr") or "",
            "name_ar": data.get("name_ar") or "",
            "subject_en": data.get("subject_en") or "",
            "subject_fr": data.get("subject_fr") or "",
            "subject_ar": data.get("subject_ar") or "",
            "body_en": data.get("body_en") or "",
            "body_fr": data.get("body_fr") or "",
            "body_ar": data.get("body_ar") or "",
            "ceo_required": bool(data.get("ceo_required")),
            "is_custom": True,
            "created_by": request.user,
        },
    )
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=template.pk,
        summary=f"Custom template {template.key}",
        actor=request.user,
        details={"module": "correspondence", "event": "correspondence.template", "key": template.key},
    )
    return Response(CorrespondenceTemplateSerializer(template).data, status=201)


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def document_email_view(request, pk: int):
    """Send an official letter by email from the company account.

    Only documents at approved/signed/issued/archived stage may be sent — never
    drafts or documents awaiting approval. The PDF is attached; the sender,
    recipient, reference and date are recorded on the document and in the audit
    log.
    """
    from django.conf import settings
    from django.core.mail import EmailMessage
    from django.utils import timezone

    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    if document.status not in {
        DocumentStatus.APPROVED,
        DocumentStatus.SIGNED,
        DocumentStatus.ISSUED,
        DocumentStatus.ARCHIVED,
    }:
        return Response(
            {"detail": "Only approved or issued documents can be sent by email."},
            status=409,
        )
    missing = [f for f in ("recipient_name", "subject", "body") if not (getattr(document, f, "") or "").strip()]
    if missing:
        return Response({"detail": f"Cannot send an incomplete document. Missing: {', '.join(missing)}."}, status=409)

    data = request.data or {}
    recipient_email = (data.get("recipient_email") or document.recipient_email or "").strip()
    if not recipient_email or "@" not in recipient_email:
        return Response({"detail": "A valid recipient email address is required."}, status=400)
    subject = (data.get("subject") or f"{document.reference} — {document.subject}").strip()
    message = (data.get("message") or "").strip() or (
        f"Please find attached the official document {document.reference} — {document.subject}."
    )

    email = EmailMessage(
        subject=subject,
        body=message,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient_email],
    )
    email.attach(f"{document.reference}.pdf", render_pdf(document), "application/pdf")
    try:
        email.send(fail_silently=False)
    except Exception as exc:
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document.pk,
            summary=f"Email send failed for {document.reference}",
            actor=request.user,
            details={
                "module": "correspondence",
                "event": "correspondence.email_failed",
                "reference": document.reference,
                "recipient": recipient_email,
                "error": str(exc)[:300],
            },
        )
        return Response({"detail": "The email could not be sent. Check the company email configuration."}, status=502)

    document.sent_to = recipient_email
    document.sent_at = timezone.now()
    document.sent_by = request.user
    document.save(update_fields=["sent_to", "sent_at", "sent_by", "updated_at"])
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"{document.reference} sent by email to {recipient_email}",
        actor=request.user,
        details={
            "module": "correspondence",
            "event": "correspondence.email",
            "reference": document.reference,
            "recipient": recipient_email,
            "subject": subject,
            "delivery_status": "sent",
        },
    )
    return Response(CorrespondenceDocumentSerializer(document).data)


@api_view(["GET"])
@permission_classes([AllowAny])
def verify_document_view(request, token):
    document = CorrespondenceDocument.objects.filter(verification_token=token).first()
    if not document:
        return Response({"authentic": False, "detail": "Document not found."}, status=404)
    if document.is_voided:
        return Response(
            {
                "authentic": False,
                "voided": True,
                "reference": document.reference,
                "status": document.status,
                "language": document.language,
                "detail": "This document has been invalidated and is no longer valid.",
            },
            status=410,
        )
    if document.status == DocumentStatus.CANCELLED:
        return Response(
            {
                "authentic": False,
                "cancelled": True,
                "reference": document.reference,
                "status": document.status,
                "language": document.language,
                "detail": "This document has been cancelled and is no longer valid.",
            },
            status=410,
        )
    if document.status not in {
        DocumentStatus.ISSUED,
        DocumentStatus.SIGNED,
        DocumentStatus.ARCHIVED,
    }:
        return Response({"authentic": False, "detail": "Document not found or not issued."}, status=404)
    payload = {
        "authentic": True,
        "reference": document.reference,
        "status": document.status,
        "language": document.language,
        "issued_on": document.issued_on_date().isoformat(),
        "company": identity_for_language(document.language)["legal_name"],
        "confidential": bool(document.confidential),
    }
    if not document.confidential:
        payload["subject"] = document.subject
    return Response(payload)


@api_view(["GET"])
@permission_classes([AllowAny])
def shared_document_view(request, token):
    document = CorrespondenceDocument.objects.filter(share_token=token).first()
    if (
        not document
        or document.is_voided
        or document.status not in {DocumentStatus.ISSUED, DocumentStatus.ARCHIVED}
    ):
        return Response({"detail": "Shared document not found."}, status=404)
    from django.utils import timezone

    if document.share_expires_at and document.share_expires_at <= timezone.now():
        return Response({"detail": "Shared document not found."}, status=404)
    if document.confidential and not can_view_confidential(request.user):
        return Response({"detail": "Shared document not found."}, status=404)
    if request.user and request.user.is_authenticated and can_view_correspondence(request.user):
        return Response(CorrespondenceDocumentSerializer(document).data)
    # Public payload — only the fields needed to render the letter, never
    # internal notes, audit entries or staff identifiers.
    return Response(
        {
            "reference": document.reference,
            "subject": document.subject,
            "language": document.language,
            "direction": document.direction,
            "status": document.status,
            "issued_on": document.issued_on_date().isoformat(),
            "recipient_name": document.recipient_name,
            "recipient_address": document.recipient_address,
            "greeting": document.greeting,
            "body": document.body,
            "closing": document.closing,
            "signatory_name": document.signatory_name,
            "signatory_title": document.signatory_title,
            "city_name": document.city_name,
            "place_of_issuance": document.place_of_issuance,
            "stamp_applied": document.stamp_applied,
            "signature_applied": document.signature_applied,
            "verification_token": str(document.verification_token or ""),
            "page_orientation": document.page_orientation,
            "page_margins": document.page_margins,
            "page_numbering": document.page_numbering,
            "share_expires_at": document.share_expires_at,
            "confidential": bool(document.confidential),
            "identity": identity_for_language(document.language),
        }
    )


# ─────────────────────────── HR document register ───────────────────────────
# Centralized classification over the SAME CorrespondenceDocument records —
# no second document system. See register.py for the 19 categories.


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def register_categories_view(request):
    from correspondence.register import register_categories_payload

    language = request.query_params.get("language") or "en"
    qs = _visible_queryset(request.user)
    counts = {}
    for row in qs.values("register_category", "status"):
        key = row["register_category"]
        if key:
            counts[key] = counts.get(key, 0) + 1
        if row["status"] == DocumentStatus.ARCHIVED:
            counts["archives"] = counts.get("archives", 0) + 1
    if can_approve_correspondence(request.user):
        # The protected archive holds invalidated documents too — the CEO
        # and approver tier see them inside Archives documentaires.
        counts["archives"] = counts.get("archives", 0) + (
            CorrespondenceDocument.objects.filter(voided_at__isnull=False).count()
        )
    return Response(
        {
            "categories": register_categories_payload(language, counts),
            "can_edit": can_edit_correspondence(request.user),
            "can_view_confidential": can_view_confidential(request.user),
            "can_void": can_apply_ceo_signature(request.user),
        }
    )


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def employee_documents_view(request, employee_number):
    """Documents linked to an existing StaffEmployee administrative record."""
    from employees.models import StaffEmployee

    employee = get_object_or_404(StaffEmployee, employee_number=employee_number)
    qs = (
        _visible_queryset(request.user)
        .filter(employee_links__employee=employee)
        .prefetch_related("employee_links__employee")
        .distinct()
    )
    qs = _filter_documents(qs, request.query_params)
    return Response(
        {
            "employee": {
                "id": employee.pk,
                "employee_number": employee.employee_number,
                "full_name": employee.full_name,
                "department": employee.department,
                "job_title": employee.job_title,
            },
            "documents": CorrespondenceDocumentSerializer(qs[:500], many=True).data,
        }
    )


@api_view(["PATCH"])
@permission_classes([CanEditCorrespondence])
def document_register_meta_view(request, pk: int):
    """Reclassification metadata — editable even on issued documents.

    The letter body/status/signatures stay locked; only the register category
    and effective date move. Every change is audit-logged.
    """
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    data = request.data or {}
    from correspondence.register import REGISTER_CATEGORY_KEYS

    updates = {}
    if "register_category" in data:
        value = (data.get("register_category") or "").strip()
        if value and value not in REGISTER_CATEGORY_KEYS:
            return Response({"detail": "Unknown register category."}, status=400)
        updates["register_category"] = value
    if "effective_on" in data:
        raw = data.get("effective_on")
        parsed = _parse_issued_on(raw) if raw else None
        if raw and parsed is None:
            return Response({"detail": "effective_on must be a valid date (YYYY-MM-DD)."}, status=400)
        updates["effective_on"] = parsed
    if not updates:
        return Response({"detail": "Nothing to update."}, status=400)
    previous = {"register_category": document.register_category, "effective_on": document.effective_on}
    for field, value in updates.items():
        setattr(document, field, value)
    document.save(update_fields=list(updates))
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"Register classification updated for {document.reference}",
        actor=request.user,
        details={
            "module": "correspondence",
            "event": "correspondence.register.update",
            "reference": document.reference,
            "previous": {k: str(v) if v else "" for k, v in previous.items()},
            "updated": {k: str(v) if v else "" for k, v in updates.items()},
        },
    )
    return Response(CorrespondenceDocumentSerializer(document).data)


@api_view(["POST", "DELETE"])
@permission_classes([CanEditCorrespondence])
def document_employee_links_view(request, pk: int):
    """Attach/detach a document on an employee's administrative record."""
    from employees.models import StaffEmployee
    from correspondence.models import DocumentEmployeeLink

    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    number = (request.data or {}).get("employee_number") or request.query_params.get("employee_number") or ""
    number = str(number).strip()
    if not number:
        return Response({"detail": "employee_number is required."}, status=400)
    employee = StaffEmployee.objects.filter(employee_number__iexact=number).first()
    if employee is None:
        return Response({"detail": "Employee not found."}, status=404)

    if request.method == "DELETE":
        removed, _ = DocumentEmployeeLink.objects.filter(
            document=document, employee=employee
        ).delete()
        if not removed:
            return Response({"detail": "Document is not linked to this employee."}, status=404)
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document.pk,
            summary=f"{document.reference} unlinked from {employee.employee_number}",
            actor=request.user,
            details={
                "module": "correspondence",
                "event": "correspondence.employee.unlink",
                "reference": document.reference,
                "employee_number": employee.employee_number,
            },
        )
        return Response(status=204)

    link, created = DocumentEmployeeLink.objects.get_or_create(
        document=document, employee=employee, defaults={"linked_by": request.user}
    )
    if created:
        log_audit(
            action="admin_action",
            entity_type="document",
            entity_id=document.pk,
            summary=f"{document.reference} linked to {employee.employee_number}",
            actor=request.user,
            details={
                "module": "correspondence",
                "event": "correspondence.employee.link",
                "reference": document.reference,
                "employee_number": employee.employee_number,
            },
        )
    return Response(CorrespondenceDocumentSerializer(document).data, status=201 if created else 200)
