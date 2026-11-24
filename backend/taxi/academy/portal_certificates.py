"""Public Academy portal — certificates (orders, paid download)."""

from __future__ import annotations

import io

from django.contrib import messages
from django.http import FileResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from academy import academy_service
from academy.models import Certificate, CertificatePrintOrder
from academy.services import certificate_pdf as certificate_pdf_service

from .portal_common import portal_context, student_required


@student_required
def portal_certificates(request):
    certificates = (
        Certificate.objects.filter(enrollment__user=request.user)
        .select_related("enrollment__course")
        .order_by("-created_at")
    )
    orders = CertificatePrintOrder.objects.filter(ordered_by=request.user).select_related(
        "certificate__enrollment__course"
    )
    return render(
        request,
        "academy/portal/certificates.html",
        portal_context(
            request,
            certificates=certificates,
            orders=orders,
            prices=CertificatePrintOrder.PRICE_BY_TYPE,
        ),
    )


@student_required
@require_POST
def portal_order_certificate(request, cert_id):
    cert = get_object_or_404(Certificate, pk=cert_id, enrollment__user=request.user)
    order_type = (request.POST.get("order_type") or "").strip()
    method = (request.POST.get("payment_method") or "bankily").strip().lower()
    try:
        order = academy_service.create_certificate_order(
            certificate=cert,
            ordered_by=request.user,
            payment_method=method,
            order_type=order_type,
        )
    except (academy_service.PrintOrderError, ValueError) as exc:
        messages.error(request, str(exc))
        return redirect("academy:portal-certificates")
    messages.info(
        request,
        f"Order {order.payment_reference} created for {order.price_mru} MRU. "
        "Electronic payment is not activated yet — no money has been taken and the "
        "document remains locked until a verified payment is received.",
    )
    return redirect("academy:portal-certificates")


@student_required
def portal_download_certificate(request, cert_id):
    cert = get_object_or_404(Certificate, pk=cert_id, enrollment__user=request.user)
    if cert.status != "active":
        messages.error(request, "This certificate is not active.")
        return redirect("academy:portal-certificates")
    if not cert.digital_paid:
        messages.error(
            request,
            "Payment required: the digital certificate costs "
            f"{CertificatePrintOrder.PRICE_DIGITAL_MRU} MRU. Purchase it first.",
        )
        return redirect("academy:portal-certificates")
    payload = certificate_pdf_service.build_academy_certificate_pdf(cert)
    return FileResponse(
        io.BytesIO(payload),
        as_attachment=True,
        filename=f"{cert.certificate_number}.pdf",
        content_type="application/pdf",
    )
