"""CV & Resume Builder PDF — server-side (ReportLab), portrait A4.

Three professional templates (classic / modern / executive), localized section
labels in en/fr/ar, Arabic text shaped via arabic_reshaper + python-bidi with
right-aligned paragraphs. ``watermark=True`` renders the free-preview variant —
the downloadable professional PDF is only produced after verified payment.
"""

from __future__ import annotations

import io
from pathlib import Path

from reportlab.lib.colors import HexColor, Color
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

# Noto Naskh Arabic (SIL Open Font License) — see fonts/OFL.txt.
_ARABIC_FONT = "NotoNaskhArabic"
_ARABIC_FONT_PATH = Path(__file__).resolve().parent.parent / "fonts" / "NotoNaskhArabic-Regular.ttf"
_ARABIC_FONT_READY = False

PAGE_W, PAGE_H = A4  # 210mm × 297mm

GREEN = HexColor("#0a3d2a")
GREEN_ACCENT = HexColor("#00a651")
GOLD = HexColor("#d4a017")
INK = HexColor("#0f172a")
MUTED = HexColor("#475569")
WHITE = HexColor("#ffffff")

LABELS = {
    "en": {
        "summary": "Professional Summary", "experience": "Experience",
        "education": "Education", "skills": "Skills", "languages": "Languages",
        "certifications": "Certifications", "preview": "PREVIEW - PAY 300 MRU TO DOWNLOAD",
    },
    "fr": {
        "summary": "Résumé professionnel", "experience": "Expérience",
        "education": "Formation", "skills": "Compétences", "languages": "Langues",
        "certifications": "Certifications", "preview": "APERÇU - PAYEZ 300 MRU POUR TÉLÉCHARGER",
    },
    "ar": {
        "summary": "ملخص مهني", "experience": "الخبرة",
        "education": "التعليم", "skills": "المهارات", "languages": "اللغات",
        "certifications": "الشهادات", "preview": "معاينة — ادفع 300 أوقية للتنزيل",
    },
}


def _ensure_arabic_font() -> str:
    global _ARABIC_FONT_READY
    if not _ARABIC_FONT_READY:
        if not _ARABIC_FONT_PATH.is_file():
            raise RuntimeError("Arabic CV font is missing.")
        pdfmetrics.registerFont(TTFont(_ARABIC_FONT, str(_ARABIC_FONT_PATH)))
        _ARABIC_FONT_READY = True
    return _ARABIC_FONT


def _font(language: str, *, bold: bool = False) -> str:
    if language == "ar":
        return _ensure_arabic_font()
    return "Helvetica-Bold" if bold else "Helvetica"


def _shape(text: str, language: str) -> str:
    """Shape Arabic for ReportLab's LTR glyph engine; pass others through."""
    if language != "ar":
        return text
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display

        return get_display(arabic_reshaper.reshape(text))
    except ImportError:
        return text


def _wrap(text: str, max_chars: int) -> list[str]:
    words, lines, cur = text.split(), [], ""
    for word in words:
        if len(cur) + len(word) + 1 > max_chars:
            lines.append(cur)
            cur = word
        else:
            cur = f"{cur} {word}".strip()
    if cur:
        lines.append(cur)
    return lines or [""]


def _watermark(c: canvas.Canvas, label: str, font: str = "Helvetica-Bold") -> None:
    c.saveState()
    c.setFillColor(Color(0.83, 0.18, 0.18, alpha=0.14))
    c.setFont(font, 22)
    c.translate(PAGE_W / 2, PAGE_H / 2)
    c.rotate(38)
    c.drawCentredString(0, 0, label[:64])
    c.restoreState()


def generate_cv_pdf(data: dict, *, template: str, language: str, watermark: bool = False) -> bytes:
    """Render extracted CV ``data`` to a PDF in the chosen template/language."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    labels = LABELS.get(language, LABELS["en"])
    rtl = language == "ar"
    if rtl:
        _ensure_arabic_font()
    margin = 20 * mm
    text_x = PAGE_W - margin if rtl else margin
    anchor = c.drawRightString if rtl else c.drawString
    wrap_width = 78 if not rtl else 66
    preview_label = _shape(labels["preview"], language)

    def close_page():
        if watermark:
            _watermark(c, preview_label, _font(language, bold=True))
            c.setFont(_font(language, bold=True), 9)
            c.setFillColor(HexColor("#b91c1c"))
            c.drawCentredString(PAGE_W / 2, 12 * mm, preview_label)
        c.setFont(_font(language), 8)
        c.setFillColor(MUTED)
        c.drawRightString(PAGE_W - margin, 8 * mm, "YALA Technologies — CV Builder")
        c.showPage()

    def para(text, x=text_x, y_start=0, size=10, bold=False, color=INK, leading=14):
        c.setFont(_font(language, bold=bold), size)
        c.setFillColor(color)
        y = y_start
        for line in _wrap(text, wrap_width):
            anchor(x, y, _shape(line, language))
            y -= leading
        return y

    # ── header per template ──
    header_h = 42 * mm
    if template == "modern":
        c.setFillColor(GOLD)
        c.rect(0, PAGE_H - header_h, 8 * mm, header_h, stroke=0, fill=1)
        c.setFillColor(GREEN)
        c.rect(8 * mm, PAGE_H - header_h, PAGE_W - 8 * mm, header_h, stroke=0, fill=1)
    elif template == "executive":
        c.setFillColor(INK)
        c.rect(0, PAGE_H - header_h, PAGE_W, header_h, stroke=0, fill=1)
        c.setFillColor(GOLD)
        c.rect(0, PAGE_H - header_h - 1.6 * mm, PAGE_W, 1.6 * mm, stroke=0, fill=1)
    else:  # classic
        c.setFillColor(GREEN)
        c.rect(0, PAGE_H - header_h, PAGE_W, header_h, stroke=0, fill=1)
        c.setFillColor(GREEN_ACCENT)
        c.rect(0, PAGE_H - header_h - 1.6 * mm, PAGE_W, 1.6 * mm, stroke=0, fill=1)

    name = _shape(data.get("name") or "Curriculum Vitae", language)
    c.setFillColor(WHITE)
    c.setFont(_font(language, bold=True), 22)
    anchor(text_x if rtl else margin + (8 * mm if template == "modern" else 0),
           PAGE_H - 18 * mm, name)
    contact = "  ·  ".join([*data.get("emails", []), *data.get("phones", [])])
    if contact:
        c.setFont(_font(language), 10)
        c.setFillColor(HexColor("#e6f0e9"))
        anchor(text_x, PAGE_H - 26 * mm, _shape(contact, language))

    # ── sections ──
    y = PAGE_H - header_h - 14 * mm
    for key in ("summary", "experience", "education", "skills", "languages", "certifications"):
        items = (data.get("sections") or {}).get(key) or []
        if not items:
            continue
        c.setFillColor(GOLD if template == "modern" else GREEN)
        c.rect(margin if not rtl else PAGE_W - margin - 30 * mm, y - 1 * mm,
               30 * mm, 0.8 * mm, stroke=0, fill=1)
        y -= 6 * mm
        y = para(labels[key], y_start=y, size=13, bold=True, color=GREEN)
        y -= 2 * mm
        for item in items:
            if y < 20 * mm:
                close_page()
                y = PAGE_H - 20 * mm
            y = para(item, y_start=y, size=10)
            y -= 1.5 * mm
        y -= 4 * mm

    close_page()
    c.save()
    return buf.getvalue()
