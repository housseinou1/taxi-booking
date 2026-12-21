from __future__ import annotations

import io
from pathlib import Path
from xml.sax.saxutils import escape

from django.conf import settings
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from correspondence.identity import identity_for_language, letterhead_identifier_line
from correspondence.models import CorrespondenceDocument

GREEN = (0 / 255, 98 / 255, 51 / 255)
GOLD = (1, 196 / 255, 0)
RED = (208 / 255, 28 / 255, 31 / 255)
TEXT = (17 / 255, 24 / 255, 39 / 255)

_FONT_READY = False
_ARIAL = "YalaArial"
_ARIAL_BOLD = "YalaArialBold"


def verification_url(document: CorrespondenceDocument) -> str:
    origin = getattr(settings, "PUBLIC_SITE_ORIGIN", None) or "https://www.yalataxi.live"
    return f"{origin.rstrip('/')}/verify/document/{document.verification_token}"


def _register_fonts() -> None:
    global _FONT_READY
    if _FONT_READY:
        return
    assets = Path(__file__).resolve().parents[1] / "assets"
    candidates = [
        (Path(r"C:\Windows\Fonts\arial.ttf"), Path(r"C:\Windows\Fonts\arialbd.ttf")),
        (assets / "NotoNaskhArabic-Regular.ttf", assets / "NotoNaskhArabic-Regular.ttf"),
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")),
        (Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"), Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf")),
        (Path("/app/academy/fonts/NotoNaskhArabic-Regular.ttf"), Path("/app/academy/fonts/NotoNaskhArabic-Regular.ttf")),
    ]
    for regular, bold in candidates:
        if regular.exists():
            pdfmetrics.registerFont(TTFont(_ARIAL, str(regular)))
            pdfmetrics.registerFont(TTFont(_ARIAL_BOLD, str(bold if bold.exists() else regular)))
            _FONT_READY = True
            return
    _FONT_READY = True


def _font(bold: bool = False) -> str:
    _register_fonts()
    if _ARIAL in pdfmetrics.getRegisteredFontNames():
        return _ARIAL_BOLD if bold else _ARIAL
    return "Times-Bold" if bold else "Times-Roman"


def _shape(text: str, rtl: bool) -> str:
    value = text or ""
    if not rtl or not value:
        return value
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display

        return get_display(arabic_reshaper.reshape(value))
    except Exception:
        return value


def _logo_path() -> Path | None:
    here = Path(__file__).resolve()
    candidates = [
        here.parents[1] / "assets" / "yala-technologies-mauritania-logo.png",
    ]
    for parent in here.parents:
        candidates.append(parent / "frontend" / "public" / "yala-technologies-mauritania-logo.png")
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def _qr_png(payload: str) -> bytes | None:
    try:
        import qrcode
    except Exception:
        return None
    image = qrcode.make(payload)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _wrap(pdf, text: str, font: str, size: float, max_width: float) -> list[str]:
    words = (text or "").split()
    if not words:
        return [""]
    lines = []
    current = ""
    for word in words:
        trial = f"{current} {word}".strip()
        if pdf.stringWidth(trial, font, size) > max_width and current:
            lines.append(current)
            current = word
        else:
            current = trial
    if current:
        lines.append(current)
    return lines


