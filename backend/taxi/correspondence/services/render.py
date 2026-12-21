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

from correspondence.identity import identity_for_language
from correspondence.models import CorrespondenceDocument, DocumentStatus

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
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")),
        (Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"), Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf")),
        # Arabic-only fonts: last resort — they lack Latin glyphs entirely.
        (Path("/app/academy/fonts/NotoNaskhArabic-Regular.ttf"), Path("/app/academy/fonts/NotoNaskhArabic-Regular.ttf")),
        (assets / "NotoNaskhArabic-Regular.ttf", assets / "NotoNaskhArabic-Regular.ttf"),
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


def stamp_artwork_path() -> Path | None:
    """Official stamp artwork — protected backend storage, never public static."""
    try:
        from django.conf import settings

        protected = Path(settings.PROTECTED_MEDIA_ROOT) / "brand" / "stamp.png"
        if protected.is_file():
            return protected
    except Exception:
        pass
    packaged = Path(__file__).resolve().parents[1] / "assets" / "company-stamp.png"
    if packaged.is_file():
        return packaged
    return None


INVALIDATED_LABEL = {
    "en": "CANCELLED — INVALID DOCUMENT",
    "fr": "ANNULÉ — DOCUMENT INVALIDE",
    "ar": "ملغى — وثيقة غير صالحة",
}


def _is_invalidated(document: CorrespondenceDocument) -> bool:
    """Cancelled/rejected documents must never look like valid stamped letters."""
    return document.status in {DocumentStatus.CANCELLED}


def _stamp_visible(document: CorrespondenceDocument) -> bool:
    return bool(document.stamp_applied) and not _is_invalidated(document)


def signature_artwork_bytes() -> bytes | None:
    """Official CEO signature artwork from protected storage — never public.

    The verified asset is the one authorized through the centralized CEO
    signature administration (employee ID-card official settings).
    """
    try:
        from employees.models import IdCardOfficialSettings
        from employees.services import ceo_signature_storage

        row = IdCardOfficialSettings.objects.filter(pk=IdCardOfficialSettings.SINGLETON_PK).first()
        key = getattr(row, "ceo_signature_key", "") or ""
        if not key:
            return None
        with ceo_signature_storage.open_ceo_signature(key) as handle:
            return handle.read()
    except Exception:
        return None


