"""Admin driver-document register built from DriverProfile and DriverDocument rows.

Every eligible registered driver is included, including drivers who have not
uploaded required documents. Statistics are counted from those same rows.
Document statuses may overlap; the registered-driver total is exclusive.
"""

from __future__ import annotations

from datetime import date, timedelta

from django.db.models import Prefetch, Q
from django.utils import timezone

from cities.operating_catalog import APPROVED_OPERATING_CITIES, operating_key
from cities.operations_center import assigned_operating_keys
from deliveries.courier_onboarding import get_required_courier_document_types
from deliveries.models import DriverDeliverySettings
from taxi.drivers.models import DriverDocument, DriverProfile
from taxi.drivers.services.document_service import (
    EXPIRATION_WARNING_DAYS,
    REQUIRED_DOCUMENT_TYPES,
    DocumentService,
    get_document_display_status,
)
from taxi.media_security import protected_media_url

PENDING_STATUSES = frozenset({"pending_review", "information_requested", "uploaded", "pending"})
REJECTED_STATUSES = frozenset({"rejected", "replacement_required"})

DOCUMENT_TYPE_LABELS = {
    "license": "Driver's license",
    "national_id": "National identity card",
    "national_id_front": "National identity card — front",
    "national_id_back": "National identity card — back",
    "passport": "Passport",
    "insurance": "Vehicle insurance",
    "carte_grise": "Vehicle registration",
    "vignette": "Vehicle inspection certificate",
    "vehicle_registration": "Vehicle registration",
    "plate_number_photo": "Plate number photograph",
    "profile_photo": "Driver profile photograph",
}


def driver_visible_to_admin(user, profile: DriverProfile) -> bool:
    allowed = assigned_operating_keys(user)
    if allowed is None:
        return True
    city_name = getattr(getattr(profile.user, "city", None), "name", "") or ""
    key = operating_key(city_name)
    return bool(key and key in allowed)


def admin_can_verify_documents(user) -> bool:
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True
    from operations.admin_permissions_service import _build_actions

    return bool(_build_actions(user).get("drivers.verify_documents"))


def scoped_driver_queryset(user):
    qs = (
        DriverProfile.objects.select_related("user", "user__city")
        .prefetch_related(
            Prefetch(
                "documents",
                queryset=DriverDocument.objects.select_related("reviewed_by").order_by(
                    "document_type", "-uploaded_at"
                ),
            )
        )
        .order_by("-id")
    )
    allowed = assigned_operating_keys(user)
    if allowed is None:
        return qs
    if not allowed:
        return qs.none()
    city_q = Q()
    for spec in APPROVED_OPERATING_CITIES:
        key = operating_key(spec["name"])
        if key in allowed:
            city_q |= Q(user__city__name__iexact=spec["name"])
            if key == "nouakchott":
                city_q |= Q(user__city__name__istartswith="Nouakchott")
            if key == "aioun":
                city_q |= Q(user__city__name__istartswith="Aïoun") | Q(
                    user__city__name__istartswith="Aioun"
                )
    return qs.filter(city_q) if city_q else qs.none()


def _courier_settings_map(user_ids):
    rows = DriverDeliverySettings.objects.filter(driver_id__in=user_ids)
    return {row.driver_id: row for row in rows}


def required_types_for(profile: DriverProfile, settings=None) -> list[str]:
    if settings is not None and getattr(settings, "delivery_mode_enabled", False):
        vehicle_type = getattr(settings, "delivery_vehicle_type", "") or "motorcycle"
        return list(get_required_courier_document_types(vehicle_type))
    return list(REQUIRED_DOCUMENT_TYPES)


def _latest_documents(profile: DriverProfile) -> dict[str, DriverDocument]:
    latest = {}
    for document in profile.documents.all():
        latest.setdefault(document.document_type, document)
    return latest


def _iso(value):
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _reviewer_name(document: DriverDocument | None) -> str:
    if document is None or document.reviewed_by is None:
        return ""
    reviewer = document.reviewed_by
    return (reviewer.get_full_name() or reviewer.email or "").strip()


