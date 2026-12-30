"""Courier onboarding readiness checks for Yala Delivery."""

from __future__ import annotations

from django.utils import timezone

from payments.models import DriverPayoutMethod
from taxi.drivers.models import DriverDocument, DriverProfile

from legal.services import (
    courier_has_complete_signature,
    courier_requires_resign,
    courier_terms_version_current,
    serialize_courier_signature,
)

from .models import DriverDeliverySettings
from .vehicle_types import get_delivery_vehicle_label, normalize_delivery_vehicle_type

BICYCLE_COURIER_VEHICLE_TYPES = ("bicycle",)
WALKING_COURIER_VEHICLE_TYPES = ("walking",)
LIGHT_COURIER_VEHICLE_TYPES = ("walking", "bicycle")
MOTOR_VEHICLE_COURIER_TYPES = ("motorcycle", "car")

BICYCLE_COURIER_DOCUMENT_TYPES = [
    "national_id_front",
    "national_id_back",
]

# Walking couriers prove their identity only. A passport is accepted instead of
# the National ID front/back pair (see ``_courier_documents_complete``). No
# driving licence, vehicle registration or insurance is ever requested.
WALKING_COURIER_DOCUMENT_TYPES = [
    "national_id_front",
    "national_id_back",
]

WALKING_ALTERNATIVE_IDENTITY_TYPES = ("passport",)

MOTORCYCLE_COURIER_DOCUMENT_TYPES = [
    "national_id_front",
    "national_id_back",
    "license",
    "carte_grise",
    "insurance",
]

CAR_COURIER_DOCUMENT_TYPES = [
    "national_id_front",
    "national_id_back",
    "license",
    "carte_grise",
    "insurance",
]

# Legacy single-side National ID (already approved / uploaded before front+back)
LEGACY_NATIONAL_ID_TYPE = "national_id"
NATIONAL_ID_SIDE_TYPES = ("national_id_front", "national_id_back")

# Legacy alias — motor vehicles use motorcycle or car lists
VEHICLE_COURIER_DOCUMENT_TYPES = MOTORCYCLE_COURIER_DOCUMENT_TYPES

COURIER_STEP_DEFINITIONS = [
    ("account", "Create courier account", "Sign up as a courier with your personal details."),
    (
        "courier_type",
        "Choose courier type",
        "Select walking, bicycle, motorcycle, or vehicle/car for deliveries.",
    ),
    ("profile", "Personal information", "Add your full name, phone number, city, and profile photo."),
    ("vehicle", "Vehicle information", "Add motorcycle or vehicle details when required."),
    ("documents", "Upload documents", "Submit the documents required for your courier type."),
    ("approval", "Submit for admin approval", "Send your application for review before you can go online."),
    ("phone", "Verify phone number", "Confirm your phone number so customers and support can reach you."),
    ("payout", "Withdrawal account", "Add a bank or wallet account to receive delivery earnings."),
]

PROFILE_SETUP_PATH = "/delivery/profile-setup"

DOCUMENT_LABELS = {
    "national_id": "National ID",
    "national_id_front": "National ID — Front",
    "national_id_back": "National ID — Back",
    "passport": "Passport",
    "license": "Driver License",
    "carte_grise": "Carte Grise (Vehicle Registration)",
    "insurance": "Insurance",
    "vignette": "Vignette",
    "vehicle_registration": "Vehicle Registration",
    "plate_number_photo": "Plate Number Photo",
    "profile_photo": "Profile Photo",
}


def _legacy_national_id_document(profile: DriverProfile, uploaded: dict):
    """Return the legacy single National ID row when it still counts toward requirements."""
    legacy = uploaded.get(LEGACY_NATIONAL_ID_TYPE)
    if legacy and legacy.status not in {"rejected", "replacement_required"}:
        return legacy
    return None


def _settings_vehicle_type(profile: DriverProfile) -> str:
    settings = DriverDeliverySettings.objects.filter(driver=profile.user).first()
    return getattr(settings, "delivery_vehicle_type", "") or ""