def _signature_visible(document: CorrespondenceDocument) -> bool:
    return bool(document.signature_applied) and not _is_invalidated(document)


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
        if _is_invalidated(document):
            pdf.saveState()
            try:
                pdf.setFillAlpha(0.12)
            except Exception:
                pass
            pdf.setFillColorRGB(0.82, 0.11, 0.12)
            pdf.setFont(font_bold, 56)
            pdf.translate(width / 2, height / 2)
            pdf.rotate(45)
            pdf.drawCentredString(0, 0, _shape(INVALIDATED_LABEL.get(document.language, INVALIDATED_LABEL["en"]), rtl))
            pdf.restoreState()
        logo = _logo_path()
        if logo:
            from reportlab.lib.utils import ImageReader

            pdf.drawImage(
                ImageReader(str(logo)),
                18 * mm,
                height - 33 * mm,
                23 * mm,
                23 * mm,
                mask="auto",
                preserveAspectRatio=True,
            )
        pdf.setFillColorRGB(*GREEN)
        text_center = (41 * mm + right) / 2
        pdf.setFont(font_bold, 11.5)
        pdf.drawCentredString(text_center, height - 11 * mm, identity["legal_name"])
        pdf.setFont(font, 10.5)
        pdf.drawCentredString(text_center, height - 16.5 * mm, _shape(identity["arabic_name"], True))
        pdf.setFont(font_bold, 9.5)
        pdf.drawCentredString(text_center, height - 22 * mm, "DIRECTION GÉNÉRALE")
        pdf.setFont(font, 9.5)
        pdf.drawCentredString(text_center, height - 27.5 * mm, _shape("الإدارة العامة", True))
        pdf.setFillColorRGB(*GOLD)
        pdf.rect(18 * mm, height - 32 * mm, width - 36 * mm, 1 * mm, fill=1, stroke=0)

    def footer(page_no: int):
        pdf.setFillColorRGB(*GREEN)
        pdf.rect(18 * mm, 21 * mm, width - 36 * mm, 0.6 * mm, fill=1, stroke=0)
        pdf.setFont(font_bold, 9)
        pdf.drawCentredString(width / 2, 17 * mm, identity["legal_name"])
        pdf.setFont(font, 8.5)
        pdf.drawCentredString(width / 2, 13 * mm, f"Adresse : {identity['address']['fr']}")
        pdf.drawCentredString(
            width / 2,
            9 * mm,
            f"Téléphone : {identity['phone']}    ·    Courriel : {identity['email']}",
        )
        pdf.drawCentredString(width / 2, 5 * mm, f"Site web : {identity['website']}")
        pdf.drawRightString(width - 18 * mm, 2 * mm, f"Page {page_no}")

    def new_page():
        nonlocal page
        pdf.showPage()
        page += 1
        header()
        footer(page)

    header()
    footer(page)
    y = height - 118
    pdf.setFillColorRGB(*TEXT)
    labels = identity["labels"]
    meta = [
        (f"{labels['reference']} {document.reference}", False),
        (
            f"{labels['date']} {document.issued_on_date().isoformat()}    "
            f"{labels['place']} {document.place_of_issuance or identity['place_of_issuance_display']}",
            False,
        ),
        (f"{labels['to']} {document.recipient_name}", False),
        (document.recipient_address, False),
        (f"{labels['subject']} {document.subject}", True),
    ]
    for line, bold in meta:
        if not line:
            continue
        draw_aligned(line, y, 10, bold=bold)
        y -= 14
    y -= 8
    if document.greeting:
        draw_aligned(document.greeting, y, 11)
        y -= 18

    for paragraph in (document.body or "").splitlines() or [""]:
        shaped_source = paragraph
        for line in _wrap(pdf, shaped_source, font, 11, max_width):
            if y < 195:
                new_page()
                y = height - 108
                pdf.setFillColorRGB(*TEXT)
            draw_aligned(line, y, 11)
            y -= 15
        y -= 4

    if document.closing:
        y -= 8
        draw_aligned(document.closing, y, 11)
        y -= 20
    if document.attachments_note:
        draw_aligned(f"{labels['attachments']} {document.attachments_note}", y, 9)
        y -= 16

    if y < 200:
        new_page()
        y = height - 108

    pdf.setFillColorRGB(*TEXT)
    draw_aligned(identity["signatory"]["name"], 152, 10, bold=True)
    draw_aligned(identity["signatory_role"], 142, 9)
    draw_aligned(identity["signatory_profession"], 132, 9)

    # Final authorized letters carry the real signature artwork and the
    # official 42mm stamp — no placeholder boxes. Drafts keep reserved areas.
    stamp_d = 42 * mm
    sig_w = 46 * mm
    sig_x = right - sig_w if rtl else left
    stamp_x = left if rtl else right - stamp_d
    qr_x = left + stamp_d + 8 * mm if rtl else stamp_x - 26 * mm

    signature_img = signature_artwork_bytes() if _signature_visible(document) else None
    if signature_img:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(io.BytesIO(signature_img)),
            sig_x,
            62,
            sig_w,
            16 * mm,
            mask="auto",
            preserveAspectRatio=True,
            anchor="sw",
        )
    elif _signature_visible(document):
        pdf.setFont(font, 8)
        pdf.drawString(sig_x + 2 * mm, 84, _shape(labels["signature_applied"], rtl))
    else:
        pdf.setStrokeColorRGB(*GREEN)
        pdf.rect(sig_x, 72, sig_w, 24, stroke=1, fill=0)
        pdf.setFillColorRGB(*TEXT)
        pdf.setFont(font, 8)
        pdf.drawString(sig_x + 2 * mm, 82, _shape(labels["signature_reserved"], rtl))

    stamp_img = stamp_artwork_path() if _stamp_visible(document) else None
    if stamp_img:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(str(stamp_img)),
            stamp_x,
            64,
            stamp_d,
            stamp_d,
            mask="auto",
            preserveAspectRatio=True,
        )
    else:
        pdf.setStrokeColorRGB(*GREEN)
        pdf.rect(stamp_x + 6 * mm, 72, stamp_d - 12 * mm, 26, stroke=1, fill=0)
        pdf.setFillColorRGB(*TEXT)
        pdf.setFont(font, 8)
        pdf.drawString(
            stamp_x + 8 * mm,
            82,
            _shape(labels["stamp_reserved"], rtl),
        )

    qr = _qr_png(verification_url(document))
    if qr:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(ImageReader(io.BytesIO(qr)), qr_x, 88, 20 * mm, 20 * mm, mask="auto")

    pdf.setTitle(f"{document.reference} — {document.subject}")
    pdf.save()
    return buffer.getvalue()


