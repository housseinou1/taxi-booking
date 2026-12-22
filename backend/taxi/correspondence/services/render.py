from __future__ import annotations

import io
from pathlib import Path
from xml.sax.saxutils import escape

import re

from django.conf import settings
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Frame, Paragraph

from correspondence.identity import identity_for_language
from correspondence.models import CorrespondenceDocument, DocumentStatus
from correspondence.services.richtext import body_blocks, sanitize_body_html

GREEN = (0 / 255, 98 / 255, 51 / 255)
GOLD = (1, 196 / 255, 0)
RED = (208 / 255, 28 / 255, 31 / 255)
TEXT = (17 / 255, 24 / 255, 39 / 255)

_FONT_READY = False
_ARIAL = "YalaArial"
_ARIAL_BOLD = "YalaArialBold"
_ARIAL_ITALIC = "YalaArialItalic"
_ARIAL_BOLDITALIC = "YalaArialBoldItalic"


def verification_url(document: CorrespondenceDocument) -> str:
    origin = getattr(settings, "PUBLIC_SITE_ORIGIN", None) or "https://www.yalataxi.live"
    return f"{origin.rstrip('/')}/verify/document/{document.verification_token}"


def _register_fonts() -> None:
    global _FONT_READY
    if _FONT_READY:
        return
    assets = Path(__file__).resolve().parents[1] / "assets"
    candidates = [
        (
            Path(r"C:\Windows\Fonts\arial.ttf"),
            Path(r"C:\Windows\Fonts\arialbd.ttf"),
            Path(r"C:\Windows\Fonts\ariali.ttf"),
            Path(r"C:\Windows\Fonts\arialbi.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"),
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf"),
        ),
        # Arabic-only fonts: last resort — they lack Latin glyphs entirely.
        (Path("/app/academy/fonts/NotoNaskhArabic-Regular.ttf"),) * 4,
        (assets / "NotoNaskhArabic-Regular.ttf",) * 4,
    ]
    for regular, bold, italic, bold_italic in candidates:
        if regular.exists():
            pdfmetrics.registerFont(TTFont(_ARIAL, str(regular)))
            pdfmetrics.registerFont(TTFont(_ARIAL_BOLD, str(bold if bold.exists() else regular)))
            pdfmetrics.registerFont(TTFont(_ARIAL_ITALIC, str(italic if italic.exists() else regular)))
            pdfmetrics.registerFont(TTFont(_ARIAL_BOLDITALIC, str(bold_italic if bold_italic.exists() else bold if bold.exists() else regular)))
            _FONT_READY = True
            return
    _FONT_READY = True


def _font(bold: bool = False, italic: bool = False) -> str:
    _register_fonts()
    if _ARIAL in pdfmetrics.getRegisteredFontNames():
        if bold and italic:
            return _ARIAL_BOLDITALIC
        if italic:
            return _ARIAL_ITALIC
        return _ARIAL_BOLD if bold else _ARIAL
    if bold and italic:
        return "Times-BoldItalic"
    if italic:
        return "Times-Italic"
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

# Preliminary documents — drafts, pending approval, approved and signed —
# are exportable for review, but must never look like a final issued letter.
PRELIMINARY_LABEL = {
    "en": "DRAFT — NOT ISSUED",
    "fr": "BROUILLON — NON ÉMIS",
    "ar": "مسودة — غير صادرة",
}


def _is_invalidated(document: CorrespondenceDocument) -> bool:
    """Cancelled/rejected documents must never look like valid stamped letters."""
    return document.status in {DocumentStatus.CANCELLED}


def _is_preliminary(document: CorrespondenceDocument) -> bool:
    """Only issued/archived letters are final; everything before issuance —
    including approved and signed — is a preliminary draft."""
    return document.status not in {
        DocumentStatus.ISSUED,
        DocumentStatus.ARCHIVED,
        DocumentStatus.CANCELLED,
    }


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


_DEFAULT_PLACES = {"nouakchott", "نواكشوط"}

_MONTHS = {
    "en": [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    ],
    "fr": [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre",
    ],
    "ar": [
        "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
        "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
    ],
}


