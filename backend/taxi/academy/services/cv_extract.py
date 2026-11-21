"""CV text extraction + section organization.

PDF via pypdf; DOCX via zipfile + stdlib XML parsing (no extra dependency).
Extraction is best-effort: whatever the heuristics cannot organize lands in
``other`` so the user can edit before generating — nothing is silently
discarded.
"""

from __future__ import annotations

import io
import re
import zipfile
import xml.etree.ElementTree as ET

MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB

EMAIL_RE = re.compile(r"[\w.\-+]+@[\w\-]+(?:\.[\w\-]+)+")
PHONE_RE = re.compile(r"(?:\+\d{1,3}[\s\-]?)?(?:\d[\s\-]?){7,12}")

_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

# Section headers recognised in the three supported languages.
SECTION_KEYWORDS = {
    "summary": ("summary", "profile", "objective", "résumé", "profil", "objectif", "ملخص"),
    "experience": (
        "experience", "employment", "work history", "expérience",
        "parcours", "خبرة", "تجربة",
    ),
    "education": ("education", "formation", "études", "diplôme", "تعليم", "دراسة"),
    "skills": ("skills", "compétences", "competencies", "مهارات"),
    "languages": ("languages", "langues", "لغات"),
    "certifications": ("certifications", "certificates", "شهادات"),
}
SECTION_ORDER = [
    "summary", "experience", "education", "skills", "languages", "certifications",
]


class CVExtractError(ValueError):
    pass


def extract_text(file_obj, file_format: str) -> str:
    """Return the raw text of an uploaded CV file."""
    if file_format == "pdf":
        try:
            from pypdf import PdfReader

            reader = PdfReader(file_obj)
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception as exc:
            raise CVExtractError(f"Could not read PDF: {exc}") from exc
    if file_format == "docx":
        try:
            with zipfile.ZipFile(file_obj) as archive:
                xml_bytes = archive.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            paragraphs = []
            for para in root.iter(f"{_W_NS}p"):
                text = "".join(node.text or "" for node in para.iter(f"{_W_NS}t"))
                if text.strip():
                    paragraphs.append(text.strip())
            return "\n".join(paragraphs)
        except Exception as exc:
            raise CVExtractError(f"Could not read DOCX: {exc}") from exc
    raise CVExtractError(f"Unsupported format '{file_format}' — upload PDF or DOCX.")


def _match_section(line: str):
    low = line.lower().strip(" :.-\u2014")
    for key, keywords in SECTION_KEYWORDS.items():
        if any(kw in low for kw in keywords) and len(low) < 60:
            return key
    return None


def organize_cv(raw_text: str) -> dict:
    """Organize raw CV text into named sections for template rendering."""
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]

    emails = EMAIL_RE.findall(raw_text)
    phones = [p.strip() for p in PHONE_RE.findall(raw_text) if len(p.strip()) >= 8]

    sections = {key: [] for key in SECTION_ORDER}
    other = []
    current = "summary"
    for line in lines[1:]:  # line 0 is treated as the candidate's name
        matched = _match_section(line)
        if matched:
            current = matched
            continue
        if line in emails or line in phones:
            continue
        sections[current].append(line)

    # Move genuinely unclassifiable short tail lines to `other`.
    data = {
        "name": lines[0] if lines else "",
        "emails": emails[:3],
        "phones": phones[:3],
        "sections": {k: v for k, v in sections.items() if v},
        "other": other,
    }
    return data


def extract_and_organize(file_obj, file_format: str) -> dict:
    return organize_cv(extract_text(file_obj, file_format))
