"""Authenticated delivery of sensitive uploaded media.

Problem: ``/media/`` was served directly by nginx, so every uploaded document —
national IDs, driving licences, insurance files, signatures, delivery proofs —
was retrievable by anyone holding (or guessing) the URL.

Design:

* nginx proxies sensitive ``/media/`` prefixes to :func:`secure_media` instead of
  serving them statically. Public display assets (avatars, driver/vehicle
  photos, storefront images) keep fast static serving.
* Access is granted two ways:

  1. **JWT** — a ``Bearer`` token whose user is a *record owner* of the file
     (or staff). Record ownership is resolved through ``FILE_OWNERSHIP``.
  2. **Signed URL** — ``?e=<expiry>&s=<hmac>`` emitted by serializers via
     :func:`protected_media_url`. This keeps ``<img>`` tags, link previews and
     the installed Android builds working: they cannot send headers, so the
     URL itself carries a short-lived, path-bound grant. The signature is a
     capability issued only after record-level checks at serialization time.

* On success the view returns ``X-Accel-Redirect`` to an ``internal`` nginx
  location — Django never streams file bytes, and the internal location cannot
  be reached from outside.
* Path traversal is rejected before any redirect is produced.
* Denied attempts are written to the audit log. Media paths and signatures are
  never logged in details beyond a redacted prefix.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import posixpath
import time
from urllib.parse import quote, unquote

from django.apps import apps
from django.conf import settings
from django.http import HttpResponse, JsonResponse

logger = logging.getLogger(__name__)

# ── Classification ────────────────────────────────────────────────────────────
# Display assets intentionally shown to other participants (riders see the
# driver photo, merchants show storefront art, QR codes are scanned). These are
# the "legitimate public assets" — everything else under /media/ is protected.
PUBLIC_MEDIA_PREFIXES = (
    "users/profile_pictures/",
    "drivers/photos/",
    "drivers/vehicles/",
    "drivers/qr_codes/",
    "merchants/logos/",
    "merchants/covers/",
    "merchants/products/",
    "seeds/",
    "seed_couriers/",
)

# Path prefix → (model_label, file_field, [owner attribute lookups]).
# ``None`` in the lookups list means the matched record *is* the owner.
# Entries sharing a prefix are tried in order until one resolves a record.
FILE_OWNERSHIP = (
    ("users/national_ids/", "authapp.User", "national_id_document", (None,)),
    ("drivers/licenses/", "drivers.DriverProfile", "license_file", ("user",)),
    ("drivers/registrations/", "drivers.DriverProfile", "vehicle_registration", ("user",)),
    ("drivers/insurance/", "drivers.DriverProfile", "insurance_document", ("user",)),
    ("drivers/vignettes/", "drivers.DriverProfile", "vignette_document", ("user",)),
    ("driver/documents/", "drivers.DriverDocument", "file", ("driver__user",)),
    ("legal/courier_signatures/", "drivers.DriverProfile", "signature_image", ("user",)),
    ("legal/courier_signatures/", "legal.LegalComplianceLog", "signature_image", ("user",)),
    ("legal/driver_signatures/", "drivers.DriverProfile", "driver_signature_image", ("user",)),
    ("legal/driver_signatures/", "legal.LegalComplianceLog", "signature_image", ("user",)),
    ("legal/signatures/", "legal.LegalComplianceLog", "signature_image", ("user",)),
    ("legal/merchant_signatures/", "merchants.Merchant", "signature_image", ("user",)),
    ("merchants/national_ids/", "merchants.Merchant", "national_id", ("user",)),
    ("merchants/licenses/", "merchants.Merchant", "business_license", ("user",)),
    ("merchants/tax/", "merchants.Merchant", "tax_document", ("user",)),
    ("deliveries/proof/", "deliveries.Delivery", "proof_of_delivery", ("customer", "driver")),
    ("deliveries/packages/", "deliveries.Delivery", "package_photo", ("customer", "driver")),
    ("deliveries/prescriptions/", "deliveries.Delivery", "prescription_photo", ("customer", "driver")),
    ("deliveries/signatures/", "deliveries.Delivery", "recipient_signature", ("customer", "driver")),
    ("deliveries/stop_proofs/", "deliveries.DeliveryStop", "proof_photo", ("delivery__customer", "delivery__driver")),
    ("deliveries/disputes/", "deliveries.DeliveryDispute", "photo_evidence", ("delivery__customer", "delivery__driver")),
    ("deliveries/chat/", "deliveries.DeliveryMessage", "image", ("delivery__customer", "delivery__driver", "sender")),
)

SIGNING_SALT = b"yala.media.v1"
DEFAULT_TTL_SECONDS = 60 * 60  # 1 hour — URLs are re-issued on every API fetch.

_INTERNAL_REDIRECT_PREFIX = "/protected-media/"


# ── Path handling ─────────────────────────────────────────────────────────────
def normalize_media_path(raw_path: str) -> str | None:
    """Return a safe relative media path, or None when the input is unsafe.

    Rejects traversal (``..``), absolute paths, backslashes and NUL bytes.
    """
    if not raw_path:
        return None
    try:
        decoded = unquote(str(raw_path), errors="strict")
    except Exception:
        return None
    if "\x00" in decoded or "\\" in decoded:
        return None
    if decoded.startswith("/media/"):
        decoded = decoded[len("/media/"):]
    elif decoded.startswith("media/"):
        decoded = decoded[len("media/"):]
    elif decoded.startswith("/"):
        return None
    normalized = posixpath.normpath(decoded)
    if not normalized or normalized == "." or normalized.startswith("../") or normalized == "..":
        return None
    return normalized


def is_public_media_path(rel_path: str) -> bool:
    return rel_path.startswith(PUBLIC_MEDIA_PREFIXES)


# ── Signing ───────────────────────────────────────────────────────────────────
def _signature(rel_path: str, expiry: int) -> str:
    msg = f"{rel_path}:{expiry}".encode()
    return hmac.new(settings.SECRET_KEY.encode() + SIGNING_SALT, msg, hashlib.sha256).hexdigest()[:40]


def sign_media_path(rel_path: str, ttl_seconds: int = DEFAULT_TTL_SECONDS) -> str:
    """Return the ``e``/``s`` query-string granting access to ``rel_path``."""
    expiry = int(time.time()) + int(ttl_seconds)
    return f"e={expiry}&s={_signature(rel_path, expiry)}"


def verify_media_signature(rel_path: str, expiry: str, signature: str) -> bool:
    try:
        exp = int(expiry)
    except (TypeError, ValueError):
        return False
    if exp < int(time.time()):
        return False
    expected = _signature(rel_path, exp)
    return hmac.compare_digest(expected, str(signature or ""))


def protected_media_url(request, field_or_url, ttl_seconds: int = DEFAULT_TTL_SECONDS) -> str:
    """Serialize a file URL, appending a signature when the path is protected.

    ``field_or_url`` may be a FileField or a URL/name string. Public paths are
    returned unsigned; empty values return "".
    """
    if not field_or_url:
        return ""
    raw = getattr(field_or_url, "url", None) or str(field_or_url)
    rel = normalize_media_path(raw)
    if rel is None:
        return ""
    if is_public_media_path(rel):
        return request.build_absolute_uri(f"/media/{rel}") if request else f"/media/{rel}"
    signed = sign_media_path(rel, ttl_seconds)
    url = f"/media/{quote(rel)}?{signed}"
    return request.build_absolute_uri(url) if request else url


# ── Record-level authorization ────────────────────────────────────────────────
def _resolve_owner(rel_path: str):
    """Return the owning user for a file path, or None when unmapped."""
    for prefix, model_label, field_name, owner_lookups in FILE_OWNERSHIP:
        if not rel_path.startswith(prefix):
            continue
        try:
            model = apps.get_model(model_label)
            record = model.objects.filter(**{field_name: rel_path}).first()
        except Exception:
            logger.exception("media ownership lookup failed", extra={"field": field_name})
            continue
        if record is None:
            continue
        for lookup in owner_lookups:
            if lookup is None:
                return record
            owner = record
            for attr in lookup.split("__"):
                owner = getattr(owner, attr, None)
            if owner is not None:
                return owner
    return None


def user_can_access_media(user, rel_path: str) -> bool:
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_staff", False) or getattr(user, "is_superuser", False):
        return True
    owner = _resolve_owner(rel_path)
    return owner is not None and owner.pk == user.pk


# ── JWT authentication (header or ?access_token= for native/webview clients) ──
def _jwt_user(request):
    from rest_framework_simplejwt.authentication import JWTAuthentication
    from rest_framework_simplejwt.exceptions import InvalidToken, TokenError

    token = None
    header = request.META.get("HTTP_AUTHORIZATION", "")
    if header.startswith("Bearer "):
        token = header[7:]
    elif request.GET.get("access_token"):
        # Fallback for clients that cannot set headers (e.g. webview <img>).
        token = request.GET["access_token"]
    if not token:
        return None
    try:
        validated = JWTAuthentication().get_validated_token(token)
        return JWTAuthentication().get_user(validated)
    except (InvalidToken, TokenError):
        return None
    except Exception:
        return None


def _audit_denial(request, rel_path: str, reason: str) -> None:
    try:
        from security.services.audit_service import log_from_request

        log_from_request(
            request,
            action="media_access_denied",
            entity_type="media",
            summary=f"Denied media access ({reason})",
            entity_id="",
            details={"reason": reason, "prefix": rel_path.split("/")[0] if rel_path else ""},
        )
    except Exception:
        logger.warning("media denial audit failed", exc_info=True)


# ── The view ──────────────────────────────────────────────────────────────────
def secure_media(request, media_path: str):
    """Authorization gate in front of sensitive ``/media/`` files.

    nginx proxies the protected prefixes here; on success we hand the file back
    through ``X-Accel-Redirect`` to the internal ``/protected-media/`` location.
    """
    rel_path = normalize_media_path(media_path)
    if rel_path is None:
        return JsonResponse({"detail": "Invalid path."}, status=400)

    # Public paths should never reach here (nginx serves them directly), but a
    # direct hit on Django must not grant them extra semantics — serve them.
    if is_public_media_path(rel_path):
        response = HttpResponse()
        response["X-Accel-Redirect"] = f"{_INTERNAL_REDIRECT_PREFIX}{quote(rel_path)}"
        return response

    user = _jwt_user(request)
    signature_ok = verify_media_signature(
        rel_path, request.GET.get("e"), request.GET.get("s")
    )

    if not signature_ok:
        if user is None:
            _audit_denial(request, rel_path, "unauthenticated")
            return JsonResponse({"detail": "Authentication required."}, status=401)
        if not user_can_access_media(user, rel_path):
            _audit_denial(request, rel_path, "forbidden")
            return JsonResponse({"detail": "You do not have access to this file."}, status=403)

    response = HttpResponse()
    response["X-Accel-Redirect"] = f"{_INTERNAL_REDIRECT_PREFIX}{quote(rel_path)}"
    response["Cache-Control"] = "private, no-store"
    return response