def _place_date_line(document: CorrespondenceDocument, identity: dict, code: str) -> str:
    """Localized 'place, date' line — e.g. 'Nouakchott, le 21 décembre 2026'."""
    issued = document.issued_on_date()
    place = (document.place_of_issuance or "").strip()
    # The stored default is the generic city name — always render it in the
    # document language; an explicitly different place is kept verbatim.
    if not place or place.lower() in _DEFAULT_PLACES:
        place = identity["place_of_issuance_display"]
    months = _MONTHS.get(code, _MONTHS["en"])
    if code == "fr":
        return f"{place}, le {issued.day} {months[issued.month - 1]} {issued.year}"
    if code == "ar":
        return f"{place}، {issued.day} {months[issued.month - 1]} {issued.year}"
    return f"{place}, {months[issued.month - 1]} {issued.day}, {issued.year}"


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
    font_italic = _font(italic=True)
    font_bolditalic = _font(bold=True, italic=True)
    buffer = io.BytesIO()
    page_size = landscape(A4) if getattr(document, "page_orientation", "portrait") == "landscape" else A4
    pdf = canvas.Canvas(buffer, pagesize=page_size)
    width, height = page_size
    page = 1
    margin = {"narrow": 15 * mm, "normal": 20 * mm, "wide": 25 * mm}.get(
        getattr(document, "page_margins", "normal"), 20 * mm
    )
    left = margin
    right = width - margin
    max_width = width - 2 * margin

    def draw_aligned(text: str, y: float, size: float = 10, bold: bool = False, italic: bool = False):
        face = font_bolditalic if bold and italic else font_italic if italic else font_bold if bold else font
        pdf.setFont(face, size)
        rendered = _shape(text, rtl)
        if rtl:
            pdf.drawRightString(right, y, rendered)
        else:
            pdf.drawString(left, y, rendered)

    # Decode the letterhead artwork once — header() runs on every page and a
    # fresh ImageReader would re-decompress the PNG for each continuation.
    from reportlab.lib.utils import ImageReader

    _logo = _logo_path()
    logo_reader = ImageReader(str(_logo)) if _logo else None

    def header():
        if _is_invalidated(document) or _is_preliminary(document):
            pdf.saveState()
            try:
                pdf.setFillAlpha(0.12)
            except Exception:
                pass
            if _is_invalidated(document):
                pdf.setFillColorRGB(0.82, 0.11, 0.12)
                label = INVALIDATED_LABEL.get(document.language, INVALIDATED_LABEL["en"])
            else:
                # Muted neutral tone — a draft marking must be legible without
                # masquerading as the red invalidation banner.
                pdf.setFillColorRGB(0.32, 0.40, 0.36)
                label = PRELIMINARY_LABEL.get(document.language, PRELIMINARY_LABEL["en"])
            pdf.setFont(font_bold, 56)
            pdf.translate(width / 2, height / 2)
            pdf.rotate(45)
            pdf.drawCentredString(0, 0, _shape(label, rtl))
            pdf.restoreState()
        if logo_reader:
            pdf.drawImage(
                logo_reader,
                left,
                height - 28.5 * mm,
                21 * mm,
                21 * mm,
                mask="auto",
                preserveAspectRatio=True,
            )
        pdf.setFillColorRGB(*GREEN)
        text_center = (left + 21 * mm + right) / 2
        pdf.setFont(font_bolditalic, 11)
        pdf.drawCentredString(text_center, height - 10 * mm, identity["legal_name"])
        pdf.setFont(font, 10)
        pdf.drawCentredString(text_center, height - 14.5 * mm, _shape(identity["arabic_name"], True))
        pdf.setFont(font_italic, 9)
        pdf.drawCentredString(text_center, height - 19 * mm, "DIRECTION GÉNÉRALE")
        pdf.setFont(font, 9)
        pdf.drawCentredString(text_center, height - 23.5 * mm, _shape("الإدارة العامة", True))
        pdf.setFillColorRGB(*GOLD)
        pdf.rect(left, height - 27.5 * mm, right - left, 0.8 * mm, fill=1, stroke=0)

    def footer(page_no: int):
        labels = identity["labels"]
        # Arabic is never artificially slanted — regular face for RTL documents.
        name_face = font_bold if rtl else font_bolditalic
        info_face = font if rtl else font_italic
        # Every footer line keeps its glyph bottoms ≥5.5mm above the paper
        # edge (baselines ≥6.6mm) so physical printers never clip it.
        pdf.setFillColorRGB(*GREEN)
        pdf.rect(left, 20.2 * mm, right - left, 0.5 * mm, fill=1, stroke=0)
        pdf.setFont(name_face, 9)
        pdf.drawCentredString(width / 2, 16.8 * mm, _shape(identity["legal_name"], rtl))
        pdf.setFont(info_face, 8)
        mark = "\u200e" if rtl else ""
        pdf.drawCentredString(
            width / 2, 13.4 * mm, _shape(f"{labels['footer_address']} {mark}{identity['address']['fr']}{mark}", rtl)
        )
        pdf.drawCentredString(
            width / 2,
            10 * mm,
            _shape(f"{labels['footer_phone']} {mark}{identity['phone']}{mark}    ·    {labels['footer_email']} {mark}{identity['email']}{mark}", rtl),
        )
        pdf.drawCentredString(
            width / 2, 6.6 * mm, _shape(f"{labels['footer_website']} {mark}{identity['website']}{mark}", rtl)
        )
        if getattr(document, "page_numbering", True):
            pdf.setFont(font, 7)
            pdf.drawRightString(right, 6.6 * mm, f"Page {page_no}")

    def new_page():
        nonlocal page
        pdf.showPage()
        page += 1
        header()
        footer(page)

    header()
    footer(page)
    y = height - 105
    pdf.setFillColorRGB(*TEXT)
    labels = identity["labels"]
    # Administrative information: reference on the left, localized place+date
    # on the right (mirrored for RTL), then a separate recipient block.
    draw_aligned(f"{labels['reference']} {document.reference}", y, 10)
    place_date = _shape(_place_date_line(document, identity, document.language), rtl)
    pdf.setFont(font, 10)
    if rtl:
        pdf.drawString(left, y, place_date)
    else:
        pdf.drawRightString(right, y, place_date)
    y -= 20
    if document.recipient_name:
        draw_aligned(f"{labels['to']} {document.recipient_name}", y, 10)
        y -= 14
    for address_line in (document.recipient_address or "").splitlines():
        if not address_line.strip():
            continue
        draw_aligned(address_line, y, 10)
        y -= 14
    y -= 4
    draw_aligned(f"{labels['subject']} {document.subject}", y, 11, bold=True)
    y -= 28
    if document.greeting:
        draw_aligned(document.greeting, y, 11)
        y -= 18

    # The body may carry sanitized editor markup (emphasis, colors, lists,
    # alignment, indentation, direction, explicit page breaks). It flows
    # through Paragraph objects so content paginates cleanly onto the next
    # page without overlapping the letterhead, footer or signing block.
    footer_top = 20.2 * mm
    body_bottom = footer_top + 8 * mm

    align_map = {"left": TA_LEFT, "center": TA_CENTER, "right": TA_RIGHT, "justify": TA_JUSTIFY}

    def _shape_markup(markup: str) -> str:
        # Reshape only text nodes — markup tags must not be reordered.
        parts = re.split(r"(<[^>]+>)", markup)
        return "".join(_shape(part, True) if not part.startswith("<") else part for part in parts)

    _FACE_MAP = {
        "georgia": "Times-Roman", "times new roman": "Times-Roman", "times": "Times-Roman",
        "serif": "Times-Roman", "courier": "Courier", "monospace": "Courier",
        "arial": _ARIAL, "helvetica": _ARIAL, "tahoma": _ARIAL, "verdana": _ARIAL,
        "sans-serif": _ARIAL, "noto naskh arabic": _ARIAL, "amiri": _ARIAL,
    }

    def _safe_faces(markup: str) -> str:
        def _sub(match):
            requested = match.group(1).strip().lower()
            if rtl:
                return f'face="{_ARIAL}"'
            return f'face="{_FACE_MAP.get(requested, _ARIAL)}"'

        return re.sub(r'face="([^"]*)"', _sub, markup)

    def _body_story() -> list:
        story: list = []
        for block in body_blocks(document.body):
            if block["kind"] == "break":
                story.append("PAGE_BREAK")
                continue
            block_rtl = (block["dir"] or ("rtl" if rtl else "ltr")) == "rtl"
            align = align_map.get(block["align"], TA_RIGHT if block_rtl else TA_LEFT)
            leading = round(max(1.0, block["leading"] or 1.35) * 11, 1)
            style = ParagraphStyle(
                "corr_body",
                fontName=font,
                fontSize=11,
                leading=leading,
                alignment=align,
                leftIndent=block["indent"] * mm,
                rightIndent=block["indent"] * mm if block_rtl else 0,
                spaceBefore=block["space_before"],
                spaceAfter=block["space_after"] + 4,
            )
            text = block["text"]
            if block["kind"] == "bullet":
                text = ("&bull;&nbsp;&nbsp;" if not block_rtl else "") + text + ("&nbsp;&nbsp;&bull;" if block_rtl else "")
                style.leftIndent += 4 * mm
            elif block["kind"] == "number":
                marker = f"{block['index']}."
                text = (f"{marker}&nbsp;&nbsp;" if not block_rtl else "") + text + (f"&nbsp;&nbsp;{marker}" if block_rtl else "")
                style.leftIndent += 4 * mm
            text = _safe_faces(text)
            if block_rtl:
                text = _shape_markup(text)
            story.append(Paragraph(text, style))
        return story

    def _flow_segment(segment: list) -> None:
        # Frame.addFromList never splits — a flowable that does not fit whole
        # stays in the queue, so paragraphs crossing the frame boundary are
        # split explicitly here (the job BaseDocTemplate normally performs).
        nonlocal y
        queue = list(segment)
        pages = 0
        while queue:
            available = y - body_bottom
            if available < 40:
                new_page()
                pages += 1
                y = height - 100
                continue
            frame = Frame(left, body_bottom, max_width, available,
                          leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, showBoundary=0)
            frame.addFromList(queue, pdf)
            y = frame._y
            if not queue:
                break
            top = queue.pop(0)
            room = y - body_bottom
            parts = top.split(max_width, room) if room > 0 else []
            if len(parts) > 1:
                head_frame = Frame(left, body_bottom, max_width, room,
                                   leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, showBoundary=0)
                head_frame.addFromList(parts[:1], pdf)
                y = head_frame._y
                queue = parts[1:] + queue
            else:
                # Unsplittable in the remaining space — carry it to the next page.
                queue.insert(0, top)
            new_page()
            pages += 1
            if pages > 500:
                raise RuntimeError("Correspondence body pagination exceeded 500 pages")
            y = height - 100

    story = _body_story()
    segments: list[list] = [[]]
    for item in story:
        if item == "PAGE_BREAK":
            segments.append([])
        else:
            segments[-1].append(item)
    for index, segment in enumerate(segments):
        if index:
            new_page()
            y = height - 100
        _flow_segment(segment)
    pdf.setFillColorRGB(*TEXT)

    if document.closing:
        y -= 8
        draw_aligned(document.closing, y, 11)
        y -= 20
    if document.attachments_note:
        draw_aligned(f"{labels['attachments']} {document.attachments_note}", y, 9)
        y -= 16

    # Mauritanian administrative style: the CEO identification block follows
    # the letter content naturally (~15–20mm after the closing formula), with
    # the official stamp directly beneath it and the handwritten signature
    # crossing the stamp's lower portion. The whole authentication area stays
    # grouped on the final signing page without covering body or footer.
    # Compact authentication area: 30mm stamp with the handwritten signature
    # kept at its original ~1.29:1 span so it still crosses the lower portion.
    stamp_d = 30 * mm
    sig_w = 38.6 * mm
    sig_h = 8.2 * mm
    qr_d = 22 * mm
    block_gap = 10 * mm

    def _block_top():
        return y - block_gap

    def _stamp_bottom(top_y):
        # signatory name/role/profession occupy ~30pt above the stamp top
        stamp_top = top_y - 30
        return stamp_top - stamp_d

    while _stamp_bottom(_block_top()) < footer_top + 6 * mm:
        new_page()
        y = height - 100

    sign_y = _block_top()
    pdf.setFillColorRGB(*TEXT)
    title_italic = not rtl
    draw_aligned(identity["signatory_name"], sign_y, 10, bold=True)
    draw_aligned(identity["signatory_role"], sign_y - 11, 9, italic=title_italic)
    draw_aligned(identity["signatory_profession"], sign_y - 22, 9, italic=title_italic)

    stamp_x = right - 4 * mm - stamp_d if rtl else left + 4 * mm
    qr_x = left + 4 * mm if rtl else right - 4 * mm - qr_d
    stamp_top = sign_y - 30
    stamp_y = stamp_top - stamp_d
    # The horizontal signature crosses the stamp's lower portion: centered on
    # the stamp so it begins left of the stamp's edge and extends past the
    # right edge — drawn on top, in its original orientation even for RTL.
    sig_x = stamp_x + (stamp_d - sig_w) / 2
    sig_y = stamp_y + 1.5 * mm

    stamp_img = stamp_artwork_path() if _stamp_visible(document) else None
    if stamp_img:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(str(stamp_img)),
            stamp_x,
            stamp_y,
            stamp_d,
            stamp_d,
            mask="auto",
            preserveAspectRatio=True,
        )
    else:
        pdf.setFillColorRGB(*TEXT)
        pdf.setFont(font, 7.5)
        for index, line in enumerate(_wrap(pdf, labels["stamp_reserved"], font, 7.5, stamp_d)[:4]):
            pdf.drawCentredString(
                stamp_x + stamp_d / 2,
                stamp_y + stamp_d / 2 + 12 - index * 9,
                _shape(line, rtl),
            )

    signature_img = signature_artwork_bytes() if _signature_visible(document) else None
    if signature_img:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(io.BytesIO(signature_img)),
            sig_x,
            sig_y,
            sig_w,
            sig_h,
            mask="auto",
            preserveAspectRatio=True,
            anchor="sw",
        )
    elif _signature_visible(document):
        pdf.setFont(font, 8)
        pdf.drawString(sig_x + 2 * mm, sig_y + 4, _shape(labels["signature_applied"], rtl))
    else:
        pdf.setFillColorRGB(*TEXT)
        pdf.setFont(font, 7.5)
        for index, line in enumerate(_wrap(pdf, labels["signature_reserved"], font, 7.5, sig_w)[:3]):
            pdf.drawCentredString(
                sig_x + sig_w / 2,
                sig_y + sig_h / 2 + 8 - index * 9,
                _shape(line, rtl),
            )

    qr = _qr_png(verification_url(document))
    if qr:
        from reportlab.lib.utils import ImageReader

        qr_y = stamp_top - qr_d
        pdf.drawImage(ImageReader(io.BytesIO(qr)), qr_x, qr_y, qr_d, qr_d, mask="auto")
        # Readable verification label beneath the QR — opposite the auth block.
        pdf.setFillColorRGB(*TEXT)
        pdf.setFont(font, 6.5)
        label_lines = _wrap(pdf, labels["verification_label"], font, 6.5, qr_d + 10 * mm)
        label_center = qr_x + qr_d / 2
        for index, label_line in enumerate(label_lines[:2]):
            pdf.drawCentredString(label_center, qr_y - 8 - index * 8, _shape(label_line, rtl))

    pdf.setTitle(f"{document.reference} — {document.subject}")
    pdf.save()
    return buffer.getvalue()


