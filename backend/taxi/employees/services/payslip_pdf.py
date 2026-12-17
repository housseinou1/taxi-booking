"""Payslip PDF (ReportLab, A4), generated per request from approved payroll records.

Read-only: it never changes a payroll record, never sends a payment and never draws a
signature. Labels are bilingual (French / English), the working languages of Yala's
payroll paperwork in Mauritania.
"""

from __future__ import annotations

import io
from decimal import Decimal

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

GREEN = (0 / 255, 98 / 255, 51 / 255)
GOLD = (255 / 255, 196 / 255, 0 / 255)
RED = (208 / 255, 28 / 255, 31 / 255)
INK = (0.1, 0.12, 0.15)
MUTED = (0.38, 0.42, 0.46)

METHOD_LABELS = {
    "bank_transfer": "Virement bancaire / Bank transfer",
    "cash": "Espèces / Cash",
    "mobile_money": "Mobile money",
    "other": "Autre / Other",
}


def _money(value) -> str:
    if value is None:
        return "—"
    amount = Decimal(value).quantize(Decimal("0.01"))
    whole, _, cents = f"{amount:,.2f}".partition(".")
    return f"{whole.replace(',', ' ')}.{cents} MRU"


def _date(value) -> str:
    return value.strftime("%d/%m/%Y") if value else "—"


def build_payslip_pdf(*, entry, generated_at) -> bytes:
    """Render one employee's payslip for an approved payroll period."""
    period = entry.period
    employee = entry.employee
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    pdf.setTitle(f"Payslip {employee.employee_number} {period.label}")
    pdf.setAuthor("Yala Technologies – Mauritania")
    pdf.setSubject("Bulletin de paie / Payslip")

    # Mauritanian flag band: green field with the red and gold edge stripes.
    pdf.setFillColorRGB(*GREEN)
    pdf.rect(0, height - 26 * mm, width, 26 * mm, stroke=0, fill=1)
    pdf.setFillColorRGB(*RED)
    pdf.rect(0, height - 26 * mm, width, 3 * mm, stroke=0, fill=1)
    pdf.setFillColorRGB(*GOLD)
    pdf.rect(0, height - 29 * mm, width, 3 * mm, stroke=0, fill=1)
    pdf.setFillColorRGB(1, 1, 1)
    pdf.setFont("Helvetica-Bold", 15)
    pdf.drawString(18 * mm, height - 14 * mm, "YALA TECHNOLOGIES – MAURITANIA SUARL")
    pdf.setFont("Helvetica", 10)
    pdf.drawString(18 * mm, height - 20 * mm, "Bulletin de paie / Payslip")

    y = height - 42 * mm
    pdf.setFillColorRGB(*INK)
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(18 * mm, y, employee.full_name)
    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColorRGB(*MUTED)
    rows = [
        ("Matricule / Employee no.", employee.employee_number),
        ("Département / Department", employee.department or "—"),
        ("Poste / Position", employee.job_title or "—"),
        ("Période / Period", f"{period.label} ({_date(period.starts_on)} – {_date(period.ends_on)})"),
    ]
    for label, value in rows:
        y -= 6.5 * mm
        pdf.setFillColorRGB(*MUTED)
        pdf.drawString(18 * mm, y, label)
        pdf.setFillColorRGB(*INK)
        pdf.drawString(75 * mm, y, str(value))

    y -= 12 * mm
    lines = [
        ("Salaire de base / Basic salary", entry.basic_salary_mru),
        ("Indemnités / Allowances", entry.allowances_mru),
        ("Primes / Bonuses", entry.bonuses_mru),
        ("Salaire brut / Gross salary", entry.gross_salary_mru),
        ("Retenues / Deductions", entry.deductions_mru),
    ]
    pdf.setStrokeColorRGB(*GREEN)
    pdf.setLineWidth(0.8)
    pdf.line(18 * mm, y + 5 * mm, width - 18 * mm, y + 5 * mm)
    for label, value in lines:
        bold = label.startswith("Salaire brut")
        pdf.setFont("Helvetica-Bold" if bold else "Helvetica", 10)
        pdf.setFillColorRGB(*INK)
        pdf.drawString(18 * mm, y, label)
        pdf.drawRightString(width - 18 * mm, y, _money(value))
        y -= 7 * mm
    pdf.setLineWidth(0.8)
    pdf.line(18 * mm, y + 4 * mm, width - 18 * mm, y + 4 * mm)
    y -= 3 * mm
    pdf.setFont("Helvetica-Bold", 12)
    pdf.setFillColorRGB(*GREEN)
    pdf.drawString(18 * mm, y, "Net à payer / Net pay")
    pdf.drawRightString(width - 18 * mm, y, _money(entry.net_salary_mru))

    y -= 14 * mm
    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColorRGB(*INK)
    if entry.paid_at:
        method = METHOD_LABELS.get(entry.payment_method, entry.payment_method or "—")
        pdf.drawString(18 * mm, y, f"Paiement enregistré le / Payment recorded on {_date(entry.paid_at)} — {method}")
        if entry.payment_reference:
            y -= 6 * mm
            pdf.drawString(18 * mm, y, f"Référence / Reference: {entry.payment_reference}")
    else:
        pdf.drawString(18 * mm, y, "Paiement non encore enregistré / Payment not yet recorded")
    y -= 6 * mm
    if period.approved_at:
        pdf.drawString(18 * mm, y, f"Période approuvée par la direction le / Approved by management on {_date(period.approved_at)}")

    pdf.setFont("Helvetica-Oblique", 8)
    pdf.setFillColorRGB(*MUTED)
    pdf.drawString(
        18 * mm,
        16 * mm,
        f"Document confidentiel / Confidential — généré le / generated {generated_at:%d/%m/%Y %H:%M}",
    )
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