def _document_payload(document: DriverDocument | None, request, document_type: str, required: bool):
    if document is None:
        return {
            "id": None,
            "document_type": document_type,
            "document_type_display": DOCUMENT_TYPE_LABELS.get(
                document_type, document_type.replace("_", " ").title()
            ),
            "required": required,
            "is_uploaded": False,
            "status": "missing",
            "display_status": "missing",
            "file_url": None,
            "uploaded_at": None,
            "issued_at": None,
            "expires_at": None,
            "reviewed_at": None,
            "reviewed_by": "",
            "rejection_reason": "",
            "admin_request_note": "",
        }
    file_url = protected_media_url(request, document.file) if document.file else None
    return {
        "id": document.id,
        "document_type": document.document_type,
        "document_type_display": DOCUMENT_TYPE_LABELS.get(
            document.document_type, document.get_document_type_display()
        ),
        "required": required,
        "is_uploaded": bool(document.file),
        "status": document.status,
        "display_status": get_document_display_status(document),
        "file_url": file_url,
        "uploaded_at": _iso(document.uploaded_at),
        "issued_at": _iso(document.issued_at),
        "expires_at": _iso(document.expires_at),
        "reviewed_at": _iso(document.reviewed_at),
        "reviewed_by": _reviewer_name(document),
        "rejection_reason": document.rejection_reason or "",
        "admin_request_note": document.admin_request_note or "",
    }


def _last_updated(profile: DriverProfile, documents) -> str | None:
    stamps = []
    for document in documents:
        if document.reviewed_at:
            stamps.append(document.reviewed_at)
        if document.uploaded_at:
            stamps.append(document.uploaded_at)
    if stamps:
        return max(stamps).isoformat()
    joined = getattr(profile.user, "date_joined", None)
    return joined.isoformat() if joined else None


def _expiration_status(documents, today: date) -> str:
    horizon = today + timedelta(days=EXPIRATION_WARNING_DAYS)
    has_expiry = False
    expiring = False
    for document in documents:
        if not document.expires_at:
            continue
        has_expiry = True
        if document.expires_at < today:
            return "expired"
        if document.expires_at <= horizon:
            expiring = True
    if expiring:
        return "expiring_30"
    if has_expiry:
        return "valid"
    return "none"


def build_driver_register_row(profile: DriverProfile, request=None, settings=None, include_files=False):
    service = DocumentService()
    required = required_types_for(profile, settings)
    latest = _latest_documents(profile)
    alerts = service.get_expired_or_missing(profile, required_types=required)
    missing_types = [alert.document_type for alert in alerts if alert.reason == "missing"]
    expired_types = [alert.document_type for alert in alerts if alert.reason == "expired"]

    today = timezone.localdate()
    horizon = today + timedelta(days=EXPIRATION_WARNING_DAYS)
    expiring_types = []
    for doc_type in required:
        document = latest.get(doc_type)
        if document is None and doc_type == "carte_grise":
            document = latest.get("vehicle_registration")
        if document is None or not document.expires_at:
            continue
        if today <= document.expires_at <= horizon:
            expiring_types.append(doc_type)

    uploaded_docs = [doc for doc in latest.values() if doc.file]
    pending = any(doc.status in PENDING_STATUSES for doc in uploaded_docs)
    rejected = any(doc.status in REJECTED_STATUSES for doc in uploaded_docs)

    required_approved = True
    for doc_type in required:
        document = latest.get(doc_type)
        if document is None and doc_type == "carte_grise":
            document = latest.get("vehicle_registration")
        if document is None or not document.file:
            if service._legacy_satisfies_required_type(profile, doc_type):
                required_approved = False
                continue
            required_approved = False
            continue
        if document.status != "approved":
            required_approved = False
        if document.expires_at and document.expires_at < today:
            required_approved = False

    documents_verified = (
        required_approved and not missing_types and not expired_types and bool(required)
    )

    if missing_types:
        verification_status = "missing"
    elif rejected:
        verification_status = "rejected"
    elif pending:
        verification_status = "awaiting_verification"
    elif documents_verified:
        verification_status = "verified"
    elif expired_types:
        verification_status = "expired"
    else:
        verification_status = "incomplete"

    user = profile.user
    full_name = (user.get_full_name() or "").strip() or user.email
    identification = (getattr(user, "national_id_number", "") or "").strip()
    driver_code = (profile.driver_code or "").strip()
    category = profile.get_driver_category_display() if profile.driver_category else ""
    vehicle = profile.get_car_type_display() if profile.car_type else ""
    city_name = user.city.name if user.city else ""

    slots = []
    if include_files:
        seen = set()
        for doc_type in required:
            document = latest.get(doc_type)
            if document is None and doc_type == "carte_grise":
                document = latest.get("vehicle_registration")
            slots.append(_document_payload(document, request, doc_type, True))
            seen.add(doc_type)
            if document is not None:
                seen.add(document.document_type)
        for doc_type, document in latest.items():
            if doc_type in seen:
                continue
            slots.append(_document_payload(document, request, doc_type, False))

    return {
        "id": profile.id,
        "driver_id": profile.id,
        "user_id": user.id,
        "identification_number": identification or driver_code or str(profile.id),
        "national_id_number": identification,
        "driver_code": driver_code,
        "full_name": full_name,
        "phone_number": profile.phone_number or getattr(user, "phone_number", "") or "",
        "email": user.email,
        "city": city_name,
        "vehicle_category": category or vehicle or "",
        "car_type": profile.car_type or "",
        "driver_category": profile.driver_category or "",
        "account_status": profile.status,
        "registered_at": user.date_joined.isoformat() if user.date_joined else None,
        "required_documents": len(required),
        "required_document_types": required,
        "uploaded_documents": len(uploaded_docs),
        "uploaded_document_types": [doc.document_type for doc in uploaded_docs],
        "missing_document_types": missing_types,
        "expired_document_types": expired_types,
        "expiring_document_types": expiring_types,
        "verification_status": verification_status,
        "expiration_status": _expiration_status(uploaded_docs, today),
        "last_updated": _last_updated(profile, uploaded_docs),
        "flags": {
            "documents_verified": documents_verified,
            "awaiting_verification": pending,
            "rejected_documents": rejected,
            "expired_documents": bool(expired_types)
            or _expiration_status(uploaded_docs, today) == "expired",
            "expiring_within_30_days": bool(expiring_types),
            "missing_required_documents": bool(missing_types),
        },
        "documents": slots if include_files else [],
        "is_courier": bool(settings and getattr(settings, "delivery_mode_enabled", False)),
    }


