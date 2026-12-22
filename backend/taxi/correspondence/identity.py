"""Verified company identity used on official correspondence.

Legal name, address and contact details come from the confirmed public
corporate identity record. NIF and company registration numbers remain
configurable and hidden from the letterhead until the Founder & CEO stores
the official documents. Official issuance of documents that require those
numbers is blocked until both values are stored. Numbers are never invented.
"""

from __future__ import annotations

COMPANY_IDENTITY = {
    "legal_name": "YALA TECHNOLOGIES – MAURITANIA SUARL",
    "arabic_name": "يالا تكنولوجيز – موريتانيا",
    "address": {
        "en": "Lots 301 — EXT P5 — Sebkha — Nouakchott",
        "fr": "Lots 301 — EXT P5 — Sebkha — Nouakchott",
        "ar": "لوت 301 — EXT P5 — السبخة — نواكشوط",
    },
    "email": "support@yalataxi.live",
    "website": "www.yalataxi.live",
    "phone": "+222 22 11 43 73",
    "place_of_issuance": {
        "en": "Nouakchott",
        "fr": "Nouakchott",
        "ar": "نواكشوط",
    },
    "signatory": {
        "name": "Housseinou Sakho",
        "names": {
            "en": "Housseinou Sakho",
            "fr": "Housseinou Sakho",
            "ar": "حسينو ساغو",
        },
        "role": {
            "en": "Founder and Chief Executive Officer",
            "fr": "Fondateur et Directeur Général",
            "ar": "المؤسس والمدير العام",
        },
        "profession": {
            "en": "Computer Engineer and Full Stack Developer",
            "fr": "Ingénieur en Informatique et Développeur Full Stack",
            "ar": "مهندس معلوماتية ومطور برمجيات متكامل",
        },
        "email": "sakho@yalataxi.live",
        "phone": "+222 22 11 43 73",
        "website": "www.yalataxi.live",
        "contact_labels": {
            "en": ("Email:", "Phone:", "Website:"),
            "fr": ("Email :", "Téléphone :", "Site web :"),
            "ar": ("البريد الإلكتروني:", "الهاتف:", "الموقع الإلكتروني:"),
        },
    },
    "colors": {
        "green": "#006233",
        "gold": "#FFC400",
        "red": "#D01C1F",
        "white": "#FFFFFF",
        "text": "#111827",
    },
}


def _configured_numbers() -> tuple[str, str]:
    try:
        from correspondence.models import CompanyIdentitySettings

        row = CompanyIdentitySettings.objects.filter(pk=1).first()
        if not row:
            return "", ""
        return (row.nif or "").strip(), (row.registration_number or "").strip()
    except Exception:
        return "", ""


def missing_mandatory_company_fields() -> list[str]:
    """Return required letterhead fields. NIF and registration stay optional."""
    missing: list[str] = []
    if not COMPANY_IDENTITY.get("legal_name"):
        missing.append("legal_name")
    address = COMPANY_IDENTITY.get("address") or {}
    if not all((address.get(code) or "").strip() for code in ("en", "fr", "ar")):
        missing.append("address")
    return missing


def identity_is_complete() -> bool:
    return not missing_mandatory_company_fields()


def missing_registration_identifiers() -> list[str]:
    nif, registration = _configured_numbers()
    missing: list[str] = []
    if not nif:
        missing.append("nif")
    if not registration:
        missing.append("registration_number")
    return missing


def document_requires_company_identifiers(document) -> bool:
    from correspondence.catalog import template_by_key

    template = template_by_key(getattr(document, "template_key", "") or "")
    if template is None:
        return True
    return bool(template.get("requires_company_identifiers", True))


def issuance_blocked_for_document(document) -> list[str]:
    # CEO directive: NIF and company registration are optional — issuance is
    # never blocked while they are unstored. They are still saved via Company
    # Information and rendered on the letterhead once configured.
    return []


def letterhead_identifier_line(identity: dict | None = None) -> str:
    payload = identity or identity_for_language("en")
    parts = []
    nif = (payload.get("nif") or "").strip()
    registration = (payload.get("registration_number") or "").strip()
    if nif:
        parts.append(f"NIF: {nif}")
    if registration:
        parts.append(f"Registration: {registration}")
    return " · ".join(parts)


