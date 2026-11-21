"""Academy course certificate PDF — server-side (ReportLab).

Generated per request from live ``Certificate`` data — never cached, never
served from a public media URL. The document carries the approved
green-and-gold Mauritanian design:

* Official YALA Technologies — Mauritania logo.
* Mauritanian national flag (green field, yellow crescent & star, red stripes).
* Elegant gold certificate border (ornamental double frame).
* YALA Academy identification.
* Green, gold, red, navy-blue and white colour palette.
* Professional typography.
* Gold Academy seal.
* Official CEO signature and personalised CEO stamp.
* Unique certificate identification number (YALA-ACA-YEAR-UNIQUEID).
* QR code for online verification.
"""

from __future__ import annotations

import io
import math
from pathlib import Path

from django.conf import settings

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from employees.models import IdCardOfficialSettings
from employees.services import ceo_signature_storage

PAGE_W, PAGE_H = landscape(A4)

YALA_GREEN = HexColor("#0a3d2a")
YALA_GREEN_ACCENT = HexColor("#00a651")
YALA_GOLD = HexColor("#d4a017")
YALA_GOLD_LIGHT = HexColor("#f5e6b8")
YALA_RED = HexColor("#ce1126")
YALA_INK = HexColor("#0f172a")
YALA_MUTED = HexColor("#475569")
YALA_PAPER = HexColor("#fffdf6")
YALA_WHITE = HexColor("#ffffff")

FLAG_GREEN = HexColor("#009E4B")
FLAG_GOLD = HexColor("#FCD116")
FLAG_RED = HexColor("#CE1126")

_LOGO_PATH = (
    Path(__file__).resolve().parent.parent.parent
    / "employees"
    / "assets"
    / "yala_logo.png"
)


def _verify_url(cert) -> str:
    base = str(getattr(settings, "FRONTEND_URL", "") or "").rstrip("/")
    return f"{base}/academy/verify/{cert.verification_token}"


def _qr_image(cert, box_size: int = 6) -> ImageReader:
    import qrcode

    qr = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=box_size,
        border=2,
    )
    qr.add_data(_verify_url(cert))
    qr.make(fit=True)
    buffer = io.BytesIO()
    qr.make_image(fill_color="black", back_color="white").save(buffer, format="PNG")
    buffer.seek(0)
    return ImageReader(buffer)


def _ceo_signature_reader() -> ImageReader | None:
    settings_row = IdCardOfficialSettings.load()
    if not settings_row.ceo_signature_key:
        return None
    try:
        with ceo_signature_storage.open_ceo_signature(
            settings_row.ceo_signature_key
        ) as fh:
            return ImageReader(io.BytesIO(fh.read()))
    except Exception:
        return None


def _ceo_stamp_reader() -> ImageReader | None:
    settings_row = IdCardOfficialSettings.load()
    if not getattr(settings_row, "ceo_stamp_key", ""):
        return None
    try:
        with ceo_signature_storage.open_ceo_signature(settings_row.ceo_stamp_key) as fh:
            return ImageReader(io.BytesIO(fh.read()))
    except Exception:
        return None



def _draw_mauritanian_flag(pdf, x, y, w, h) -> None:
    pdf.saveState()
    pdf.setFillColor(FLAG_RED)
    pdf.rect(x, y + h - h * 0.06, w, h * 0.06, stroke=0, fill=1)
    pdf.rect(x, y, w, h * 0.06, stroke=0, fill=1)
    pdf.setFillColor(FLAG_GREEN)
    pdf.rect(x + w * 0.06, y + h * 0.06, w * 0.88, h * 0.88, stroke=0, fill=1)
    cx = x + w * 0.5
    cy = y + h * 0.5
    crescent_r = min(w, h) * 0.14
    star_r = min(w, h) * 0.08
    pdf.setFillColor(FLAG_GOLD)
    pdf.circle(cx - crescent_r * 0.2, cy, crescent_r, stroke=0, fill=1)
    pdf.setFillColor(FLAG_GREEN)
    pdf.circle(cx + crescent_r * 0.1, cy, crescent_r * 0.85, stroke=0, fill=1)
    pdf.setFillColor(FLAG_GOLD)
    _draw_star(pdf, cx + crescent_r * 0.55, cy, star_r)
    pdf.restoreState()


def _draw_star(pdf, cx, cy, r) -> None:
    pdf.saveState()
    pdf.translate(cx, cy)
    pdf.rotate(-90)
    p = pdf.beginPath()
    p.moveTo(r, 0)
    for i in range(1, 10):
        angle = math.radians(36 * i)
        radius = r if i % 2 == 0 else r * 0.4
        p.lineTo(radius * math.cos(angle), radius * math.sin(angle))
    p.close()
    pdf.drawPath(p, stroke=0, fill=1)
    pdf.restoreState()