def render_word(document: CorrespondenceDocument) -> bytes:
    identity = identity_for_language(document.language)
    labels = identity["labels"]
    rtl = 'dir="rtl"' if document.language == "ar" else ""
    signature_line = labels["signature_applied"] if document.signature_applied else labels["signature_reserved"]
    stamp_img = stamp_artwork_path() if _stamp_visible(document) else None
    invalidated_banner = ""
    if _is_invalidated(document):
        invalidated_banner = (
            '<p style="border:3px solid #D01C1F;color:#D01C1F;font-weight:700;'
            'font-size:20px;text-align:center;padding:10px;letter-spacing:2px">'
            f'{escape(INVALIDATED_LABEL.get(document.language, INVALIDATED_LABEL["en"]))}</p>'
        )
    stamp_markup = ""
    if stamp_img:
        import base64

        stamp_markup = (
            f'<img src="data:image/png;base64,{base64.b64encode(stamp_img.read_bytes()).decode()}" '
            f'alt="" width="160" style="float:{"left" if document.language == "ar" else "right"};margin:4px 0 4px 16px">'
        )
    elif not _stamp_visible(document):
        stamp_markup = f"<br>{escape(labels['stamp_reserved'])}"
    signature_markup = ""
    signature_img = signature_artwork_bytes() if _signature_visible(document) else None
    if signature_img:
        import base64

        signature_markup = (
            f'<img src="data:image/png;base64,{base64.b64encode(signature_img).decode()}" '
            'alt="" width="170" style="display:block;margin:4px 0">'
        )
    elif not _signature_visible(document):
        signature_markup = escape(signature_line)
    logo = _logo_path()
    logo_img = ""
    if logo:
        import base64

        logo_img = (
            f'<img src="data:image/png;base64,{base64.b64encode(logo.read_bytes()).decode()}" '
            'alt="" width="66" style="float:left;margin-right:14px">'
        )
    html = f"""<html {rtl}><head><meta charset="utf-8"><title>{escape(document.reference)}</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; color: #111827; }}
.head {{ color:#006233; padding:6px 0 10px; border-bottom:3px solid #FFC400; text-align:center; }}
.head img {{ display:block; }}
.foot {{ border-top:2px solid #006233; color:#006233; padding:6px 0; text-align:center; font-size:11px; line-height:1.4; }}
</style></head>
<body>
{invalidated_banner}
<div class="head">
  {logo_img}
  <div style="font-size:15px;font-weight:700">{escape(identity['legal_name'])}</div>
  <div style="font-size:14px">{escape(identity['arabic_name'])}</div>
  <div style="font-size:12.5px;font-weight:700">DIRECTION GÉNÉRALE</div>
  <div style="font-size:12.5px">الإدارة العامة</div>
</div>
<p><strong>{escape(labels['reference'])}</strong> {escape(document.reference)}<br>
<strong>{escape(labels['date'])}</strong> {escape(document.issued_on_date().isoformat())} · <strong>{escape(labels['place'])}</strong> {escape(document.place_of_issuance)}</p>
<p><strong>{escape(labels['to'])}</strong> {escape(document.recipient_name)}<br>{escape(document.recipient_address)}</p>
<p><strong>{escape(labels['subject'])} {escape(document.subject)}</strong></p>
<p>{escape(document.greeting)}</p>
<p>{escape(document.body).replace(chr(10), '<br>')}</p>
<p>{escape(document.closing)}</p>
<p><strong>{escape(identity['signatory']['name'])}</strong><br>{escape(identity['signatory_role'])}<br>{escape(identity['signatory_profession'])}</p>
<p>{stamp_markup}{signature_markup}</p>
<div style="clear:both"></div>
<p>Verify: {escape(verification_url(document))}</p>
<div class="foot"><strong>{escape(identity['legal_name'])}</strong><br>Adresse : {escape(identity['address']['fr'])}<br>Téléphone : {escape(identity['phone'])} &nbsp;·&nbsp; Courriel : {escape(identity['email'])}<br>Site web : {escape(identity['website'])}</div>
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

    logo = _logo_path()
    if logo:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(str(logo)),
            18 * mm,
            height - 33 * mm,
            23 * mm,
            23 * mm,
            mask="auto",
            preserveAspectRatio=True,
        )
    pdf.setFillColorRGB(*GREEN)
    text_center = (41 * mm + right) / 2
    pdf.setFont(font_bold, 11.5)
    pdf.drawCentredString(text_center, height - 11 * mm, identity["legal_name"])
    pdf.setFont(font, 10.5)
    pdf.drawCentredString(text_center, height - 16.5 * mm, _shape(identity["arabic_name"], True))
    pdf.setFont(font_bold, 9.5)
    pdf.drawCentredString(text_center, height - 22 * mm, "DIRECTION GÉNÉRALE")
    pdf.setFont(font, 9.5)
    pdf.drawCentredString(text_center, height - 27.5 * mm, _shape("الإدارة العامة", True))
    pdf.setFillColorRGB(*GOLD)
    pdf.rect(18 * mm, height - 32 * mm, width - 36 * mm, 1 * mm, fill=1, stroke=0)

    pdf.setFillColorRGB(*GREEN)
    pdf.rect(18 * mm, 21 * mm, width - 36 * mm, 0.6 * mm, fill=1, stroke=0)
    pdf.setFont(font_bold, 9)
    pdf.drawCentredString(width / 2, 17 * mm, identity["legal_name"])
    pdf.setFont(font, 8.5)
    pdf.drawCentredString(width / 2, 13 * mm, f"Adresse : {identity['address']['fr']}")
    pdf.drawCentredString(
        width / 2,
        9 * mm,
        f"Téléphone : {identity['phone']}    ·    Courriel : {identity['email']}",
    )
    pdf.drawCentredString(width / 2, 5 * mm, f"Site web : {identity['website']}")
    pdf.drawRightString(width - 18 * mm, 2 * mm, "Page 1")

    pdf.setTitle(f"{identity['legal_name']} — Official Letterhead")
    pdf.save()
    return buffer.getvalue()


def render_blank_letterhead_word(language: str = "en") -> bytes:
    identity = identity_for_language(language)
    rtl = 'dir="rtl"' if language == "ar" else ""
    logo = _logo_path()
    logo_img = ""
    if logo:
        import base64

        logo_img = (
            f'<img src="data:image/png;base64,{base64.b64encode(logo.read_bytes()).decode()}" '
            'alt="" width="66" style="float:left;margin-right:14px">'
        )
    html = f"""<html {rtl}><head><meta charset="utf-8"><title>{escape(identity['legal_name'])} — Letterhead</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; color: #111827; }}
.head {{ color:#006233; padding:6px 0 10px; border-bottom:3px solid #FFC400; text-align:center; }}
.head img {{ display:block; }}
.foot {{ border-top:2px solid #006233; color:#006233; padding:6px 0; text-align:center; font-size:11px; line-height:1.4; }}
</style></head>
<body>
<div class="head">
  {logo_img}
  <div style="font-size:15px;font-weight:700">{escape(identity['legal_name'])}</div>
  <div style="font-size:14px">{escape(identity['arabic_name'])}</div>
  <div style="font-size:12.5px;font-weight:700">DIRECTION GÉNÉRALE</div>
  <div style="font-size:12.5px">الإدارة العامة</div>
</div>
<p style="min-height:480px"></p>
<div class="foot"><strong>{escape(identity['legal_name'])}</strong><br>Adresse : {escape(identity['address']['fr'])}<br>Téléphone : {escape(identity['phone'])} &nbsp;·&nbsp; Courriel : {escape(identity['email'])}<br>Site web : {escape(identity['website'])}</div>
</body></html>"""
    return html.encode("utf-8")
