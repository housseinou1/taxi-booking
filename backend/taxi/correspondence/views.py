from __future__ import annotations

import csv
import uuid

from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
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
    can_configure_company_identity,
    can_edit_correspondence,
    can_view_confidential,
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
    return Response({"detail": str(exc)}, status=exc.status)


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
    qs = CorrespondenceDocument.objects.all()
    if not can_view_confidential(user):
        qs = qs.filter(confidential=False)
    return qs


@api_view(["GET", "PUT", "PATCH"])
@permission_classes([CanConfigureCompanyIdentity])
def identity_view(request):
    language = request.query_params.get("language") or (request.data or {}).get("language") or "en"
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
    language = request.query_params.get("language") or "en"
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
            {"id": row.id, "kind": "employee", "name": getattr(row, "full_name", "") or str(row)}
            for row in StaffEmployee.objects.all()[:200]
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
            }
            for row in DriverProfile.objects.select_related("user")[:200]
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
            }
            for row in AmbassadorIdentity.objects.select_related("user")[:200]
        ]
    except Exception:
        ambassadors = []
    return Response(
        {
            "cities": cities,
            "employees": employees,
            "drivers": drivers,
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
        qs = qs.filter(recipient_name__icontains=recipient)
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
    language = request.query_params.get("language") or "en"
    payload = render_blank_letterhead_pdf(language)
    response = HttpResponse(payload, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="yala-letterhead-{language}.pdf"'
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def letterhead_word_view(request):
    language = request.query_params.get("language") or "en"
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

    artwork = Path(settings.PROTECTED_MEDIA_ROOT) / "brand" / "stamp.png"
    if not artwork.is_file():
        raise Http404("Official stamp artwork is not stored on this server.")
    return FileResponse(open(artwork, "rb"), content_type="image/png")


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
        qs = _filter_documents(_visible_queryset(request.user), request.query_params)
        return Response(CorrespondenceDocumentSerializer(qs[:500], many=True).data)

    data = request.data or {}
    category = data.get("category") or "administration"
    template_key = data.get("template_key") or ""
    template = template_by_key(template_key)
    document = CorrespondenceDocument.objects.create(
        reference=allocate_reference(category),
        direction=data.get("direction") or "outgoing",
        category=category,
        template_key=template_key,
        department=data.get("department") or "",
        language=data.get("language") or "en",
        subject=data.get("subject") or (template["subjects"]["en"] if template else "Official letter"),
        recipient_name=data.get("recipient_name") or "",
        recipient_address=data.get("recipient_address") or "",
        recipient_kind=data.get("recipient_kind") or "",
        recipient_record_id=str(data.get("recipient_record_id") or ""),
        city_name=data.get("city_name") or "",
        place_of_issuance=data.get("place_of_issuance") or "Nouakchott",
        greeting=data.get("greeting") or "",
        body=data.get("body") or (template["bodies"][data.get("language") or "en"] if template else ""),
        closing=data.get("closing") or "",
        attachments_note=data.get("attachments_note") or "",
        ceo_required=bool(template["ceo_required"]) if template else bool(data.get("ceo_required")),
        confidential=bool(data.get("confidential")),
        created_by=request.user,
    )
    issued_on = _parse_issued_on(data.get("issued_on"))
    if issued_on:
        document.issued_on = issued_on
        document.save(update_fields=["issued_on"])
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


@api_view(["GET", "PATCH"])
@permission_classes([CanEditCorrespondence])
def document_detail_view(request, pk: int):
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    if request.method == "GET":
        return Response(CorrespondenceDocumentSerializer(document).data)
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
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    payload = render_pdf(document)
    response = HttpResponse(payload, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{document.reference}.pdf"'
    return response


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def document_word_view(request, pk: int):
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    payload = render_word(document)
    response = HttpResponse(payload, content_type="application/msword")
    response["Content-Disposition"] = f'attachment; filename="{document.reference}.doc"'
    return response


@api_view(["POST"])
@permission_classes([CanEditCorrespondence])
def document_share_view(request, pk: int):
    document = get_object_or_404(_visible_queryset(request.user), pk=pk)
    if document.status not in {DocumentStatus.ISSUED, DocumentStatus.ARCHIVED}:
        return Response({"detail": "Only issued documents can be shared."}, status=409)
    document.share_token = uuid.uuid4()
    document.save(update_fields=["share_token", "updated_at"])
    log_audit(
        action="admin_action",
        entity_type="document",
        entity_id=document.pk,
        summary=f"Share token issued for {document.reference}",
        actor=request.user,
        details={"module": "correspondence", "event": "correspondence.share", "reference": document.reference},
    )
    return Response({"share_path": f"/admin/correspondence/shared/{document.share_token}"})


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


@api_view(["GET"])
@permission_classes([AllowAny])
def verify_document_view(request, token):
    document = CorrespondenceDocument.objects.filter(verification_token=token).first()
    if not document or document.status not in {
        DocumentStatus.ISSUED,
        DocumentStatus.SIGNED,
        DocumentStatus.ARCHIVED,
    }:
        return Response({"authentic": False, "detail": "Document not found or not issued."}, status=404)
    payload = {
        "authentic": True,
        "reference": document.reference,
        "status": document.status,
        "issued_on": document.issued_on_date().isoformat(),
        "company": identity_for_language(document.language)["legal_name"],
        "confidential": bool(document.confidential),
    }
    if not document.confidential:
        payload["subject"] = document.subject
    return Response(payload)


@api_view(["GET"])
@permission_classes([CanViewCorrespondence])
def shared_document_view(request, token):
    document = CorrespondenceDocument.objects.filter(share_token=token).first()
    if not document or document.status not in {DocumentStatus.ISSUED, DocumentStatus.ARCHIVED}:
        return Response({"detail": "Shared document not found."}, status=404)
    if document.confidential and not can_view_confidential(request.user):
        return Response({"detail": "Shared document not found."}, status=404)
    return Response(CorrespondenceDocumentSerializer(document).data)
