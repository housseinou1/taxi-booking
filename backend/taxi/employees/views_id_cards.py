"""Employee ID card management dashboards and official CEO signature."""

from __future__ import annotations

import io
from datetime import timedelta

from django.db.models import Q
from django.http import FileResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import FileUploadParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from employees.models import CardStatus, EmployeeIDCard, IdCardOfficialSettings
from employees.permissions import IsEmployeeAdministrator, IsHrManager, IsHrStaff
from employees.services import ceo_signature_storage
from employees.services.audit import log_employee_event
from employees.services.card_pdf import build_cards_pdf
from employees.services.card_print import (
    BULK_PRINT_LIMIT,
    load_ceo_signature_bytes,
    load_employee_assets,
    print_blocker,
)
from employees.services.id_card_dashboard import build_id_card_dashboard
from employees.views import _qr_png_bytes
from employees.services.signature_storage import SignatureValidationError


class IdCardDashboardView(APIView):
    """GET — HR identification-card KPIs (actual database aggregates)."""

    permission_classes = [IsHrStaff]

    def get(self, request):
        return Response(build_id_card_dashboard())


def _effective_status(card) -> str:
    """A VALID card past its expiry is reported as expired, never as valid."""
    if card.status == CardStatus.VALID and card.is_expired():
        return CardStatus.EXPIRED
    return card.status


class IdCardRegisterView(APIView):
    """GET — searchable register of every ID card (the full card history).

    Each row is one physical card with its status, validity window and the card it
    replaced or was replaced by, so a card's whole life is traceable. HR Staff tier.
    Query: ``search`` (employee name/number or card number), ``status``
    (valid|expired|suspended|damaged|lost|revoked|replaced|deactivated), ``limit`` (max 500).
    """

    permission_classes = [IsHrStaff]

    def get(self, request):
        params = request.query_params
        cards = EmployeeIDCard.objects.select_related(
            "employee", "previous_card", "replaced_by"
        ).order_by("-created_at")

        search = (params.get("search") or "").strip()
        if search:
            cards = cards.filter(
                Q(card_number__icontains=search)
                | Q(employee__employee_number__icontains=search)
                | Q(employee__full_name__icontains=search)
            )

        wanted = (params.get("status") or "").strip()
        now = timezone.now()
        if wanted == CardStatus.EXPIRED:
            cards = cards.filter(
                Q(status=CardStatus.EXPIRED) | Q(status=CardStatus.VALID, expires_at__lte=now)
            )
        elif wanted == CardStatus.VALID:
            cards = cards.filter(status=CardStatus.VALID).filter(
                Q(expires_at__isnull=True) | Q(expires_at__gt=now)
            )
        elif wanted in CardStatus.values:
            cards = cards.filter(status=wanted)

        try:
            limit = min(max(int(params.get("limit", 200)), 1), 500)
        except (TypeError, ValueError):
            limit = 200

        rows = []
        soon = now + timedelta(days=30)
        for card in cards[:limit]:
            effective = _effective_status(card)
            rows.append(
                {
                    "id": card.id,
                    "card_number": card.card_number,
                    "employee_number": card.employee.employee_number,
                    "employee_name": card.employee.full_name,
                    "department": card.employee.department,
                    "has_photo": bool(card.employee.photo_key),
                    "status": effective,
                    "is_valid": card.is_valid(),
                    "issued_at": card.issued_at,
                    "expires_at": card.expires_at,
                    "expires_soon": bool(
                        effective == CardStatus.VALID and card.expires_at and card.expires_at <= soon
                    ),
                    "renewal_count": card.renewal_count,
                    "previous_card_number": card.previous_card.card_number if card.previous_card_id else "",
                    "replaced_by_number": card.replaced_by.card_number if card.replaced_by_id else "",
                    "printable": bool(effective == CardStatus.VALID and card.employee.photo_key),
                }
            )
        log_employee_event(
            request,
            event="card.register_access",
            summary="Opened the ID card register",
            entity_type="id_card",
            entity_id="register",
            details={"rows": len(rows)},
        )
        return Response({"count": len(rows), "results": rows})


class IdCardVerifyView(APIView):
    """POST — check a card from the admin console (HR Staff tier, audited).

    ``value`` may be a card number, the text read from a QR code (a signed token) or a
    bare QR identifier. The answer always reflects the card's CURRENT state, so a
    suspended, lost, revoked, replaced or expired card is never reported as valid. The
    public verification endpoint stays disabled; this lookup requires a signed-in HR user.
    """

    permission_classes = [IsHrStaff]

    def post(self, request):
        import uuid as uuid_module

        from employees.services import card_verification, verification_tokens

        value = str(request.data.get("value") or "").strip()
        if not value or len(value) > 2000:
            return Response({"detail": "Enter a card number or scan the QR code."}, status=400)

        card, reason = None, ""
        base = EmployeeIDCard.objects.select_related("employee")
        if verification_tokens.looks_like_token(value):
            try:
                payload = verification_tokens.validate_token(value)
                card = base.filter(qr_uuid=payload.get("u")).first()
            except verification_tokens.TokenError as exc:
                reason = exc.code
        else:
            card = base.filter(card_number__iexact=value).first()
            if card is None:
                try:
                    card = base.filter(qr_uuid=uuid_module.UUID(value)).first()
                except ValueError:
                    card = None

        if card is None:
            log_employee_event(
                request,
                event="card.verify",
                summary="Card verification found no matching card",
                entity_type="id_card",
                entity_id="lookup",
            )
            return Response({"found": False, "result": "unknown", "reason": reason})

        result = card_verification._result_for_card(card)
        card_verification._record_scan(
            card,
            result,
            ip_address=request.META.get("REMOTE_ADDR"),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
            token_mode="hr_lookup",
        )
        log_employee_event(
            request,
            event="card.verify",
            summary=f"Verified ID card {card.card_number}: {result}",
            entity_type="id_card",
            entity_id=card.card_number,
            details={"result": result},
        )
        return Response(
            {
                "found": True,
                "result": result,
                "is_valid": result == "valid",
                "card_number": card.card_number,
                "employee_number": card.employee.employee_number,
                "employee_name": card.employee.full_name,
                "department": card.employee.department,
                "job_title": card.employee.job_title,
                "issued_at": card.issued_at,
                "expires_at": card.expires_at,
            }
        )