def get_courier_approval_blockers(
    profile: DriverProfile, delivery_vehicle_type: str = ""
) -> dict:
    """Everything that must be satisfied before a courier may be approved.

    This is the single server-side gate used by every courier approval path
    (`security.views.admin_courier_action` and
    `admin_approvals.views.courier_action`), so an approval can never succeed while
    the vehicle-type requirements are incomplete — whichever admin screen is used.

    Rules:
    * Only the documents required for the courier's own vehicle type are demanded —
      a bicycle courier is never asked for automobile documents (license, carte
      grise, insurance).
    * A rejected or expired document counts as unsatisfied; a document that is
      uploaded and pending review satisfies "uploaded" (the review itself is a
      separate, audited admin step).
    * The courier e-signature agreement is a hard gate as well.
    """
    vehicle_type = normalize_delivery_vehicle_type(
        delivery_vehicle_type or _settings_vehicle_type(profile)
    )
    required_types = list(get_required_courier_document_types(vehicle_type))
    state = _courier_documents_complete(profile, vehicle_type)

    from legal.services import courier_has_complete_signature

    signature_complete = bool(courier_has_complete_signature(profile))

    missing = list(state["missing_document_types"])
    expired = list(state["expired_document_types"])
    reasons: list[str] = []
    if missing:
        reasons.append(
            "Missing or rejected document(s): "
            + ", ".join(DOCUMENT_LABELS.get(doc, doc) for doc in missing)
        )
    if expired:
        reasons.append(
            "Expired document(s): "
            + ", ".join(DOCUMENT_LABELS.get(doc, doc) for doc in expired)
        )
    if not signature_complete:
        reasons.append("Courier agreement signature is incomplete")

    registration = {}
    if is_walking_courier(vehicle_type):
        registration = walking_registration_blockers(profile)
        reasons.extend(registration["reasons"])

    return {
        "vehicle_type": vehicle_type,
        "vehicle_label": get_delivery_vehicle_label(vehicle_type),
        "required_document_types": required_types,
        "required_document_labels": [
            DOCUMENT_LABELS.get(doc, doc) for doc in required_types
        ],
        "missing_document_types": missing,
        "expired_document_types": expired,
        "signature_complete": signature_complete,
        "walking_registration": registration,
        "blocked": bool(
            missing
            or expired
            or not signature_complete
            or registration.get("blocked", False)
        ),
        "reasons": reasons,
    }


def walking_registration_blockers(profile: DriverProfile) -> dict:
    """Walking-courier registration requirements checked before approval.

    A walking courier needs a date of birth proving the minimum age, a
    neighbourhood, an identity document number, a profile photograph and the
    delivery safety-rules acceptance. No driving licence, vehicle registration
    or vehicle insurance is ever required.
    """
    from .walking import WALKING_DEFAULT_MIN_AGE, age_on, walking_config

    settings = DriverDeliverySettings.objects.filter(driver=profile.user).first()
    user = profile.user
    reasons: list[str] = []
    config = walking_config(active_only=False)
    minimum_age = getattr(config, "min_courier_age", WALKING_DEFAULT_MIN_AGE) or WALKING_DEFAULT_MIN_AGE

    dob = getattr(settings, "courier_date_of_birth", None)
    if not dob:
        reasons.append("Date of birth is missing")
    elif age_on(dob) < minimum_age:
        reasons.append(f"Courier must be at least {minimum_age} years old")

    if not (getattr(settings, "operating_neighborhood", "") or "").strip():
        reasons.append("Operating neighbourhood is missing")

    identity_number = (
        (getattr(settings, "courier_identity_number", "") or "").strip()
        or (getattr(user, "national_id_number", "") or "").strip()
    )
    if not identity_number:
        reasons.append("National ID or passport number is missing")

    if not getattr(user, "profile_picture", None):
        reasons.append("Profile photograph is missing")

    if not getattr(settings, "walking_safety_rules_accepted", False):
        reasons.append("Delivery safety rules have not been accepted")

    return {
        "blocked": bool(reasons),
        "reasons": reasons,
        "date_of_birth": dob.isoformat() if dob else None,
        "operating_neighborhood": getattr(settings, "operating_neighborhood", "") or "",
        "identity_type": getattr(settings, "courier_identity_type", "") or "national_id",
        "identity_number_present": bool(identity_number),
        "profile_photo_present": bool(getattr(user, "profile_picture", None)),
        "safety_rules_accepted": bool(
            getattr(settings, "walking_safety_rules_accepted", False)
        ),
        "vehicle_documents_required": False,
    }


def get_required_courier_document_types(delivery_vehicle_type: str) -> list[str]:
    vehicle_type = normalize_delivery_vehicle_type(delivery_vehicle_type)
    if vehicle_type in WALKING_COURIER_VEHICLE_TYPES:
        return list(WALKING_COURIER_DOCUMENT_TYPES)
    if vehicle_type in BICYCLE_COURIER_VEHICLE_TYPES:
        return list(BICYCLE_COURIER_DOCUMENT_TYPES)
    if vehicle_type == "motorcycle":
        return list(MOTORCYCLE_COURIER_DOCUMENT_TYPES)
    return list(CAR_COURIER_DOCUMENT_TYPES)