def compute_register_statistics(rows: list[dict]) -> dict:
    return {
        "registered_drivers": len(rows),
        "documents_verified": sum(1 for row in rows if row["flags"]["documents_verified"]),
        "awaiting_verification": sum(1 for row in rows if row["flags"]["awaiting_verification"]),
        "rejected_documents": sum(1 for row in rows if row["flags"]["rejected_documents"]),
        "expired_documents": sum(1 for row in rows if row["flags"]["expired_documents"]),
        "expiring_within_30_days": sum(
            1 for row in rows if row["flags"]["expiring_within_30_days"]
        ),
        "missing_required_documents": sum(
            1 for row in rows if row["flags"]["missing_required_documents"]
        ),
        "counting_rules": {
            "registered_drivers": "exclusive",
            "documents_verified": "exclusive_complete_set",
            "awaiting_verification": "overlapping",
            "rejected_documents": "overlapping",
            "expired_documents": "overlapping",
            "expiring_within_30_days": "overlapping",
            "missing_required_documents": "overlapping",
            "note": (
                "Registered drivers counts each eligible driver once. "
                "A driver may appear in more than one document-status card."
            ),
        },
    }


def apply_register_filters(rows: list[dict], params) -> list[dict]:
    search = str(params.get("search") or "").strip().lower()
    city = str(params.get("city") or "").strip()
    category = str(params.get("category") or "").strip().lower()
    document_type = str(params.get("document_type") or "").strip()
    verification = str(params.get("verification_status") or "").strip()
    expiration = str(params.get("expiration_status") or "").strip()
    registered_from = str(params.get("registered_from") or "").strip()
    registered_to = str(params.get("registered_to") or "").strip()
    kpi = str(params.get("kpi") or "").strip()

    filtered = []
    for row in rows:
        if city:
            if city == "__unassigned__":
                if str(row.get("city") or "").strip():
                    continue
            elif operating_key(row.get("city")) != operating_key(city) and str(
                row.get("city") or ""
            ).strip().lower() != city.lower():
                continue
        if category:
            haystack = " ".join(
                [
                    str(row.get("vehicle_category") or ""),
                    str(row.get("driver_category") or ""),
                    str(row.get("car_type") or ""),
                ]
            ).lower()
            if category not in haystack:
                continue
        if document_type:
            types = set(row.get("required_document_types") or []) | set(
                row.get("uploaded_document_types") or []
            )
            if document_type not in types:
                continue
        if verification and row.get("verification_status") != verification:
            continue
        if expiration and row.get("expiration_status") != expiration:
            continue
        registered_at = str(row.get("registered_at") or "")[:10]
        if registered_from and registered_at and registered_at < registered_from:
            continue
        if registered_to and registered_at and registered_at > registered_to:
            continue
        if kpi == "verified" and not row["flags"]["documents_verified"]:
            continue
        if kpi == "awaiting" and not row["flags"]["awaiting_verification"]:
            continue
        if kpi == "rejected" and not row["flags"]["rejected_documents"]:
            continue
        if kpi == "expired" and not row["flags"]["expired_documents"]:
            continue
        if kpi == "expiring" and not row["flags"]["expiring_within_30_days"]:
            continue
        if kpi == "missing" and not row["flags"]["missing_required_documents"]:
            continue
        if search:
            blob = " ".join(
                [
                    str(row.get("full_name") or ""),
                    str(row.get("phone_number") or ""),
                    str(row.get("identification_number") or ""),
                    str(row.get("national_id_number") or ""),
                    str(row.get("driver_code") or ""),
                    str(row.get("email") or ""),
                ]
            ).lower()
            if search not in blob:
                continue
        filtered.append(row)
    return filtered