def render_pdf(document: CorrespondenceDocument) -> bytes:
    identity = identity_for_language(document.language)
    rtl = document.language == "ar"
    font = _font()
    font_bold = _font(True)
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    page = 1
    left = 18 * mm
    right = width - 18 * mm
    max_width = width - 36 * mm

    def draw_aligned(text: str, y: float, size: float = 10, bold: bool = False):
        face = font_bold if bold else font
        pdf.setFont(face, size)
        rendered = _shape(text, rtl)
        if rtl:
            pdf.drawRightString(right, y, rendered)
        else:
            pdf.drawString(left, y, rendered)

    def header():
        pdf.setFillColorRGB(*RED)
        pdf.rect(0, height - 8, width, 8, fill=1, stroke=0)
        pdf.setFillColorRGB(*GREEN)
        pdf.rect(0, height - 92, width, 84, fill=1, stroke=0)
        pdf.setFillColorRGB(*GOLD)
        pdf.rect(0, height - 96, width, 4, fill=1, stroke=0)
        logo = _logo_path()
        if logo:
            from reportlab.lib.utils import ImageReader

            pdf.drawImage(ImageReader(str(logo)), 16 * mm, height - 78, 22 * mm, 20 * mm, mask="auto", preserveAspectRatio=True)
        pdf.setFillColorRGB(1, 1, 1)
        text_x = 42 * mm
        pdf.setFont(font_bold, 11)
        pdf.drawString(text_x, height - 28, identity["legal_name"])
        pdf.setFont(font, 9)
        pdf.drawString(text_x, height - 42, _shape(identity["arabic_name"], True))
        pdf.drawString(text_x, height - 54, _shape(identity["address_display"], rtl))
        pdf.drawString(
            text_x,
            height - 66,
            f"{identity['email']}  ·  {identity['website']}",
        )
        identifiers = letterhead_identifier_line(identity)
        if identifiers:
            pdf.drawString(text_x, height - 78, identifiers)

    def footer(page_no: int):
        pdf.setFillColorRGB(*RED)
        pdf.rect(0, 0, width, 18, fill=1, stroke=0)
        pdf.setFillColorRGB(*GOLD)
        pdf.setFont(font, 8)
        pdf.drawString(18 * mm, 7, f"{document.reference}  ·  {identity['legal_name']}")
        pdf.drawRightString(width - 18 * mm, 7, f"Page {page_no}")

    def new_page():
        nonlocal page
        pdf.showPage()
        page += 1
        header()
        footer(page)

    header()
    footer(page)
    y = height - 112
    pdf.setFillColorRGB(*TEXT)
    meta = [
        f"Reference: {document.reference}",
        f"Date: {document.issued_on_date().isoformat()}    Place: {document.place_of_issuance or identity['place_of_issuance_display']}",
        f"To: {document.recipient_name}",
        document.recipient_address,
        f"Subject: {document.subject}",
    ]
    for line in meta:
        if not line:
            continue
        draw_aligned(line, y, 10)
        y -= 14
    y -= 8
    if document.greeting:
        draw_aligned(document.greeting, y, 11)
        y -= 18

    for paragraph in (document.body or "").splitlines() or [""]:
        shaped_source = paragraph
        for line in _wrap(pdf, shaped_source, font, 11, max_width):
            if y < 110:
                new_page()
                y = height - 112
                pdf.setFillColorRGB(*TEXT)
            draw_aligned(line, y, 11)
            y -= 15
        y -= 4

    if document.closing:
        y -= 8
        draw_aligned(document.closing, y, 11)
        y -= 20
    if document.attachments_note:
        draw_aligned(f"Attachments: {document.attachments_note}", y, 9)
        y -= 16

    if y < 118:
        new_page()
        y = height - 112

    pdf.setFillColorRGB(*TEXT)
    draw_aligned(identity["signatory"]["name"], 104, 10, bold=True)
    draw_aligned(identity["signatory_role"], 94, 9)
    draw_aligned(identity["signatory_profession"], 84, 9)
    for index, contact in enumerate(identity.get("signatory_contact") or []):
        draw_aligned(contact, 74 - index * 10, 9)
    pdf.rect(18 * mm, 28, 55 * mm, 22, stroke=1, fill=0)
    pdf.setFont(font, 8)
    pdf.drawString(20 * mm, 36, "Signature applied" if document.signature_applied else "Signature reserved")
    pdf.rect(80 * mm, 28, 40 * mm, 22, stroke=1, fill=0)
    pdf.drawString(82 * mm, 36, "Stamp applied" if document.stamp_applied else "Stamp reserved")

    qr = _qr_png(verification_url(document))
    if qr:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(ImageReader(io.BytesIO(qr)), width - 42 * mm, 28, 24 * mm, 24 * mm, mask="auto")

    pdf.setTitle(f"{document.reference} — {document.subject}")
    pdf.save()
    return buffer.getvalue()


def render_word(document: CorrespondenceDocument) -> bytes:
    identity = identity_for_language(document.language)
    rtl = 'dir="rtl"' if document.language == "ar" else ""
    signature_line = (
        "Authorized signature applied after explicit CEO authorization"
        if document.signature_applied
        else "Space reserved for the official signature"
    )
    stamp_line = (
        "Official company stamp applied after explicit authorization"
        if document.stamp_applied
        else "Space reserved for the company stamp"
    )
    html = f"""<html {rtl}><head><meta charset="utf-8"><title>{escape(document.reference)}</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; color: #111827; }}
.head {{ background:#006233; color:#fff; padding:16px; border-bottom:4px solid #FFC400; }}
.flag {{ height:8px; background:#D01C1F; }}
.foot {{ background:#D01C1F; color:#FFC400; padding:8px 16px; }}
</style></head>
<body>
<div class="flag"></div>
<div class="head">
  <div style="font-size:18px;font-weight:700">{escape(identity['legal_name'])}</div>
  <div>{escape(identity['arabic_name'])}</div>
  <div>{escape(identity['address_display'])}</div>
  <div>{escape(identity['email'])} · {escape(identity['website'])}</div>
  {f"<div>{escape(letterhead_identifier_line(identity))}</div>" if letterhead_identifier_line(identity) else ""}
</div>
<p><strong>Reference:</strong> {escape(document.reference)}<br>
<strong>Date:</strong> {escape(document.issued_on_date().isoformat())} · <strong>Place:</strong> {escape(document.place_of_issuance)}</p>
<p><strong>To:</strong> {escape(document.recipient_name)}<br>{escape(document.recipient_address)}</p>
<p><strong>Subject:</strong> {escape(document.subject)}</p>
<p>{escape(document.greeting)}</p>
<p>{escape(document.body).replace(chr(10), '<br>')}</p>
<p>{escape(document.closing)}</p>
<p><strong>{escape(identity['signatory']['name'])}</strong><br>{escape(identity['signatory_role'])}<br>{escape(identity['signatory_profession'])}<br>{'<br>'.join(escape(line) for line in (identity.get('signatory_contact') or []))}</p>
<p>{escape(signature_line)}<br>{escape(stamp_line)}</p>
<p>Verify: {escape(verification_url(document))}</p>
<div class="foot">{escape(document.reference)} · Page 1</div>
</body></html>"""
    return html.encode("utf-8")