def is_bicycle_courier(delivery_vehicle_type: str) -> bool:
    return normalize_delivery_vehicle_type(delivery_vehicle_type) in BICYCLE_COURIER_VEHICLE_TYPES


def is_walking_courier(delivery_vehicle_type: str) -> bool:
    return normalize_delivery_vehicle_type(delivery_vehicle_type) in WALKING_COURIER_VEHICLE_TYPES


def is_motor_vehicle_courier(delivery_vehicle_type: str) -> bool:
    return normalize_delivery_vehicle_type(delivery_vehicle_type) in MOTOR_VEHICLE_COURIER_TYPES


def is_light_courier_vehicle(delivery_vehicle_type: str) -> bool:
    """Walking and bicycle couriers have the lightest document requirements."""
    return normalize_delivery_vehicle_type(delivery_vehicle_type) in LIGHT_COURIER_VEHICLE_TYPES


def _profile_fields_complete(user, delivery_vehicle_type: str = "") -> bool:
    base_complete = bool(
        (user.first_name or "").strip()
        and (user.last_name or "").strip()
        and (user.phone_number or "").strip()
        and user.city_id
    )
    if not base_complete:
        return False
    if is_light_courier_vehicle(delivery_vehicle_type):
        return bool(getattr(user, "profile_picture", None))
    return True


def _is_placeholder_vehicle(profile: DriverProfile) -> bool:
    make = (profile.vehicle_make or "").strip().upper()
    model = (profile.vehicle_model or "").strip().upper()
    return make == "TEMP" or model == "TEMP"


def _vehicle_info_complete(profile: DriverProfile | None, delivery_vehicle_type: str) -> bool:
    if not profile:
        return False

    vehicle_type = normalize_delivery_vehicle_type(delivery_vehicle_type)
    if vehicle_type in LIGHT_COURIER_VEHICLE_TYPES:
        return True

    if _is_placeholder_vehicle(profile):
        return False

    make = (profile.vehicle_make or "").strip()
    model = (profile.vehicle_model or "").strip()
    color = (profile.vehicle_color or "").strip()
    if not make or not model or not color:
        return False

    plate = (profile.plate_number or profile.vehicle_plate or "").strip()
    return bool(plate)


def _courier_type_selected(settings: DriverDeliverySettings | None) -> bool:
    return bool(settings and settings.delivery_vehicle_type)


def _application_submitted(profile: DriverProfile | None, courier_approval: str = "") -> bool:
    """Whether a courier application is in-flight or approved.

    ``courier_approval`` is the independent courier approval state stored on
    DriverDeliverySettings — not DriverProfile.status (the driver approval).
    """
    if not profile:
        return False
    if courier_approval == "approved":
        return True
    return bool(
        courier_has_complete_signature(profile)
        and courier_approval == "pending_review"
    )


def get_courier_documents_review_state(
    profile: DriverProfile, delivery_vehicle_type: str
) -> dict:
    return _courier_documents_complete(profile, delivery_vehicle_type)


def _walking_identity_documented(uploaded: dict, legacy, account_national_id) -> bool:
    """A walking courier proves identity with a passport OR a National ID."""
    if legacy is not None:
        return True
    if account_national_id:
        return True
    passport = uploaded.get("passport")
    if passport and passport.status not in {"rejected", "replacement_required"}:
        return True
    return False


