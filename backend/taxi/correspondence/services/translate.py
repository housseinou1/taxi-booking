from __future__ import annotations

import hashlib
import html
import json
import logging
import re
import urllib.parse
import urllib.request
from django.core.cache import cache

logger = logging.getLogger(__name__)

LANGUAGES = {"en", "fr", "ar"}

# Letter fields translated as a unit when the document language changes.
# recipient_name / signatory_name / references / dates / identifiers are
# factual — they are protected inside the text, never translated.
TRANSLATABLE_FIELDS = (
    "subject",
    "greeting",
    "body",
    "closing",
    "attachments_note",
    "recipient_address",
    "department",
    "signatory_title",
)


class TranslationUnavailable(Exception):
    """Every configured engine failed — surface a clear 503 to the admin."""


# ── Engines ───────────────────────────────────────────────────────────────────
#
# The production datacenter IP is rate-limited by Google's free endpoints
# (HTTP 429), so MyMemory is the primary engine — chunked at 450 characters
# per request (hard limit 500), with the contact address that raises the daily
# quota. Google gtx stays as a fallback should the primary degrade.
#
# Each chunk result is cached (Redis in production) keyed by
# sha256(engine-independent pair + text) so toggling languages back and forth
# on a draft does not burn external quota.

_MM_EMAIL = "sakho@yala.mr"
_MM_LIMIT = 450
_TIMEOUT = 15


def _request_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": "YALA-Admin/1.0"})
    with urllib.request.urlopen(request, timeout=_TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))


def _mymemory_chunk(text: str, source: str, target: str) -> str:
    query = urllib.parse.quote(text)
    url = (
        "https://api.mymemory.translated.net/get"
        f"?q={query}&langpair={source}|{target}&de={_MM_EMAIL}"
    )
    data = _request_json(url)
    status = data.get("responseStatus")
    translated = ((data.get("responseData") or {}).get("translatedText") or "").strip()
    if status not in (200, "200") or not translated:
        raise TranslationUnavailable(f"MyMemory rejected the request ({status}).")
    return html.unescape(translated)


def _google_chunk(text: str, source: str, target: str) -> str:
    query = urllib.parse.quote(text)
    url = (
        "https://translate.googleapis.com/translate_a/single"
        f"?client=gtx&sl={source}&tl={target}&dt=t&q={query}"
    )
    data = _request_json(url)
    parts = data[0] if isinstance(data, list) and data else []
    translated = "".join(seg[0] for seg in parts if seg and seg[0])
    if not translated:
        raise TranslationUnavailable("Google returned an empty translation.")
    return translated


_ENGINES = (_mymemory_chunk, _google_chunk)


def _split_segments(text: str, limit: int = _MM_LIMIT) -> list[str]:
    """Split at line/sentence boundaries so every chunk fits the engine cap."""
    pieces = re.split(r"((?<=[.!?؟।:;])\s+|\n+)", text)
    segments: list[str] = []
    current = ""
    for piece in pieces:
        if len(current) + len(piece) <= limit:
            current += piece
            continue
        if current.strip():
            segments.append(current)
        while len(piece) > limit:
            cut = piece.rfind(" ", 0, limit)
            if cut <= 0:
                cut = limit
            segments.append(piece[:cut])
            piece = piece[cut:]
        current = piece
    if current.strip():
        segments.append(current)
    return segments or [text]


def translate_text(text: str, source: str, target: str) -> str:
    """Translate plain text between en/fr/ar with per-segment caching."""
    if source == target or not (text or "").strip():
        return text
    out: list[str] = []
    for segment in _split_segments(text):
        key = "corr-tr:" + hashlib.sha256(
            f"{source}|{target}|{segment}".encode("utf-8")
        ).hexdigest()
        cached = cache.get(key)
        if cached is None:
            last_error: Exception | None = None
            for engine in _ENGINES:
                try:
                    cached = engine(segment, source, target)
                    break
                except Exception as exc:  # noqa: BLE001 — try the next engine
                    last_error = exc
            else:
                raise TranslationUnavailable(str(last_error)) from last_error
            cache.set(key, cached, timeout=60 * 60 * 24 * 30)
        out.append(cached)
    return "".join(out)


