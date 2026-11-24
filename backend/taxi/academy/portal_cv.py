"""Public Academy portal — professional CV generator (300 MRU, pay-to-download)."""

from __future__ import annotations

import io

from django.contrib import messages
from django.http import FileResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from academy.models import CVDocument
from academy.services import cv_extract, cv_pdf
from academy.services.cv_service import CVPaymentError, CV_PRICE_MRU, create_cv_payment

from .portal_common import portal_context, student_required

MAX_CV_BYTES = 5 * 1024 * 1024


@student_required
def portal_cv(request):
    cvs = CVDocument.objects.filter(user=request.user).order_by("-created_at")
    return render(
        request,
        "academy/portal/cv.html",
        portal_context(
            request,
            cvs=cvs,
            templates=dict(CVDocument.TEMPLATE_CHOICES),
            languages=dict(CVDocument.LANGUAGE_CHOICES),
        ),
    )


@student_required
@require_POST
def portal_cv_upload(request):
    upload = request.FILES.get("file")
    if upload is None:
        messages.error(request, "Choose a PDF or DOCX file to upload.")
        return redirect("academy:portal-cv")
    ext = upload.name.rsplit(".", 1)[-1].lower() if "." in upload.name else ""
    if ext not in {"pdf", "docx"}:
        messages.error(request, "Only PDF or DOCX files are accepted.")
        return redirect("academy:portal-cv")
    if upload.size > MAX_CV_BYTES:
        messages.error(request, "The file exceeds the 5 MB limit.")
        return redirect("academy:portal-cv")
    header = upload.read(8)
    upload.seek(0)
    if ext == "pdf" and not header.startswith(b"%PDF"):
        messages.error(request, "The file is not a valid PDF.")
        return redirect("academy:portal-cv")
    if ext == "docx" and not header.startswith(b"PK"):
        messages.error(request, "The file is not a valid DOCX.")
        return redirect("academy:portal-cv")

    template = (request.POST.get("template") or "classic").lower()
    language = (request.POST.get("language") or "en").lower()
    if template not in dict(CVDocument.TEMPLATE_CHOICES):
        template = "classic"
    if language not in dict(CVDocument.LANGUAGE_CHOICES):
        language = "en"

    cv = CVDocument.objects.create(
        user=request.user,
        original_file=upload,
        original_filename=upload.name[:255],
        file_format=ext,
        template=template,
        language=language,
    )
    try:
        with cv.original_file.open("rb") as handle:
            cv.extracted_data = cv_extract.extract_and_organize(handle, ext)
        cv.save(update_fields=["extracted_data"])
    except cv_extract.CVExtractError as exc:
        cv.extracted_data = {"name": "", "emails": [], "phones": [], "sections": {}, "other": []}
        cv.save(update_fields=["extracted_data"])
        messages.warning(request, f"CV uploaded but text extraction needs review: {exc}")
    else:
        messages.success(request, f"CV {cv.cv_number} uploaded. Preview it for free.")
    return redirect("academy:portal-cv")


@student_required
def portal_cv_preview(request, cv_id):
    cv = get_object_or_404(CVDocument, pk=cv_id, user=request.user)
    payload = cv_pdf.generate_cv_pdf(
        cv.extracted_data, template=cv.template, language=cv.language, watermark=True
    )
    return FileResponse(
        io.BytesIO(payload),
        as_attachment=False,
        filename=f"{cv.cv_number}-preview.pdf",
        content_type="application/pdf",
    )


@student_required
@require_POST
def portal_cv_pay(request, cv_id):
    cv = get_object_or_404(CVDocument, pk=cv_id, user=request.user)
    provider = (request.POST.get("provider") or "bankily").strip().lower()
    if provider == "masrvi":
        provider = "masravi"
    if provider not in {"bankily", "masravi", "sedad"}:
        messages.error(request, "Choose Bankily, Masravi or Sedad.")
        return redirect("academy:portal-cv")
    try:
        payment, created = create_cv_payment(cv=cv, ordered_by=request.user, provider=provider)
    except CVPaymentError as exc:
        messages.error(request, str(exc))
        return redirect("academy:portal-cv")
    messages.info(
        request,
        f"Payment intent {payment.payment_reference} ({payment.price_mru} MRU) "
        f"{'created' if created else 'already pending'} via {payment.provider}. "
        "Electronic payment is not activated yet — no money has been taken and the "
        "professional CV stays locked until a verified payment is received.",
    )
    return redirect("academy:portal-cv")


@student_required
def portal_cv_download(request, cv_id):
    cv = get_object_or_404(CVDocument, pk=cv_id, user=request.user)
    if cv.status != "paid":
        messages.error(
            request,
            f"Payment required: the professional CV costs {CV_PRICE_MRU} MRU. "
            "Complete the payment to unlock the download.",
        )
        return redirect("academy:portal-cv")
    payload = cv_pdf.generate_cv_pdf(
        cv.extracted_data, template=cv.template, language=cv.language, watermark=False
    )
    return FileResponse(
        io.BytesIO(payload),
        as_attachment=True,
        filename=f"{cv.cv_number}.pdf",
        content_type="application/pdf",
    )