def render_word(document: CorrespondenceDocument) -> bytes:
    identity = identity_for_language(document.language)
    labels = identity["labels"]
    code = document.language if document.language in {"en", "fr", "ar"} else "en"
    place_date = _place_date_line(document, identity, code)
    rtl = 'dir="rtl"' if document.language == "ar" else ""
    signature_line = labels["signature_applied"] if document.signature_applied else labels["signature_reserved"]
    title_wrap = ("", "") if document.language == "ar" else ("<em>", "</em>")
    stamp_img = stamp_artwork_path() if _stamp_visible(document) else None
    invalidated_banner = ""
    if _is_invalidated(document):
        invalidated_banner = (
            '<p style="border:3px solid #D01C1F;color:#D01C1F;font-weight:700;'
            'font-size:20px;text-align:center;padding:10px;letter-spacing:2px">'
            f'{escape(INVALIDATED_LABEL.get(document.language, INVALIDATED_LABEL["en"]))}</p>'
        )
    elif _is_preliminary(document):
        invalidated_banner = (
            '<p style="border:2px solid #6b7280;color:#4b5563;font-weight:700;'
            'font-size:15px;text-align:center;padding:7px;letter-spacing:1.5px">'
            f'{escape(PRELIMINARY_LABEL.get(document.language, PRELIMINARY_LABEL["en"]))}</p>'
        )
    stamp_markup = ""
    if stamp_img:
        import base64

        stamp_markup = (
            f'<img src="data:image/png;base64,{base64.b64encode(stamp_img.read_bytes()).decode()}" '
            'alt="" width="114" style="display:block">'
        )
    elif not _stamp_visible(document):
        stamp_markup = f'<div style="font-size:12px;color:#6b7280">{escape(labels["stamp_reserved"])}</div>'
    signature_markup = ""
    signature_img = signature_artwork_bytes() if _signature_visible(document) else None
    if signature_img:
        import base64

        signature_markup = (
            f'<img src="data:image/png;base64,{base64.b64encode(signature_img).decode()}" '
            'alt="" width="144" style="display:block;margin-top:-32px;margin-left:-15px">'
        )
    elif not _signature_visible(document):
        signature_markup = f'<div style="font-size:12px;color:#6b7280">{escape(signature_line)}</div>'
    logo = _logo_path()
    logo_img = ""
    if logo:
        import base64

        logo_img = (
            f'<img src="data:image/png;base64,{base64.b64encode(logo.read_bytes()).decode()}" '
            'alt="" width="62" style="float:left;margin-right:12px">'
        )
    qr_markup = ""
    qr = _qr_png(verification_url(document))
    if qr:
        import base64

        qr_markup = (
            f'<div style="float:{"left" if document.language == "ar" else "right"};text-align:center;width:30mm">'
            f'<img src="data:image/png;base64,{base64.b64encode(qr).decode()}" alt="" width="80">'
            f'<div style="font-size:9px;color:#374151;margin-top:2px">{escape(labels["verification_label"])}</div></div>'
        )
    body_html = sanitize_body_html(document.body)
    html = f"""<html {rtl}><head><meta charset="utf-8"><title>{escape(document.reference)}</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; color: #111827; }}
.head {{ color:#006233; padding:4px 0 7px; border-bottom:2.5px solid #FFC400; text-align:center; }}
.head img {{ display:block; }}
.meta td {{ font-size:11pt; vertical-align:top; padding:2px 0; }}
.foot {{ border-top:2px solid #006233; color:#006233; padding:4px 0; text-align:center; font-size:10px; line-height:1.35; font-style:italic; }}
.body {{ font-size:11pt; line-height:1.45; }}
.page-break {{ page-break-before: always; }}
</style></head>
<body>
{invalidated_banner}
<div class="head">
  {logo_img}
  <div style="font-size:14.5px;font-weight:700;font-style:italic">{escape(identity['legal_name'])}</div>
  <div style="font-size:13.5px">{escape(identity['arabic_name'])}</div>
  <div style="font-size:12px;font-style:italic">DIRECTION GÉNÉRALE</div>
  <div style="font-size:12px">الإدارة العامة</div>
</div>
<table class="meta" style="width:100%;border-collapse:collapse"><tr>
  <td><strong>{escape(labels['reference'])}</strong> {escape(document.reference)}</td>
  <td style="text-align:{"left" if document.language == "ar" else "right"}">{escape(place_date)}</td>
</tr></table>
<p><strong>{escape(labels['to'])}</strong> {escape(document.recipient_name)}<br>{escape(document.recipient_address)}</p>
<p style="margin-bottom:6mm"><strong>{escape(labels['subject'])} {escape(document.subject)}</strong></p>
<p>{escape(document.greeting)}</p>
<div class="body">{body_html}</div>
<p>{escape(document.closing)}</p>
<p><strong>{escape(identity['signatory_name'])}</strong><br>{title_wrap[0]}{escape(identity['signatory_role'])}{title_wrap[1]}<br>{title_wrap[0]}{escape(identity['signatory_profession'])}{title_wrap[1]}</p>
{qr_markup}
<div>{stamp_markup}</div>
<div>{signature_markup}</div>
<div style="clear:both"></div>
<p style="font-size:9px;color:#6b7280">{escape(verification_url(document))}</p>
<div class="foot"><strong><em>{escape(identity['legal_name'])}</em></strong><br><em>{escape(labels['footer_address'])} {escape(identity['address']['fr'])}<br>{escape(labels['footer_phone'])} {escape(identity['phone'])} &nbsp;·&nbsp; {escape(labels['footer_email'])} {escape(identity['email'])}<br>{escape(labels['footer_website'])} {escape(identity['website'])}</em></div>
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
    left = 20 * mm
    right = width - 20 * mm

    labels = identity["labels"]
    font_italic = _font(italic=True)
    font_bolditalic = _font(bold=True, italic=True)
    logo = _logo_path()
    if logo:
        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(str(logo)),
            left,
            height - 28.5 * mm,
            21 * mm,
            21 * mm,
            mask="auto",
            preserveAspectRatio=True,
        )
    pdf.setFillColorRGB(*GREEN)
    text_center = (left + 21 * mm + right) / 2
    pdf.setFont(font_bolditalic, 11)
    pdf.drawCentredString(text_center, height - 10 * mm, identity["legal_name"])
    pdf.setFont(font, 10)
    pdf.drawCentredString(text_center, height - 14.5 * mm, _shape(identity["arabic_name"], True))
    pdf.setFont(font_italic, 9)
    pdf.drawCentredString(text_center, height - 19 * mm, "DIRECTION GÉNÉRALE")
    pdf.setFont(font, 9)
    pdf.drawCentredString(text_center, height - 23.5 * mm, _shape("الإدارة العامة", True))
    pdf.setFillColorRGB(*GOLD)
    pdf.rect(left, height - 27.5 * mm, width - 40 * mm, 0.8 * mm, fill=1, stroke=0)

    name_face = font_bold if language == "ar" else font_bolditalic
    info_face = font if language == "ar" else font_italic
    ar = language == "ar"
    pdf.setFillColorRGB(*GREEN)
    pdf.rect(left, 20.2 * mm, width - 40 * mm, 0.5 * mm, fill=1, stroke=0)
    pdf.setFont(name_face, 9)
    pdf.drawCentredString(width / 2, 16.8 * mm, _shape(identity["legal_name"], ar))
    pdf.setFont(info_face, 8)
    mark = "\u200e" if ar else ""
    pdf.drawCentredString(width / 2, 13.4 * mm, _shape(f"{labels['footer_address']} {mark}{identity['address']['fr']}{mark}", ar))
    pdf.drawCentredString(
        width / 2,
        10 * mm,
        _shape(f"{labels['footer_phone']} {mark}{identity['phone']}{mark}    ·    {labels['footer_email']} {mark}{identity['email']}{mark}", ar),
    )
    pdf.drawCentredString(width / 2, 6.6 * mm, _shape(f"{labels['footer_website']} {mark}{identity['website']}{mark}", ar))
    pdf.setFont(font, 7)
    pdf.drawRightString(right, 6.6 * mm, "Page 1")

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
            'alt="" width="62" style="float:left;margin-right:12px">'
        )
    labels = identity["labels"]
    html = f"""<html {rtl}><head><meta charset="utf-8"><title>{escape(identity['legal_name'])} — Letterhead</title>