# ── Protected spans ───────────────────────────────────────────────────────────
#
# References, e-mails, URLs, phone numbers, identifiers, dates, merge tokens
# and person/company names must survive translation verbatim. They are
# swapped for sentinel marks that machine translators leave untouched, then
# restored afterwards (tolerating whitespace the engine may insert).

_PROTECTED_PATTERNS = (
    r"\bYALA-[A-Z]+-\d{4}-\d+\b",
    r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",
    r"https?://\S+|www\.\S+",
    r"\+\d[\d\s().-]{6,}\d",
    r"\b\d{4}-\d{2}-\d{2}\b",
    r"\b\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}\b",
    # Financial amounts — digits with thousand separators and/or currency.
    r"\b\d{1,3}(?:[ ., ]\d{3})+(?:[.,]\d+)?\s*(?:MRU|EUR|USD|MAD|XOF|DZD|ouguiya|أوقية|درهم|دولار|يورو|€|\$)?\b",
    r"\b(?:MRU|EUR|USD|MAD|XOF|DZD|ouguiya|أوقية|€|\$)\s*\d+(?:[.,]\d+)?\b",
    r"\b\d+(?:[.,]\d+)?\s*(?:MRU|EUR|USD|MAD|XOF|DZD|ouguiya|أوقية|درهم|دولار|يورو|€|\$)\b",
    # IBAN / long identifiers — NIF, registration, account and ID numbers.
    r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b",
    r"\b\d{5,}\b",
    r"\{[^{}\n]{1,}\}",
)

_PROTECTED_RE = re.compile("|".join(f"(?:{p})" for p in _PROTECTED_PATTERNS))

_ALWAYS_PROTECTED = (
    "YALA",
    "YALA Technologies",
    "YALA TECHNOLOGIES – MAURITANIA SUARL",
    "Nouakchott",
    "Mauritania",
    "Mauritanie",
    "موريتانيا",
    "نواكشوط",
)


def _sentinel(index: int) -> str:
    return f"⟪{index}⟫"


_SENTINEL_RE = re.compile(r"⟪\s*(\d+)\s*⟫")


def protect_text(text: str, extra: list[str] | None = None) -> tuple[str, list[str]]:
    spans: list[str] = []

    def stash(value: str) -> str:
        spans.append(value)
        return _sentinel(len(spans) - 1)

    def _sub(match: re.Match) -> str:
        return stash(match.group(0))

    result = _PROTECTED_RE.sub(_sub, text)
    # Longest values first — a long company name must be protected whole,
    # not partially shadowed by its shorter prefix.
    values = sorted(set(_ALWAYS_PROTECTED) | {v for v in (extra or []) if v}, key=len, reverse=True)
    for value in values:
        matches = list(re.finditer(re.escape(value), result, flags=re.IGNORECASE))
        # Replace right-to-left so earlier offsets stay valid while splicing.
        for match in reversed(matches):
            result = result[: match.start()] + stash(match.group(0)) + result[match.end() :]
    return result, spans


def restore_text(translated: str, spans: list[str]) -> str:
    def _sub(match: re.Match) -> str:
        index = int(match.group(1))
        return spans[index] if index < len(spans) else match.group(0)

    return _SENTINEL_RE.sub(_sub, translated)


def translate_protected(
    text: str, source: str, target: str, extra: list[str] | None = None
) -> str:
    prepared, spans = protect_text(text, extra)
    translated = translate_text(prepared, source, target)
    return restore_text(translated, spans)


# ── HTML-aware body translation ───────────────────────────────────────────────

_TAG_RE = re.compile(r"(<[^>]+>)")
_ENTITY_RE = re.compile(r"(&[a-zA-Z]+;|&#\d+;)")


def _translate_text_run(run: str, source: str, target: str, extra) -> str:
    parts = _ENTITY_RE.split(run)
    out = []
    for part in parts:
        if not part or _ENTITY_RE.fullmatch(part):
            out.append(part)
        else:
            out.append(translate_protected(part, source, target, extra))
    return "".join(out)