def _frame(pdf) -> None:
    pdf.saveState()
    pdf.setFillColor(YALA_PAPER)
    pdf.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)

    frame_w = 8 * mm
    pdf.setStrokeColor(YALA_GOLD)
    pdf.setLineWidth(frame_w)
    pdf.rect(frame_w / 2, frame_w / 2, PAGE_W - frame_w, PAGE_H - frame_w, stroke=1, fill=0)

    inner_w = 2 * mm
    pdf.setStrokeColor(YALA_GOLD)
    pdf.setLineWidth(inner_w)
    pdf.rect(
        frame_w + inner_w / 2,
        frame_w + inner_w / 2,
        PAGE_W - 2 * frame_w - inner_w,
        PAGE_H - 2 * frame_w - inner_w,
        stroke=1,
        fill=0,
    )

    corner_size = 25 * mm
    corners = [
        (frame_w, frame_w),
        (PAGE_W - frame_w - corner_size, frame_w),
        (frame_w, PAGE_H - frame_w - corner_size),
        (PAGE_W - frame_w - corner_size, PAGE_H - frame_w - corner_size),
    ]
    for cx, cy in corners:
        pdf.setStrokeColor(YALA_GOLD)
        pdf.setLineWidth(2)
        pdf.rect(cx, cy, corner_size, corner_size, stroke=1, fill=0)
        pdf.setFillColor(YALA_GREEN)
        pdf.circle(cx + corner_size / 2, cy + corner_size / 2, 3 * mm, stroke=0, fill=1)

    band_h = 4 * mm
    pdf.setFillColor(FLAG_RED)
    pdf.rect(frame_w, PAGE_H - frame_w - band_h, PAGE_W - 2 * frame_w, band_h, stroke=0, fill=1)
    pdf.setFillColor(FLAG_GREEN)
    pdf.rect(frame_w, PAGE_H - frame_w - band_h - 1 * mm, PAGE_W - 2 * frame_w, 1 * mm, stroke=0, fill=1)
    pdf.setFillColor(FLAG_RED)
    pdf.rect(frame_w, frame_w, PAGE_W - 2 * frame_w, band_h, stroke=0, fill=1)
    pdf.setFillColor(FLAG_GREEN)
    pdf.rect(frame_w, frame_w + band_h, PAGE_W - 2 * frame_w, 1 * mm, stroke=0, fill=1)

    pdf.restoreState()


def _draw_seal(pdf, cx, cy, radius) -> None:
    pdf.saveState()
    pdf.setStrokeColor(YALA_GOLD)
    pdf.setLineWidth(1.6)
    pdf.circle(cx, cy, radius, stroke=1, fill=0)
    pdf.setLineWidth(0.8)
    pdf.circle(cx, cy, radius - 2.4 * mm, stroke=1, fill=0)
    pdf.setFillColor(YALA_GREEN)
    pdf.setFont("Helvetica-Bold", 7.5)
    pdf.drawCentredString(cx, cy + 1.2 * mm, "YALA")
    pdf.setFont("Helvetica", 4.8)
    pdf.drawCentredString(cx, cy - 2.6 * mm, "ACADEMY SEAL")
    pdf.restoreState()


def _invalid_stamp(pdf, status) -> None:
    pdf.saveState()
    pdf.setFillColor(HexColor("#dc2626"))
    pdf.setFont("Helvetica-Bold", 40)
    pdf.setFillAlpha(0.15)
    pdf.translate(PAGE_W / 2, PAGE_H / 2)
    pdf.rotate(-30)
    pdf.drawCentredString(0, 0, status.upper())
    pdf.setFillAlpha(1)
    pdf.restoreState()



def _asset_reader(filefield) -> ImageReader | None:
    """Open a protected media image for PDF embedding (internal, never a URL)."""
    try:
        if not filefield:
            return None
        with filefield.open("rb") as fh:
            return ImageReader(io.BytesIO(fh.read()))
    except Exception:
        return None


def _signature_image():
    """CEO handwritten signature — prefer the authorized ceo_signature asset,
    fall back to the legacy ID-card settings storage."""
    try:
        from ceo_signature.models import CeoSigningAsset

        asset = (
            CeoSigningAsset.objects.filter(kind="signature", is_active=True)
            .order_by("-created_at")
            .first()
        )
        if asset:
            reader = _asset_reader(asset.image)
            if reader:
                return reader
    except Exception:
        pass
    try:
        return _ceo_signature_reader()
    except Exception:
        return None