class IdCardBulkPdfView(APIView):
    """POST — one PDF with several ID cards (front then back for each card).

    HR Manager tier and above. All-or-nothing: if any selected card is not currently
    valid, has no holder photograph, or the official CEO signature has not been
    authorized, nothing is printed and the response lists what blocks printing. Every
    printed card is recorded in the audit trail.
    """

    permission_classes = [IsHrManager]

    def post(self, request):
        raw_ids = request.data.get("card_ids")
        if not isinstance(raw_ids, list) or not raw_ids:
            return Response({"detail": "Select at least one ID card to print."}, status=400)
        try:
            ids = sorted({int(value) for value in raw_ids})
        except (TypeError, ValueError):
            return Response({"detail": "Card selection is not valid."}, status=400)
        if len(ids) > BULK_PRINT_LIMIT:
            return Response(
                {"detail": f"At most {BULK_PRINT_LIMIT} cards can be printed at once."},
                status=400,
            )

        cards = list(EmployeeIDCard.objects.select_related("employee").filter(pk__in=ids))
        if len(cards) != len(ids):
            return Response({"detail": "One or more selected cards were not found."}, status=404)

        ceo_signature = load_ceo_signature_bytes()
        if ceo_signature is None:
            return Response(
                {
                    "detail": "The official CEO signature must be authorized before cards are printed.",
                    "code": "ceo_signature_required",
                },
                status=status.HTTP_409_CONFLICT,
            )

        entries, blocked = [], []
        for card in cards:
            photo_bytes, signature_bytes = load_employee_assets(card.employee)
            reason = print_blocker(card, photo_bytes=photo_bytes)
            if reason:
                blocked.append({"card_number": card.card_number, "reason": reason})
                continue
            entries.append(
                {
                    "employee": card.employee,
                    "card": card,
                    "qr_png": _qr_png_bytes(card),
                    "photo_bytes": photo_bytes,
                    "signature_bytes": signature_bytes,
                    "ceo_signature_bytes": ceo_signature,
                }
            )
        if blocked:
            return Response(
                {
                    "detail": "Some selected cards cannot be printed.",
                    "code": "cards_not_printable",
                    "blocked": blocked,
                },
                status=status.HTTP_409_CONFLICT,
            )

        pdf_bytes = build_cards_pdf(entries)
        for entry in entries:
            log_employee_event(
                request,
                event="card.bulk_print",
                summary=f"Printed ID card {entry['card'].card_number} in a batch of {len(entries)}",
                entity_type="id_card",
                entity_id=entry["card"].card_number,
                details={
                    "employee_number": entry["employee"].employee_number,
                    "batch_size": len(entries),
                },
            )
        response = FileResponse(
            io.BytesIO(pdf_bytes),
            content_type="application/pdf",
            filename=f"yala-id-cards-{timezone.now():%Y%m%d-%H%M}.pdf",
        )
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class CeoIdCardSignatureView(APIView):
    """GET/POST — official CEO signature asset for printed ID cards."""

    parser_classes = [MultiPartParser, FileUploadParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsEmployeeAdministrator()]
        return [IsHrStaff()]

    def get(self, request):
        settings_row = IdCardOfficialSettings.load()
        has = bool(settings_row.ceo_signature_key)
        payload = {
            "has_signature": has,
            "authorized_at": settings_row.authorized_at,
            "authorized_by": getattr(settings_row.authorized_by, "username", None),
        }
        if has and request.query_params.get("preview") == "1":
            try:
                with ceo_signature_storage.open_ceo_signature(settings_row.ceo_signature_key) as fh:
                    data = fh.read()
            except FileNotFoundError:
                payload["has_signature"] = False
                return Response(payload)
            from django.http import FileResponse

            return FileResponse(
                io.BytesIO(data),
                content_type="image/png",
            )
        return Response(payload)

    def post(self, request):
        upload = request.FILES.get("file")
        if not upload:
            return Response(
                {"detail": "A signature image file is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        raw = upload.read()
        settings_row = IdCardOfficialSettings.load()
        try:
            if settings_row.ceo_signature_key:
                new_key = ceo_signature_storage.replace_ceo_signature(
                    settings_row.ceo_signature_key, raw
                )
            else:
                new_key = ceo_signature_storage.save_ceo_signature(raw)
        except SignatureValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        settings_row.ceo_signature_key = new_key
        settings_row.authorized_at = timezone.now()
        settings_row.authorized_by = request.user
        settings_row.save(
            update_fields=[
                "ceo_signature_key",
                "authorized_at",
                "authorized_by",
                "updated_at",
            ]
        )
        log_employee_event(
            request,
            event="employee.ceo_signature_authorize",
            summary="Authorized official CEO signature for employee ID cards",
            entity_type="id_card",
            entity_id="ceo_signature",
            details={"key_prefix": new_key[:8]},
        )
        return Response(
            {
                "detail": "CEO signature saved.",
                "has_signature": True,
                "authorized_at": settings_row.authorized_at,
            }
        )