def build_register_payload(user, request, params):
    profiles = list(scoped_driver_queryset(user))
    settings_map = _courier_settings_map([profile.user_id for profile in profiles])
    rows = [
        build_driver_register_row(
            profile,
            request=request,
            settings=settings_map.get(profile.user_id),
            include_files=False,
        )
        for profile in profiles
    ]
    statistics = compute_register_statistics(rows)
    filtered = apply_register_filters(rows, params)

    try:
        page = max(1, int(params.get("page") or 1))
    except (TypeError, ValueError):
        page = 1
    try:
        page_size = int(params.get("page_size") or 25)
    except (TypeError, ValueError):
        page_size = 25
    page_size = min(max(page_size, 1), 200)
    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size)
    page = min(page, total_pages)
    start = (page - 1) * page_size
    page_rows = filtered[start : start + page_size]

    cities = [spec["name"] for spec in APPROVED_OPERATING_CITIES]
    allowed = assigned_operating_keys(user)
    if allowed is not None:
        cities = [name for name in cities if operating_key(name) in allowed]

    categories = sorted(
        {
            row["vehicle_category"]
            for row in rows
            if str(row.get("vehicle_category") or "").strip()
        }
    )
    document_types = sorted(
        {
            doc_type
            for row in rows
            for doc_type in (row.get("required_document_types") or [])
        }
        | set(REQUIRED_DOCUMENT_TYPES)
    )

    return {
        "statistics": statistics,
        "count": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "results": page_rows,
        "cities": cities,
        "categories": categories,
        "document_types": [
            {
                "value": doc_type,
                "label": DOCUMENT_TYPE_LABELS.get(
                    doc_type, doc_type.replace("_", " ").title()
                ),
            }
            for doc_type in document_types
        ],
        "generated_at": timezone.now().isoformat(),
        "scope": "national" if allowed is None else "city",
    }


def build_driver_document_profile(profile: DriverProfile, request, settings=None):
    row = build_driver_register_row(
        profile, request=request, settings=settings, include_files=True
    )
    return {
        "driver_id": profile.id,
        "user_id": profile.user_id,
        "driver": {
            "id": profile.id,
            "user_id": profile.user_id,
            "full_name": row["full_name"],
            "phone_number": row["phone_number"],
            "email": row["email"],
            "city": row["city"],
            "vehicle_category": row["vehicle_category"],
            "identification_number": row["identification_number"],
            "account_status": row["account_status"],
            "registered_at": row["registered_at"],
        },
        "required_document_types": row["required_document_types"],
        "documents": row["documents"],
        "review": {
            "verification_status": row["verification_status"],
            "expiration_status": row["expiration_status"],
            "missing_document_types": row["missing_document_types"],
            "expired_document_types": row["expired_document_types"],
            "flags": row["flags"],
        },
    }
