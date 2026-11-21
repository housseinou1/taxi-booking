"""Student national-ID protection — encrypted at rest, deduplicated by digest.

The national identification number is **never** stored in plaintext:

- ``encrypt_national_id`` → Fernet ciphertext (AES-128-CBC + HMAC), so the raw
  value can be recovered ONLY by authorized personnel via an admin endpoint.
- ``national_id_digest`` → keyed HMAC-SHA256 used for duplicate detection. It
  is stable (same input → same digest, enabling a UNIQUE constraint) but
  irreversible — it is what the DB index and public-facing lookups use.

Key resolution order:
1. ``ACADEMY_IDENTITY_KEY`` env/setting — a proper Fernet key (recommended in
   production, set via secrets manager).
2. Fallback derives a key from ``SECRET_KEY`` via HKDF so development works
   out of the box. A different dedicated key in production is still preferred.
"""

from __future__ import annotations

import base64
import hashlib
import hmac

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

_KEY_INFO = b"yala-academy-identity-v1"


def _fernet_key() -> bytes:
    configured = getattr(settings, "ACADEMY_IDENTITY_KEY", "") or ""
    if configured:
        try:
            return configured.encode() if isinstance(configured, str) else configured
        except Exception as exc:  # pragma: no cover
            raise ImproperlyConfigured("ACADEMY_IDENTITY_KEY is not a valid Fernet key") from exc
    hkdf = HKDF(algorithm=hashes.SHA256(), length=32, salt=_KEY_INFO, info=_KEY_INFO)
    return base64.urlsafe_b64encode(hkdf.derive(settings.SECRET_KEY.encode()))


def _digest_key() -> bytes:
    hkdf = HKDF(algorithm=hashes.SHA256(), length=32, salt=_KEY_INFO + b"-digest", info=_KEY_INFO)
    return hkdf.derive(settings.SECRET_KEY.encode())


def normalize_national_id(value: str) -> str:
    """Canonical form for storage/dedup — strips whitespace, uppercases."""
    return "".join(str(value or "").split()).upper()


def encrypt_national_id(plaintext: str) -> str:
    return Fernet(_fernet_key()).encrypt(normalize_national_id(plaintext).encode()).decode()


def decrypt_national_id(token: str) -> str:
    return Fernet(_fernet_key()).decrypt(token.encode()).decode()


def national_id_digest(id_type: str, plaintext: str) -> str:
    """Keyed, irreversible digest — safe for UNIQUE-indexed dedup lookups."""
    body = f"{id_type}:{normalize_national_id(plaintext)}".encode()
    return hmac.new(_digest_key(), body, hashlib.sha256).hexdigest()


def mask_national_id(token: str) -> str:
    """Display form — last 3 characters only, e.g. ``••••••456``."""
    try:
        plain = decrypt_national_id(token)
    except Exception:
        return "•••"
    return "•" * max(len(plain) - 3, 3) + plain[-3:]