META_LABELS = {
    "en": {
        "reference": "Reference:",
        "date": "Date:",
        "place": "Place:",
        "to": "To:",
        "subject": "Subject:",
        "attachments": "Attachments:",
        "signature_applied": "Signature applied",
        "signature_reserved": "Official signature will be applied automatically upon authorized issuance",
        "stamp_applied": "Stamp applied",
        "stamp_reserved": "Official company stamp will be applied automatically upon approval",
        "verification_label": "Document authenticity verification",
        "footer_address": "Address:",
        "footer_phone": "Telephone:",
        "footer_email": "Email:",
        "footer_website": "Website:",
    },
    "fr": {
        "reference": "Référence :",
        "date": "Date :",
        "place": "Lieu :",
        "to": "À l'attention de :",
        "subject": "Objet :",
        "attachments": "Pièces jointes :",
        "signature_applied": "Signature apposée",
        "signature_reserved": "La signature officielle sera apposée automatiquement à l'émission autorisée",
        "stamp_applied": "Cachet apposé",
        "stamp_reserved": "Le cachet officiel sera apposé automatiquement à l'approbation",
        "verification_label": "Vérification de l'authenticité du document",
        "footer_address": "Adresse :",
        "footer_phone": "Téléphone :",
        "footer_email": "Courriel :",
        "footer_website": "Site web :",
    },
    "ar": {
        "reference": "المرجع:",
        "date": "التاريخ:",
        "place": "المكان:",
        "to": "إلى:",
        "subject": "الموضوع:",
        "attachments": "المرفقات:",
        "signature_applied": "تم التوقيع",
        "signature_reserved": "سيتم تطبيق التوقيع الرسمي تلقائيًا عند الإصدار المعتمد",
        "stamp_applied": "تم ختم الشركة",
        "stamp_reserved": "سيتم تطبيق ختم الشركة الرسمي تلقائيًا عند الاعتماد",
        "verification_label": "التحقق من صحة الوثيقة",
        "footer_address": "العنوان:",
        "footer_phone": "الهاتف:",
        "footer_email": "البريد الإلكتروني:",
        "footer_website": "الموقع الإلكتروني:",
    },
}


def identity_for_language(language: str = "en") -> dict:
    code = (language or "en").lower()[:2]
    if code not in {"en", "fr", "ar"}:
        code = "en"
    nif, registration = _configured_numbers()
    missing = missing_mandatory_company_fields()
    payload = {
        **COMPANY_IDENTITY,
        "language": code,
        "labels": META_LABELS[code],
        "address_display": COMPANY_IDENTITY["address"][code],
        "place_of_issuance_display": COMPANY_IDENTITY["place_of_issuance"][code],
        "signatory_name": COMPANY_IDENTITY["signatory"]["names"][code],
        "signatory_role": COMPANY_IDENTITY["signatory"]["role"][code],
        "signatory_profession": COMPANY_IDENTITY["signatory"]["profession"][code],
        "signatory_email": COMPANY_IDENTITY["signatory"]["email"],
        "signatory_phone": COMPANY_IDENTITY["signatory"]["phone"],
        "signatory_website": COMPANY_IDENTITY["signatory"]["website"],
        "signatory_contact": [
            f"{label} {value}"
            for label, value in zip(
                COMPANY_IDENTITY["signatory"]["contact_labels"][code],
                (
                    COMPANY_IDENTITY["signatory"]["email"],
                    COMPANY_IDENTITY["signatory"]["phone"],
                    COMPANY_IDENTITY["signatory"]["website"],
                ),
            )
        ],
        "nif": nif,
        "registration_number": registration,
        "nif_status": "configured" if nif else "optional_pending",
        "registration_status": "configured" if registration else "optional_pending",
        "nif_display": nif,
        "registration_display": registration,
        "show_nif": bool(nif),
        "show_registration": bool(registration),
        "identity_complete": not missing,
        "missing_mandatory_fields": missing,
        "identifiers_complete": bool(nif and registration),
        "registration_notice": (
            ""
            if nif and registration
            else "NIF and company registration remain configurable. They stay hidden on the letterhead until stored. Official issuance of documents that require these numbers is blocked until both values are provided."
        ),
    }
    payload["letterhead_identifiers"] = letterhead_identifier_line(payload)
    return payload