_BUNDLED_STAMP_PATH = (
    Path(__file__).resolve().parent.parent.parent
    / "ceo_signature"
    / "assets"
    / "ceo-official-stamp.png"
)


def _stamp_image():
    """CEO official stamp — prefer ceo_signature app asset (approved design),
    fall back to legacy ID-card settings storage, then the bundled approved stamp."""
    try:
        from ceo_signature.models import CeoSigningAsset

        asset = (
            CeoSigningAsset.objects.filter(kind="stamp", is_active=True)
            .order_by("-created_at")
            .first()
        )
        if asset:
            reader = _asset_reader(asset.image)
            if reader:
                return reader
    except Exception:
        pass
    try:
        reader = _ceo_stamp_reader()
        if reader:
            return reader
    except Exception:
        pass
    if _BUNDLED_STAMP_PATH.is_file():
        try:
            return ImageReader(str(_BUNDLED_STAMP_PATH))
        except Exception:
            return None
    return None


def _logo_reader() -> ImageReader | None:
    try:
        if _LOGO_PATH.exists():
            return ImageReader(str(_LOGO_PATH))
    except Exception:
        pass
    return None


def build_academy_certificate_pdf(cert) -> bytes:
    """Render the approved YALA Academy certificate (A4 landscape) as PDF bytes.

    Called per request from a live ``Certificate`` row — never cached, never
    exposed at a public path. Revoked/suspended/expired certs render with a
    translucent status watermark so a leaked PDF cannot masquerade as valid.
    """
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=(PAGE_W, PAGE_H))
    pdf.setTitle(f"{cert.certificate_number} — YALA Academy")
    pdf.setAuthor("YALA Technologies — Mauritania")

    _frame(pdf)

    cx = PAGE_W / 2
    margin = 16 * mm

    # ── Header: logo left, flag right ────────────────────────────
    top = PAGE_H - margin - 8 * mm
    logo = _logo_reader()
    if logo:
        pdf.drawImage(logo, margin + 4 * mm, top - 14 * mm,
                      width=34 * mm, height=17 * mm,
                      preserveAspectRatio=True, mask="auto")
    flag_w, flag_h = 22 * mm, 13 * mm
    _draw_mauritanian_flag(pdf, PAGE_W - margin - flag_w - 4 * mm,
                           top - flag_h + 2 * mm, flag_w, flag_h)

    pdf.setFillColor(YALA_INK)
    pdf.setFont("Helvetica-Bold", 20)
    pdf.drawCentredString(cx, top - 2 * mm, "YALA Technologies")
    pdf.setFillColor(YALA_RED)
    pdf.setFont("Helvetica-BoldOblique", 13)
    pdf.drawCentredString(cx, top - 9 * mm, "— Mauritania —")

    # Academy pill
    pill_w, pill_h = 62 * mm, 9 * mm
    pdf.setFillColor(YALA_GREEN)
    pdf.roundRect(cx - pill_w / 2, top - 20 * mm, pill_w, pill_h, pill_h / 2, stroke=0, fill=1)
    pdf.setFillColor(YALA_GOLD)
    pdf.setFont("Helvetica-Bold", 11)
    pdf.drawCentredString(cx, top - 17.2 * mm, "YALA  Academy")

    pdf.setFillColor(YALA_MUTED)
    pdf.setFont("Helvetica", 9)
    pdf.drawCentredString(cx, top - 26 * mm, "Training & Professional Development")

    # ── Title ────────────────────────────────────────────────────
    pdf.setFillColor(YALA_INK)
    pdf.setFont("Times-BoldItalic", 34)
    pdf.drawCentredString(cx, top - 40 * mm, "Certificate of Completion")

    band_w = 52 * mm
    pdf.setFillColor(YALA_GOLD)
    pdf.rect(cx - band_w / 2, top - 49.5 * mm, band_w, 6.5 * mm, stroke=0, fill=1)
    pdf.setFillColor(YALA_INK)
    pdf.setFont("Times-Italic", 10)
    pdf.drawCentredString(cx, top - 47.6 * mm, "This is to certify that")

    # ── Recipient ────────────────────────────────────────────────
    pdf.setFillColor(YALA_INK)
    pdf.setFont("Times-BoldItalic", 26)
    pdf.drawCentredString(cx, top - 62 * mm, cert.learner_name)
    pdf.setStrokeColor(YALA_GOLD)
    pdf.setLineWidth(0.7)
    pdf.line(cx - 55 * mm, top - 65.5 * mm, cx + 55 * mm, top - 65.5 * mm)

    pdf.setFillColor(YALA_MUTED)
    pdf.setFont("Times-Italic", 11)
    pdf.drawCentredString(
        cx, top - 73 * mm,
        "has successfully completed the training and passed the final examination in",
    )

    # ── Course banner ────────────────────────────────────────────
    cb_w, cb_h = 150 * mm, 11 * mm
    pdf.setFillColor(YALA_GREEN)
    pdf.roundRect(cx - cb_w / 2, top - 87 * mm, cb_w, cb_h, 2 * mm, stroke=0, fill=1)
    pdf.setFillColor(YALA_WHITE)
    pdf.setFont("Helvetica-Bold", 15)
    pdf.drawCentredString(cx, top - 83.4 * mm, cert.course_title)

    # ── Completion date / issuance date / final score ────────────
    score = cert.final_score_pct
    score_txt = f"Final Score: {score}%" if score is not None else "Final Score: —"
    completed = getattr(getattr(cert, "enrollment", None), "completed_at", None)
    completed_date = completed.date() if completed else cert.issue_date
    pdf.setFillColor(YALA_INK)
    pdf.setFont("Helvetica-Bold", 10.5)
    pdf.drawCentredString(cx - 72 * mm, top - 98 * mm,
                          f"Completion Date: {completed_date.strftime('%B %d, %Y')}")
    pdf.drawCentredString(cx, top - 98 * mm,
                          f"Issuance Date: {cert.issue_date.strftime('%B %d, %Y')}")
    pdf.drawCentredString(cx + 72 * mm, top - 98 * mm, score_txt)

    pdf.setFillColor(YALA_MUTED)
    pdf.setFont("Times-Italic", 8.6)
    pdf.drawCentredString(
        cx, top - 107 * mm,
        "This certificate is issued by YALA Technologies — Mauritania, in recognition of the",
    )
    pdf.drawCentredString(
        cx, top - 111 * mm,
        "successful completion of the required training and assessment.",
    )

    # ── Bottom row: QR+number | seal | signature+stamp ───────────
    bottom_y = margin + 26 * mm

    qr = _qr_image(cert)
    qr_size = 22 * mm
    pdf.drawImage(qr, margin + 6 * mm, bottom_y, qr_size, qr_size, mask="auto")
    pdf.setFillColor(YALA_GREEN_ACCENT)
    pdf.setFont("Helvetica-Bold", 6.4)
    pdf.drawCentredString(margin + 6 * mm + qr_size / 2, bottom_y - 3 * mm,
                          "Verify Certificate")

    pdf.setFillColor(YALA_INK)
    pdf.setFont("Helvetica-Bold", 8.2)
    pdf.drawString(margin + 34 * mm, bottom_y + 4 * mm, "Certificate No.")
    pdf.setFont("Helvetica-Bold", 9.6)
    pdf.drawString(margin + 34 * mm, bottom_y, cert.certificate_number)

    _draw_seal(pdf, cx, bottom_y + 8 * mm, 12 * mm)

    sig = _signature_image()
    stamp = _stamp_image()
    right_x = PAGE_W - margin - 62 * mm

    pdf.setFont("Times-BoldItalic", 11)
    pdf.setFillColor(YALA_INK)
    pdf.drawRightString(PAGE_W - margin - 6 * mm, bottom_y + 9 * mm,
                        "Housseinou Sakho")
    pdf.setFont("Helvetica", 7.6)
    pdf.drawRightString(PAGE_W - margin - 6 * mm, bottom_y + 4.4 * mm,
                        "Chief Executive Officer (CEO)")
    try:
        from .cv_pdf import _ensure_arabic_font, _shape

        pdf.setFont(_ensure_arabic_font(), 8.4)
        pdf.drawRightString(PAGE_W - margin - 6 * mm, bottom_y,
                            _shape("الرئيس المدير العام", "ar"))
    except Exception:
        pass

    if sig:
        pdf.drawImage(sig, right_x, bottom_y + 8 * mm,
                      width=30 * mm, height=14 * mm,
                      preserveAspectRatio=True, mask="auto")
    if stamp:
        pdf.drawImage(stamp, right_x - 26 * mm, bottom_y - 2 * mm,
                      width=24 * mm, height=24 * mm,
                      preserveAspectRatio=True, mask="auto")

    # ── Status watermark (non-active certs) ──────────────────────
    if cert.status != "active":
        _invalid_stamp(pdf, cert.status)

    pdf.showPage()
    pdf.save()
    buffer.seek(0)
    return buffer.getvalue()