def render_blank_letterhead_pdf(language: str = "en") -> bytes:
    identity = identity_for_language(language)
    rtl = language == "ar"
    font = _font()
    font_bold = _font(True)
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    left = 18 * mm
    right = width - 18 * mm

    pdf.setFillColorRGB(*RED)
    pdf.rect(0, height - 8, width, 8, fill=1, stroke=0)
    pdf.setFillColorRGB(*GREEN)
    pdf.rect(0, height - 92, width, 84, fill=1, stroke=0)
    pdf.setFillColorRGB(*GOLD)
    pdf.rect(0, height - 96, width, 4, fill=1, stroke=0)
    logo = _logo_path()
    if logo:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(ImageReader(str(logo)), 16 * mm, height - 78, 22 * mm, 20 * mm, mask="auto", preserveAspectRatio=True)
    pdf.setFillColorRGB(1, 1, 1)
    text_x = 42 * mm
    pdf.setFont(font_bold, 11)
    pdf.drawString(text_x, height - 28, identity["legal_name"])
    pdf.setFont(font, 9)
    pdf.drawString(text_x, height - 42, _shape(identity["arabic_name"], True))
    pdf.drawString(text_x, height - 54, _shape(identity["address_display"], rtl))
    pdf.drawString(text_x, height - 66, f"{identity['email']}  ·  {identity['website']}")
    identifiers = letterhead_identifier_line(identity)
    if identifiers:
        pdf.drawString(text_x, height - 78, identifiers)

    pdf.setFillColorRGB(*RED)
    pdf.rect(0, 0, width, 18, fill=1, stroke=0)
    pdf.setFillColorRGB(*GOLD)
    pdf.setFont(font, 8)
    pdf.drawString(18 * mm, 7, identity["legal_name"])
    pdf.drawRightString(width - 18 * mm, 7, "Page 1")

    pdf.setFillColorRGB(*TEXT)
    face = font_bold
    pdf.setFont(face, 10)
    name_rendered = _shape(identity["signatory"]["name"], rtl)
    if rtl:
        pdf.drawRightString(right, 104, name_rendered)
        pdf.setFont(font, 9)
        pdf.drawRightString(right, 94, _shape(identity["signatory_role"], rtl))
        pdf.drawRightString(right, 84, _shape(identity["signatory_profession"], rtl))
        for index, contact in enumerate(identity.get("signatory_contact") or []):
            pdf.drawRightString(right, 74 - index * 10, _shape(contact, rtl))
    else:
        pdf.drawString(left, 104, name_rendered)
        pdf.setFont(font, 9)
        pdf.drawString(left, 94, identity["signatory_role"])
        pdf.drawString(left, 84, identity["signatory_profession"])
        for index, contact in enumerate(identity.get("signatory_contact") or []):
            pdf.drawString(left, 74 - index * 10, contact)

    pdf.setTitle(f"{identity['legal_name']} — Official Letterhead")
    pdf.save()
    return buffer.getvalue()


def render_blank_letterhead_word(language: str = "en") -> bytes:
    identity = identity_for_language(language)
    rtl = 'dir="rtl"' if language == "ar" else ""
    html = f"""<html {rtl}><head><meta charset="utf-8"><title>{escape(identity['legal_name'])} — Letterhead</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; color: #111827; }}
.head {{ background:#006233; color:#fff; padding:16px; border-bottom:4px solid #FFC400; }}
.flag {{ height:8px; background:#D01C1F; }}
.foot {{ background:#D01C1F; color:#FFC400; padding:8px 16px; }}
</style></head>
<body>
<div class="flag"></div>
<div class="head">
  <div style="font-size:18px;font-weight:700">{escape(identity['legal_name'])}</div>
  <div>{escape(identity['arabic_name'])}</div>
  <div>{escape(identity['address_display'])}</div>
  <div>{escape(identity['email'])} · {escape(identity['website'])}</div>
  {f"<div>{escape(letterhead_identifier_line(identity))}</div>" if letterhead_identifier_line(identity) else ""}
</div>
<p style="min-height:480px"></p>
<p><strong>{escape(identity['signatory']['name'])}</strong><br>{escape(identity['signatory_role'])}<br>{escape(identity['signatory_profession'])}<br>{'<br>'.join(escape(line) for line in (identity.get('signatory_contact') or []))}</p>
<div class="foot">{escape(identity['legal_name'])} · Page 1</div>
</body></html>"""
    return html.encode("utf-8")