def _courier_documents_complete(
    profile: DriverProfile, delivery_vehicle_type: str, approval_status: str = ""
) -> dict:
    required_types = set(get_required_courier_document_types(delivery_vehicle_type))
    today = timezone.now().date()
    uploaded = {
        document.document_type: document
        for document in DriverDocument.objects.filter(driver=profile)
    }
    legacy_national_id = _legacy_national_id_document(profile, uploaded)
    account_national_id = bool(getattr(profile.user, "national_id_document", None))
    walking_courier = is_walking_courier(delivery_vehicle_type)

    if walking_courier:
        # Passport (or a legacy/account National ID) replaces the front/back
        # pair, and only the identity proof is required.
        identity_documented = _walking_identity_documented(
            uploaded, legacy_national_id, account_national_id
        )
        missing_types: list[str] = []
        expired_types: list[str] = []
        if not identity_documented:
            for doc_type in ("national_id_front", "national_id_back"):
                document = uploaded.get(doc_type)
                if not document or document.status in {"rejected", "replacement_required"}:
                    missing_types.append(doc_type)
                elif document.expires_at and document.expires_at < today:
                    expired_types.append(doc_type)
        else:
            for doc_type in ("national_id", *WALKING_ALTERNATIVE_IDENTITY_TYPES):
                document = uploaded.get(doc_type)
                if document and document.expires_at and document.expires_at < today:
                    expired_types.append(doc_type)

        all_uploaded = not missing_types and not expired_types
        review_status = approval_status or profile.status
        under_review = all_uploaded and review_status in {"pending", "pending_review"}
        return {
            "all_required_documents_uploaded": all_uploaded,
            "documents_under_review": under_review,
            "missing_document_types": missing_types,
            "expired_document_types": expired_types,
        }

    missing_types: list[str] = []
    expired_types: list[str] = []

    for doc_type in required_types:
        if doc_type in NATIONAL_ID_SIDE_TYPES:
            if legacy_national_id is not None:
                # Preserve existing single National ID records (e.g. Aichetou).
                if (
                    legacy_national_id.expires_at
                    and legacy_national_id.expires_at < today
                ):
                    if LEGACY_NATIONAL_ID_TYPE not in expired_types:
                        expired_types.append(LEGACY_NATIONAL_ID_TYPE)
                continue
            if account_national_id:
                continue
        document = uploaded.get(doc_type)
        if not document or document.status in {"rejected", "replacement_required"}:
            missing_types.append(doc_type)
            continue
        if document.expires_at and document.expires_at < today:
            expired_types.append(doc_type)

    all_uploaded = len(missing_types) == 0 and len(expired_types) == 0
    review_status = approval_status or profile.status
    under_review = all_uploaded and review_status in {"pending", "pending_review"}

    return {
        "all_required_documents_uploaded": all_uploaded,
        "documents_under_review": under_review,
        "missing_document_types": missing_types,
        "expired_document_types": expired_types,
    }


def _has_payout_method(user) -> bool:
    return DriverPayoutMethod.objects.filter(driver=user).exists()


def _build_step(
    step_id, title, description, complete, action_path="", status="pending", blocking=True
):
    return {
        "id": step_id,
        "title": title,
        "description": description,
        "complete": complete,
        "status": "complete" if complete else status,
        "action_path": action_path,
        "blocking": blocking,
    }


def _build_wizard_steps(steps, light_courier: bool) -> list[dict]:
    """Return only the 5 wizard-relevant steps with visibility flag.

    Maps the 8-step onboarding list to the 5-step profile setup wizard:
    courier_type, profile, vehicle, documents, approval.
    Walking and bicycle couriers have the vehicle step marked as not visible.
    """
    wizard_step_ids = {"courier_type", "profile", "vehicle", "documents", "approval"}
    wizard_steps = []
    for step in steps:
        if step["id"] not in wizard_step_ids:
            continue
        visible = True
        if step["id"] == "vehicle" and light_courier:
            visible = False
        wizard_steps.append({**step, "visible": visible})
    return wizard_steps


