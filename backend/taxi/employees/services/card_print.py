"""Helpers for printing ID cards: protected asset loading and print eligibility.

Printing is an authorized, audited act. A card is printable only when it is currently
valid (status VALID and not expired) and its holder has a photograph on file; otherwise
the printed card could not identify its holder or would present a withdrawn credential.
"""

from __future__ import annotations

from employees.models import CardStatus, EmployeeIDCard, IdCardOfficialSettings
from employees.services import ceo_signature_storage, photo_storage, signature_storage

#: Maximum cards in a single bulk print request.
BULK_PRINT_LIMIT = 50


def load_ceo_signature_bytes() -> bytes | None:
    """The CEO's authorized signature image, or None when none was authorized."""
    official = IdCardOfficialSettings.load()
    if not official.ceo_signature_key:
        return None
    try:
        with ceo_signature_storage.open_ceo_signature(official.ceo_signature_key) as handle:
            return handle.read()
    except Exception:
        return None


def load_employee_assets(employee) -> tuple[bytes | None, bytes | None]:
    """(photo, employee signature) bytes from protected storage; None when absent."""
    photo_bytes = None
    if getattr(employee, "photo_key", ""):
        try:
            with photo_storage.open_photo(employee.photo_key) as handle:
                photo_bytes = handle.read()
        except Exception:
            photo_bytes = None
    signature_bytes = None
    if getattr(employee, "signature_key", ""):
        try:
            with signature_storage.open_signature(employee.signature_key) as handle:
                signature_bytes = handle.read()
        except Exception:
            signature_bytes = None
    return photo_bytes, signature_bytes


def print_blocker(card: EmployeeIDCard, *, photo_bytes: bytes | None) -> str:
    """Why this card cannot be printed ("" when it can)."""
    if card.status != CardStatus.VALID or card.is_expired():
        return "not_valid"
    if photo_bytes is None:
        return "no_photo"
    return ""