def translate_html(markup: str, source: str, target: str, extra=None) -> str:
    """Translate text nodes only — tags, entities and layout markup survive."""
    if not (markup or "").strip():
        return markup
    parts = _TAG_RE.split(markup)
    out = []
    for part in parts:
        if part.startswith("<"):
            out.append(part)
        else:
            out.append(_translate_text_run(part, source, target, extra))
    result = "".join(out)
    # Direction markup authored for the source language must follow the
    # target: RTL blocks become LTR and vice-versa.
    if target == "ar" and source != "ar":
        result = re.sub(r'dir="ltr"', 'dir="rtl"', result, flags=re.IGNORECASE)
        result = re.sub(r"direction:\s*ltr", "direction: rtl", result, flags=re.IGNORECASE)
        result = re.sub(r"text-align:\s*left", "text-align: right", result, flags=re.IGNORECASE)
    elif target != "ar" and source == "ar":
        result = re.sub(r'dir="rtl"', 'dir="ltr"', result, flags=re.IGNORECASE)
        result = re.sub(r"direction:\s*rtl", "direction: ltr", result, flags=re.IGNORECASE)
        result = re.sub(r"text-align:\s*right", "text-align: left", result, flags=re.IGNORECASE)
    return result


# ── Document-level helpers ────────────────────────────────────────────────────


def _protected_names(document) -> list[str]:
    names = [
        document.recipient_name,
        document.signatory_name,
        document.reference,
        document.city_name,
        document.place_of_issuance,
    ]
    return [name.strip() for name in names if (name or "").strip()]


def translate_document_fields(document, target: str, overrides: dict | None = None) -> dict:
    """Translate the letter fields of a document (or draft override values).

    ``overrides`` lets the editor send the current unsaved field values so the
    preview reflects what the administrator actually typed.
    """
    source = (document.language or "fr")[:2]
    values = {}
    for field in TRANSLATABLE_FIELDS:
        if overrides is not None and field in overrides:
            values[field] = overrides.get(field) or ""
        else:
            values[field] = getattr(document, field, "") or ""
    extra = _protected_names(document)
    translated: dict = {}
    for field, value in values.items():
        if not value.strip():
            continue
        if field == "body":
            translated[field] = translate_html(value, source, target, extra)
        else:
            translated[field] = translate_protected(value, source, target, extra)
    return translated


def create_translated_copy(document, target: str, user):
    """Author a translated sibling through the standard draft workflow.

    The original — signed, issued, archived or not — is never modified. The
    copy starts as a fresh draft with its own reference and goes through the
    normal approval/signature/issuance chain, so a translated official
    document still requires full administrative authorization.
    """
    from correspondence.services.reference import allocate_reference

    translated = translate_document_fields(document, target)
    copy = document.__class__(
        reference=allocate_reference(document.category),
        direction=document.direction,
        category=document.category,
        template_key=document.template_key,
        department=translated.get("department", document.department),
        language=target,
        status="draft",
        subject=translated.get("subject", document.subject),
        recipient_name=document.recipient_name,
        recipient_address=translated.get("recipient_address", document.recipient_address),
        recipient_kind=document.recipient_kind,
        recipient_record_id=document.recipient_record_id,
        recipient_email=document.recipient_email,
        city_name=document.city_name,
        place_of_issuance=document.place_of_issuance,
        issued_on=document.issued_on,
        effective_on=document.effective_on,
        register_category=document.register_category,
        greeting=translated.get("greeting", document.greeting),
        body=translated.get("body", document.body),
        closing=translated.get("closing", document.closing),
        attachments_note=translated.get("attachments_note", document.attachments_note),
        signatory_name=document.signatory_name,
        signatory_title=translated.get("signatory_title", document.signatory_title),
        ceo_required=document.ceo_required,
        confidential=document.confidential,
        page_orientation=document.page_orientation,
        page_margins=document.page_margins,
        page_numbering=document.page_numbering,
        translation_of=document,
        created_by=user,
    )
    copy.save()
    # A translated employee letter stays attached to the same administrative
    # file — the links are duplicated, the document itself is not.
    for link in document.employee_links.all():
        copy.employee_links.create(employee=link.employee, linked_by=user)
    return copy


def translate_template(template, target: str) -> dict:
    """Fill a custom template's missing locale fields from its first
    available language — used by the template editor's auto-translate."""
    source = None
    for candidate in ("en", "fr", "ar"):
        if (getattr(template, f"body_{candidate}", "") or "").strip():
            source = candidate
            break
    if source is None or source == target:
        return {}
    out = {}
    for field in ("name", "subject", "body"):
        value = getattr(template, f"{field}_{source}", "") or ""
        if value.strip():
            out[f"{field}_{target}"] = translate_protected(
                value, source, target, ["YALA"]
            )
    return out