def build_courier_onboarding_state(user, request=None) -> dict:
    """Return courier onboarding progress for the authenticated user."""
    _ = request

    if not user or not getattr(user, "is_authenticated", False):
        steps = [
            _build_step(
                step_id,
                title,
                description,
                complete=False,
                action_path="/register?next=/delivery/courier",
                status="required",
            )
            for step_id, title, description in COURIER_STEP_DEFINITIONS
        ]
        return {
            "ready": False,
            "can_deliver": False,
            "message": "Create a courier account to get started.",
            "delivery_vehicle_type": "",
            "driver_status": "",
            "steps": steps,
        }

    profile = DriverProfile.objects.filter(user=user).first()
    settings = DriverDeliverySettings.objects.filter(driver=user).first()
    delivery_vehicle_type = settings.delivery_vehicle_type if settings else ""

    # Multi-role: any authenticated account may activate the courier role —
    # the courier approval lives on DriverDeliverySettings.courier_status,
    # independent from DriverProfile.status (driver) and rider_status (rider).
    has_account = bool(user and user.is_authenticated)
    courier_approval = getattr(settings, "courier_status", "") or "pending"
    phone_verified = bool(user.is_phone_verified)
    # Temporary CEO-authorized exception (reversible via settings, see
    # taxi.settings.YALA_PHONE_VERIFICATION_REQUIRED): while the Moorsyl SMS
    # outage lasts, phone verification stays in the checklist but does not
    # block courier activation.
    from authapp.phone_views import phone_verification_required

    phone_required = phone_verification_required()
    profile_complete = _profile_fields_complete(user, delivery_vehicle_type)
    walking_registration = {}
    if profile and is_walking_courier(delivery_vehicle_type):
        walking_registration = walking_registration_blockers(profile)
        if walking_registration["blocked"]:
            profile_complete = False
    vehicle_complete = _vehicle_info_complete(profile, delivery_vehicle_type)
    courier_type_complete = _courier_type_selected(settings)
    if profile and courier_type_complete:
        documents_state = _courier_documents_complete(
            profile, delivery_vehicle_type, courier_approval
        )
    else:
        documents_state = {
            "all_required_documents_uploaded": False,
            "documents_under_review": False,
            "missing_document_types": [],
            "expired_document_types": [],
        }
    documents_complete = documents_state["all_required_documents_uploaded"]
    application_submitted = _application_submitted(profile, courier_approval)
    payout_complete = _has_payout_method(user)
    approved = courier_approval == "approved"
    is_suspended = bool(settings and settings.is_suspended)
    has_expired_documents = bool(documents_state["expired_document_types"])
    profile_under_review = courier_approval == "pending_review"
    courier_status = "suspended" if is_suspended else courier_approval
    walking_courier = is_walking_courier(delivery_vehicle_type)
    bicycle_courier = is_bicycle_courier(delivery_vehicle_type)
    light_courier = is_light_courier_vehicle(delivery_vehicle_type)
    motorcycle_courier = normalize_delivery_vehicle_type(delivery_vehicle_type) == "motorcycle"
    if walking_courier:
        documents_description = (
            "Upload a clear photo of your National ID (front and back) or your passport. "
            "No driving licence, vehicle registration or insurance is required."
        )
    elif bicycle_courier:
        documents_description = "Upload clear photos of your National ID (front and back)."
    elif motorcycle_courier:
        documents_description = (
            "Upload National ID (front and back), driving license, motorcycle registration, and insurance."
        )
    else:
        documents_description = (
            "Upload National ID (front and back), driving license, vehicle registration, and insurance."
        )

    steps = [
        _build_step(
            "account",
            COURIER_STEP_DEFINITIONS[0][1],
            COURIER_STEP_DEFINITIONS[0][2],
            has_account,
            "/register?next=/delivery/profile-setup",
            "required" if not has_account else "complete",
        ),
        _build_step(
            "courier_type",
            COURIER_STEP_DEFINITIONS[1][1],
            COURIER_STEP_DEFINITIONS[1][2],
            courier_type_complete,
            PROFILE_SETUP_PATH,
        ),
        _build_step(
            "profile",
            COURIER_STEP_DEFINITIONS[2][1],
            COURIER_STEP_DEFINITIONS[2][2],
            profile_complete,
            PROFILE_SETUP_PATH,
        ),
        _build_step(
            "vehicle",
            COURIER_STEP_DEFINITIONS[3][1],
            COURIER_STEP_DEFINITIONS[3][2],
            vehicle_complete,
            PROFILE_SETUP_PATH,
            "complete" if light_courier and courier_type_complete else "required",
        ),
        _build_step(
            "documents",
            COURIER_STEP_DEFINITIONS[4][1],
            documents_description,
            documents_complete,
            PROFILE_SETUP_PATH,
            "under_review"
            if documents_state["documents_under_review"]
            else "required",
        ),
        _build_step(
            "approval",
            COURIER_STEP_DEFINITIONS[5][1],
            COURIER_STEP_DEFINITIONS[5][2],
            approved,
            PROFILE_SETUP_PATH,
            "under_review"
            if application_submitted and not approved
            else "required",
        ),
        _build_step(
            "phone",
            COURIER_STEP_DEFINITIONS[6][1],
            COURIER_STEP_DEFINITIONS[6][2],
            phone_verified,
            "/delivery/settings",
            blocking=phone_required,
        ),
        _build_step(
            "payout",
            COURIER_STEP_DEFINITIONS[7][1],
            COURIER_STEP_DEFINITIONS[7][2],
            payout_complete,
            "/delivery/bank",
        ),
    ]

    ready = (
        all(
            step["complete"]
            for step in steps
            if phone_required or step["id"] != "phone"
        )
        and approved
        and not is_suspended
    )
    signature_complete = courier_has_complete_signature(profile)
    requires_resign = courier_requires_resign(profile) or (
        approved and not courier_terms_version_current(profile)
    )
    can_deliver = ready and not requires_resign
    if requires_resign:
        ready = False
    if is_suspended:
        message = settings.suspension_reason or "Your courier account is suspended."
    elif has_expired_documents:
        message = "Document expired. Please update before going online."
    elif courier_approval == "rejected":
        message = (
            profile.application_rejection_reason
            if profile and profile.application_rejection_reason
            else "Your courier application was rejected. Update your profile and resubmit."
        )
    elif profile_under_review or (application_submitted and not approved):
        message = "Your Yala Delivery profile is under review."
    elif not has_account:
        message = "Create a courier account to continue."
    elif not courier_type_complete:
        message = "Choose how you will deliver: walking, bicycle, motorcycle, or vehicle."
    elif not profile_complete:
        message = (
            "Complete your personal information, identity, neighbourhood, date of birth, "
            "profile photo and safety-rules acceptance."
            if walking_courier
            else "Complete your personal information."
        )
    elif not vehicle_complete:
        message = "Add your motorcycle or vehicle details."
    elif not documents_complete:
        message = documents_description
    elif requires_resign:
        message = "Updated terms require your electronic signature before you can deliver."
    elif not signature_complete and not application_submitted:
        message = "Sign the courier agreement electronically before submitting your application."
    elif not application_submitted:
        message = "Submit your courier application for admin approval."
    elif phone_required and not phone_verified:
        message = "Verify your phone number to continue."
    elif not payout_complete:
        message = "Add a withdrawal account to receive earnings."
    else:
        message = "Your courier profile is complete. You can start delivering."

    return {
        "ready": ready,
        "can_deliver": can_deliver,
        "message": message,
        "courier_status": courier_status,
        "profile_under_review": profile_under_review,
        "has_expired_documents": has_expired_documents,
        "delivery_vehicle_type": delivery_vehicle_type,
        "bicycle_courier": bicycle_courier,
        "walking_courier": walking_courier,
        "motor_vehicle_courier": is_motor_vehicle_courier(delivery_vehicle_type),
        "light_courier_vehicle": light_courier,
        "walking_registration": walking_registration,
        "vehicle_required": not light_courier,
        "required_document_types": get_required_courier_document_types(delivery_vehicle_type) if courier_type_complete else [],
        "driver_status": profile.status if profile else "missing",
        "terms_accepted": bool(profile and profile.terms_accepted),
        "terms_accepted_at": profile.terms_accepted_at.isoformat() if profile and profile.terms_accepted_at else None,
        "terms_version": profile.terms_version if profile else "",
        "signature": serialize_courier_signature(profile, request),
        "requires_resign": requires_resign,
        "documents_under_review": documents_state["documents_under_review"],
        "missing_document_types": documents_state["missing_document_types"],
        "expired_document_types": documents_state["expired_document_types"],
        "is_suspended": is_suspended,
        "suspension_reason": settings.suspension_reason if settings and is_suspended else "",
        "phone_verification_required": phone_required,
        "steps": steps,
        "wizard_steps": _build_wizard_steps(steps, light_courier),
    }