<style>
body {{ font-family: Georgia, 'Times New Roman', serif; color: #111827; }}
.head {{ color:#006233; padding:4px 0 7px; border-bottom:2.5px solid #FFC400; text-align:center; }}
.head img {{ display:block; }}
.foot {{ border-top:2px solid #006233; color:#006233; padding:4px 0; text-align:center; font-size:10px; line-height:1.35; font-style:italic; }}
</style></head>
<body>
<div class="head">
  {logo_img}
  <div style="font-size:14.5px;font-weight:700;font-style:italic">{escape(identity['legal_name'])}</div>
  <div style="font-size:13.5px">{escape(identity['arabic_name'])}</div>
  <div style="font-size:12px;font-style:italic">DIRECTION GÉNÉRALE</div>
  <div style="font-size:12px">الإدارة العامة</div>
</div>
<p style="min-height:480px"></p>
<div class="foot"><strong>{escape(identity['legal_name'])}</strong><br>{escape(labels['footer_address'])} {escape(identity['address']['fr'])}<br>{escape(labels['footer_phone'])} {escape(identity['phone'])} &nbsp;·&nbsp; {escape(labels['footer_email'])} {escape(identity['email'])}<br>{escape(labels['footer_website'])} {escape(identity['website'])}</div>
</body></html>"""
    return html.encode("utf-8")