def courier_delivery_blocked_message(user) -> str:
    """Return a user-facing error when courier actions are blocked."""
    from account_lifecycle.services import restriction_message

    restricted = restriction_message(user, "delivery_accept")
    if restricted:
        # A "pending" DriverProfile on an approved courier is the courier
        # bootstrap record — it was never submitted for taxi approval, so the
        # courier approval on DriverDeliverySettings governs delivery work
        # (multi-role independence). A submitted application
        # (pending_review) or a rejection still blocks.
        if restricted == "This account is pending approval.":
            courier = DriverDeliverySettings.objects.filter(driver=user).first()
            profile = DriverProfile.objects.filter(user=user).first()
            if not (
                courier
                and courier.courier_status == "approved"
                and profile
                and profile.status == "pending"
            ):
                return restricted
        else:
            return restricted
    state = build_courier_onboarding_state(user)
    if state["ready"]:
        return ""
    return state["message"]


def ensure_driver_profile_for_courier(user) -> DriverProfile:
    profile, _ = DriverProfile.objects.get_or_create(
        user=user,
        defaults={
            "plate_number": "TEMP-PLATE",
            "vehicle_plate": "TEMP-PLATE",
            "vehicle_make": "TEMP",
            "vehicle_model": "TEMP",
            "vehicle_color": "TEMP",
        },
    )
    return profile
