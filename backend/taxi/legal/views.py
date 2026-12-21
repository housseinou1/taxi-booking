"""Legal compliance API endpoints."""

from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_POST, require_safe
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from account_lifecycle.services import LifecycleError, self_service_anonymize
from deliveries.courier_onboarding import ensure_driver_profile_for_courier
from legal.models import AccountDeletionRequest
from legal.constants import (
    COURIER_LEGAL_DECLARATION,
    COURIER_TERMS_VERSION,
    CUSTOMER_DELIVERY_TERMS_VERSION,
    CUSTOMER_PRIVACY_VERSION,
    DRIVER_AGREEMENT_VERSION,
    DRIVER_LEGAL_DECLARATION,
    MERCHANT_LEGAL_DECLARATION,
    MERCHANT_TERMS_VERSION,
    RIDER_PRIVACY_VERSION,
    RIDER_TERMS_VERSION,
    RIDE_PRIVACY_VERSION,
    RIDE_TERMS_VERSION,
    legal_versions_payload,
)
from legal.versioning import build_legal_gates
from legal.models import LegalComplianceLog
from legal.services import (
    apply_courier_e_sign,
    apply_driver_e_sign,
    apply_merchant_e_sign,
    customer_delivery_terms_current,
    customer_privacy_current,
    courier_has_complete_signature,
    courier_requires_resign,
    driver_has_complete_signature,
    get_client_ip,
    log_compliance_event,
    merchant_has_complete_signature,
    serialize_courier_signature,
    serialize_driver_signature,
    serialize_merchant_signature,
    serialize_ride_legal,
    serialize_rider_legal,
)
from merchants.models import Merchant
from security.services.audit_service import log_from_request
from operations.admin_module_permissions import require_admin_module
from taxi.media_security import protected_media_url


@require_safe
@ensure_csrf_cookie
def account_deletion_page(request):
    """Public account-deletion page. No login required to view or request.

    ``require_safe`` accepts HEAD as well as GET so link checkers and the Play
    Console crawl see 200 instead of 405. ``ensure_csrf_cookie`` makes sure the
    page always issues a CSRF cookie, which the form reuses for the POST to
    ``/legal/account-deletion/request/`` (a logged-in browser session would
    otherwise be rejected by DRF's session CSRF check).
    """
    return render(request, "legal/delete_account.html")


DELETION_APP_CHOICES = {"rider", "driver", "courier"}


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def legal_versions(request):
    return Response(
        {
            **legal_versions_payload(),
            "courier_terms_version": COURIER_TERMS_VERSION,
            "merchant_terms_version": MERCHANT_TERMS_VERSION,
            "customer_delivery_terms_version": CUSTOMER_DELIVERY_TERMS_VERSION,
            "customer_privacy_version": CUSTOMER_PRIVACY_VERSION,
            "ride_terms_version": RIDE_TERMS_VERSION,
            "ride_privacy_version": RIDE_PRIVACY_VERSION,
            "rider_terms_version": RIDER_TERMS_VERSION,
            "rider_privacy_version": RIDER_PRIVACY_VERSION,
            "driver_agreement_version": DRIVER_AGREEMENT_VERSION,
            "courier_declaration": COURIER_LEGAL_DECLARATION,
            "merchant_declaration": MERCHANT_LEGAL_DECLARATION,
            "driver_declaration": DRIVER_LEGAL_DECLARATION,
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def legal_status(request):
    user = request.user
    profile = getattr(user, "driver_profile", None)
    merchant = getattr(user, "merchant_profile", None)
    gates = build_legal_gates(user, profile, merchant)

    ride_legal = {**serialize_ride_legal(user), **gates["ride"]}
    customer_delivery = {
        "terms_accepted": bool(user.delivery_terms_accepted),
        "terms_accepted_at": (
            user.delivery_terms_accepted_at.isoformat()
            if user.delivery_terms_accepted_at
            else None
        ),
        "terms_version": user.delivery_terms_version or "",
        "privacy_accepted": bool(user.privacy_policy_accepted),
        "privacy_accepted_at": (
            user.privacy_policy_accepted_at.isoformat()
            if user.privacy_policy_accepted_at
            else None
        ),
        "privacy_version": user.privacy_policy_version or "",
        "current_terms_version": CUSTOMER_DELIVERY_TERMS_VERSION,
        "current_privacy_version": CUSTOMER_PRIVACY_VERSION,
        "compliance_current": customer_delivery_terms_current(user)
        and customer_privacy_current(user),
        **gates["customer_delivery"],
    }

    return Response(
        {
            "versions": gates["versions"],
            "legal_version": gates["legal_version"],
            "ride_privacy_version": gates["ride_privacy_version"],
            "courier": {**serialize_courier_signature(profile, request), **gates["courier"]},
            "merchant": {**serialize_merchant_signature(merchant, request), **gates["merchant"]},
            "driver": {**serialize_driver_signature(profile, request), **gates["driver"]},
            "ride": ride_legal,
            "rider": ride_legal,
            "customer_delivery": customer_delivery,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def courier_e_sign(request):
    if getattr(request.user, "user_type", "") != "driver":
        return Response(
            {"detail": "Only courier accounts can sign the courier agreement."},
            status=status.HTTP_403_FORBIDDEN,
        )

    profile = ensure_driver_profile_for_courier(request.user)
    signature_file = request.FILES.get("signature_image")
    try:
        apply_courier_e_sign(profile, request=request, data=request.data, signature_file=signature_file)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    log_from_request(
        request,
        action="admin_action",
        entity_type="courier",
        entity_id=profile.id,
        summary=f"Courier e-signature recorded for {request.user.email}",
        details={"terms_version": profile.terms_version},
    )
    return Response(serialize_courier_signature(profile, request))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def merchant_e_sign(request):
    merchant = getattr(request.user, "merchant_profile", None)
    if not merchant:
        return Response(
            {"detail": "Merchant profile not found."},
            status=status.HTTP_404_NOT_FOUND,
        )

    signature_file = request.FILES.get("signature_image")
    try:
        apply_merchant_e_sign(merchant, request=request, data=request.data, signature_file=signature_file)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    log_from_request(
        request,
        action="admin_action",
        entity_type="merchant",
        entity_id=merchant.id,
        summary=f"Merchant e-signature recorded for {merchant.business_name}",
        details={"terms_version": merchant.terms_version},
    )
    return Response(serialize_merchant_signature(merchant, request))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def driver_e_sign(request):
    """Electronic signature for Yala Taxi Driver Agreement."""
    from taxi.drivers.views import get_or_create_driver_profile

    profile = get_or_create_driver_profile(request.user)
    signature_file = request.FILES.get("signature_image")
    try:
        apply_driver_e_sign(profile, request=request, data=request.data, signature_file=signature_file)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    log_from_request(
        request,
        action="admin_action",
        entity_type="driver",
        entity_id=profile.id,
        summary=f"Driver e-signature recorded for {request.user.email}",
        details={"terms_version": profile.driver_terms_version},
    )
    return Response(serialize_driver_signature(profile, request))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def accept_customer_legal(request):
    """Checkbox acceptance for delivery customers (terms + privacy)."""
    terms = str(request.data.get("terms_accepted", "")).lower() in {"1", "true", "yes", "on"}
    privacy = str(request.data.get("privacy_accepted", "")).lower() in {"1", "true", "yes", "on"}
    if not terms or not privacy:
        return Response(
            {"detail": "You must accept both Terms & Conditions and Privacy Policy."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user = request.user
    now = timezone.now()
    user.delivery_terms_accepted = True
    user.delivery_terms_accepted_at = user.delivery_terms_accepted_at or now
    user.delivery_terms_version = CUSTOMER_DELIVERY_TERMS_VERSION
    user.privacy_policy_accepted = True
    user.privacy_policy_accepted_at = user.privacy_policy_accepted_at or now
    user.privacy_policy_version = CUSTOMER_PRIVACY_VERSION
    user.save(
        update_fields=[
            "delivery_terms_accepted",
            "delivery_terms_accepted_at",
            "delivery_terms_version",
            "privacy_policy_accepted",
            "privacy_policy_accepted_at",
            "privacy_policy_version",
        ]
    )

    log_compliance_event(
        user=user,
        agreement_type="customer_delivery",
        action="checkbox_accept",
        terms_version=CUSTOMER_DELIVERY_TERMS_VERSION,
        ip_address=get_client_ip(request),
        device_info=(request.data.get("device_info") or "")[:500],
        app_version=(request.data.get("app_version") or "")[:40],
        metadata={"privacy_version": CUSTOMER_PRIVACY_VERSION},
    )

    return Response(
        {
            "delivery_terms_accepted": True,
            "delivery_terms_version": user.delivery_terms_version,
            "privacy_policy_accepted": True,
            "privacy_policy_version": user.privacy_policy_version,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def accept_rider_legal(request):
    """Checkbox acceptance for Yala Ride taxi bookings (terms + privacy)."""
    terms = str(
        request.data.get(
            "ride_terms_accepted",
            request.data.get("rider_terms_accepted", request.data.get("terms_accepted", "")),
        )
    ).lower() in {"1", "true", "yes", "on"}
    privacy = str(request.data.get("privacy_accepted", request.data.get("privacy_policy_accepted", ""))).lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    if not terms or not privacy:
        return Response(
            {"detail": "You must accept the Yala Ride Terms & Conditions and Privacy Policy."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user = request.user
    now = timezone.now()
    was_resign = bool(
        user.ride_terms_accepted
        and user.ride_terms_version
        and user.ride_terms_version != RIDE_TERMS_VERSION
    )
    user.ride_terms_accepted = True
    user.ride_terms_accepted_at = now
    user.ride_terms_version = RIDE_TERMS_VERSION
    user.privacy_policy_accepted = True
    user.privacy_policy_accepted_at = now
    user.privacy_policy_version = RIDE_PRIVACY_VERSION
    user.save(
        update_fields=[
            "ride_terms_accepted",
            "ride_terms_accepted_at",
            "ride_terms_version",
            "privacy_policy_accepted",
            "privacy_policy_accepted_at",
            "privacy_policy_version",
        ]
    )

    log_compliance_event(
        user=user,
        agreement_type="ride",
        action="resign" if was_resign else "checkbox_accept",
        terms_version=RIDE_TERMS_VERSION,
        ip_address=get_client_ip(request),
        device_info=(request.data.get("device_info") or "")[:500],
        app_version=(request.data.get("app_version") or "")[:40],
        metadata={"privacy_version": RIDE_PRIVACY_VERSION},
    )

    return Response(serialize_ride_legal(user, include_audit=True))


accept_ride_legal = accept_rider_legal


@api_view(["GET"])
@permission_classes([require_admin_module("security", "compliance")])
def admin_compliance_logs(request):
    agreement_type = request.query_params.get("type", "").strip()
    logs = LegalComplianceLog.objects.select_related("user").order_by("-created_at")[:200]
    if agreement_type:
        logs = logs.filter(agreement_type=agreement_type)

    return Response(
        {
            "results": [
                {
                    "id": log.id,
                    "user_id": log.user_id,
                    "user_email": log.user.email,
                    "agreement_type": log.agreement_type,
                    "action": log.action,
                    "terms_version": log.terms_version,
                    "signed_full_name": log.signed_full_name,
                    "signature_image_url": (
                        protected_media_url(request, log.signature_image)
                        if log.signature_image
                        else ""
                    ),
                    "ip_address": log.ip_address or "",
                    "device_info": log.device_info,
                    "app_version": log.app_version,
                    "created_at": log.created_at.isoformat(),
                }
                for log in logs
            ]
        }
    )


@api_view(["GET"])
@permission_classes([require_admin_module("security", "compliance")])
def admin_signed_agreements(request):
    """Legal center summary for admin review."""
    from deliveries.models import DriverDeliverySettings
    from django.contrib.auth import get_user_model

    from taxi.drivers.models import DriverProfile

    User = get_user_model()
    courier_ids = DriverDeliverySettings.objects.values_list("driver_id", flat=True)
    couriers = DriverProfile.objects.filter(user_id__in=courier_ids).select_related("user")[:100]
    drivers = (
        DriverProfile.objects.filter(driver_terms_accepted=True)
        .select_related("user")
        .order_by("-driver_terms_accepted_at")[:100]
    )
    merchants = Merchant.objects.select_related("owner")[:100]
    riders = User.objects.filter(ride_terms_accepted=True).order_by("-ride_terms_accepted_at")[:100]

    return Response(
        {
            "versions": legal_versions_payload(),
            "riders": [
                {
                    **serialize_ride_legal(user, include_audit=True),
                    "user_id": user.id,
                    "email": user.email,
                    "name": user.get_full_name(),
                }
                for user in riders
            ],
            "drivers": [
                {
                    "driver_id": profile.id,
                    "email": profile.user.email,
                    "name": profile.user.get_full_name(),
                    **serialize_driver_signature(profile, request),
                }
                for profile in drivers
                if driver_has_complete_signature(profile) or profile.driver_terms_accepted
            ],
            "couriers": [
                {
                    "driver_id": profile.id,
                    "email": profile.user.email,
                    "name": profile.user.get_full_name(),
                    **serialize_courier_signature(profile, request),
                }
                for profile in couriers
                if courier_has_complete_signature(profile) or profile.terms_accepted
            ],
            "merchants": [
                {
                    "merchant_id": merchant.id,
                    "business_name": merchant.business_name,
                    "email": merchant.owner.email,
                    **serialize_merchant_signature(merchant, request),
                }
                for merchant in merchants
                if merchant_has_complete_signature(merchant) or merchant.terms_accepted
            ],
        }
    )
import hashlib
import secrets
from datetime import timedelta


def generate_verification_code():
    """Generate a 6-digit verification code."""
    return str(secrets.randbelow(1000000)).zfill(6)


def hash_verification_code(code):
    """Hash the verification code for secure storage."""
    return hashlib.sha256(code.encode()).hexdigest()


@api_view(["POST"])
@permission_classes([AllowAny])
def account_deletion_request(request):
    """
    Public endpoint for requesting account deletion.
    
    Users provide email or phone number to start the deletion process.
    Verification code is sent to the provided contact information.
    
    Returns:
    - HTTP 200 with message if request created successfully
    - HTTP 400 if validation fails
    """
    email = request.data.get("email", "").strip().lower()
    phone_number = request.data.get("phone_number", "").strip()
    app = str(request.data.get("app", "")).strip().lower()
    if app not in DELETION_APP_CHOICES:
        app = ""

    # At least one contact method required
    if not email and not phone_number:
        return Response(
            {"detail": "Email or phone number is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    from django.contrib.auth import get_user_model
    User = get_user_model()

    # Find user by email or phone — never reveal whether the account exists.
    user = None
    try:
        if email:
            user = User.objects.get(email__iexact=email)
        else:
            user = User.objects.get(phone_number__iexact=phone_number)
    except User.DoesNotExist:
        user = None

    # Create or update the deletion request (first match wins — the pair is
    # not unique, so get_or_create could raise MultipleObjectsReturned).
    deletion_request = AccountDeletionRequest.objects.filter(
        email=email or "", phone_number=phone_number or ""
    ).first()
    if deletion_request is None:
        deletion_request = AccountDeletionRequest(
            email=email or "",
            phone_number=phone_number or "",
            user=user,
        )

    # Update fields
    if user is not None:
        deletion_request.user = user
    deletion_request.email = email if email else deletion_request.email
    deletion_request.phone_number = phone_number if phone_number else deletion_request.phone_number
    if app:
        deletion_request.user_type = app
    deletion_request.ip_address = request.META.get("REMOTE_ADDR")
    deletion_request.device_info = request.META.get("HTTP_USER_AGENT", "")[:500]
    deletion_request.save()
    
    # Generate and send verification code
    code = generate_verification_code()
    code_hash = hash_verification_code(code)
    expiry = timezone.now() + timedelta(minutes=10)
    
    deletion_request.verification_code = code_hash
    deletion_request.verification_code_sent_at = timezone.now()
    deletion_request.verification_code_expiry = expiry
    deletion_request.verification_attempts = 0
    deletion_request.save()
    
    # Deliver the verification code. Email uses the platform's configured
    # backend; delivery failures are logged for audit but must not leak.
    if email:
        try:
            from django.core.mail import send_mail

            send_mail(
                subject="YALA account deletion verification code",
                message=(
                    f"Your YALA account deletion verification code is: {code}\n\n"
                    "This code expires in 10 minutes. If you did not request "
                    "account deletion, you can ignore this message."
                ),
                from_email=None,
                recipient_list=[email],
                fail_silently=False,
            )
        except Exception as exc:  # noqa: BLE001 - audit, never leak to client
            try:
                log_from_request(
                    request,
                    action="account_deletion_email_failed",
                    entity_type="account_deletion_request",
                    entity_id=deletion_request.id,
                    summary="Verification email delivery failed",
                    details={"error": str(exc)[:300]},
                )
            except Exception:
                pass
    
    return Response(
        {
            "detail": "Verification code sent. Please check your email or phone.",
            "request_id": deletion_request.id,
            "email_provided": bool(email),
            "phone_provided": bool(phone_number),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def account_deletion_verify(request):
    """
    Verify account deletion request with verification code.
    
    Users provide request_id and verification code to verify ownership.
    
    Returns:
    - HTTP 200 with success message if verified
    - HTTP 400 if validation fails or code expired/invalid
    """
    request_id = request.data.get("request_id")
    code = request.data.get("code", "").strip()
    
    if not request_id or not code:
        return Response(
            {"detail": "Request ID and verification code are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    try:
        deletion_request = AccountDeletionRequest.objects.get(id=request_id)
    except AccountDeletionRequest.DoesNotExist:
        return Response(
            {"detail": "Invalid request ID."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    # Check if verification is still active
    if not deletion_request.is_verification_active:
        return Response(
            {"detail": "Verification code expired or maximum attempts reached. Please request a new code."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    # Verify code
    code_hash = hash_verification_code(code)
    if code_hash != deletion_request.verification_code:
        deletion_request.verification_attempts += 1
        deletion_request.save()
        return Response(
            {"detail": "Invalid verification code."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    # Mark as verified
    deletion_request.status = "verified"
    deletion_request.verified_at = timezone.now()
    deletion_request.verification_code = ""  # Clear the hash
    deletion_request.save()
    
    return Response(
        {
            "detail": "Account deletion verified successfully.",
            "request_id": deletion_request.id,
            "status": deletion_request.status,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def account_deletion_confirm(request):
    """
    Confirm account deletion for authenticated users.
    
    Users must be logged in and verify their password before deletion.
    
    Returns:
    - HTTP 200 if deletion confirmed
    - HTTP 400 if validation fails
    """
    password = request.data.get("password")
    
    if not password:
        return Response(
            {"detail": "Password is required for confirmation."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    # Verify password
    if not request.user.check_password(password):
        return Response(
            {"detail": "Incorrect password."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    # Get or create deletion request for this user
    deletion_request, created = AccountDeletionRequest.objects.get_or_create(
        user=request.user,
        defaults={
            "email": request.user.email,
            "phone_number": request.user.phone_number,
            "user_type": request.user.user_type,
            "status": "verified",
        }
    )
    
    if deletion_request.status not in ("pending", "verified"):
        return Response(
            {"detail": f"Account deletion is already {deletion_request.status}."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    deletion_request.status = "processing"
    deletion_request.processing_started_at = timezone.now()
    deletion_request.save()

    # Perform account deletion through the shared lifecycle safeguards
    try:
        perform_account_deletion(deletion_request, request)
    except LifecycleError as exc:
        deletion_request.status = "verified"
        deletion_request.save(update_fields=["status", "updated_at"])
        return Response(
            {"detail": exc.message, **exc.extra},
            status=exc.status,
        )

    return Response(
        {
            "detail": "Account deletion completed successfully.",
            "request_id": deletion_request.id,
            "status": deletion_request.status,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_process_deletion_request(request, request_id):
    """
    Admin endpoint to process a pending deletion request.
    
    Allows admin to verify and process deletion requests manually.
    """
    try:
        deletion_request = AccountDeletionRequest.objects.get(id=request_id)
    except AccountDeletionRequest.DoesNotExist:
        return Response(
            {"detail": "Deletion request not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    
    action = request.data.get("action")
    admin_notes = request.data.get("notes", "")
    
    if action == "verify":
        if deletion_request.status != "pending":
            return Response(
                {"detail": f"Request is already {deletion_request.status}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        deletion_request.status = "verified"
        deletion_request.verified_at = timezone.now()
        deletion_request.admin_notes = admin_notes
        deletion_request.save()
        return Response(
            {"detail": "Deletion request verified.", "status": deletion_request.status},
            status=status.HTTP_200_OK,
        )
    
    elif action == "process":
        if deletion_request.status not in ("pending", "verified"):
            return Response(
                {"detail": f"Request is {deletion_request.status} and cannot be processed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        deletion_request.status = "processing"
        deletion_request.processing_started_at = timezone.now()
        deletion_request.admin_notes = admin_notes
        deletion_request.save()

        # Perform account deletion through the shared lifecycle safeguards
        try:
            perform_account_deletion(deletion_request, request)
        except LifecycleError as exc:
            deletion_request.status = "verified"
            deletion_request.save(update_fields=["status", "updated_at"])
            return Response(
                {"detail": exc.message, **exc.extra},
                status=exc.status,
            )

        return Response(
            {"detail": "Deletion request processed.", "status": deletion_request.status},
            status=status.HTTP_200_OK,
        )
    
    elif action == "reject":
        if deletion_request.status == "completed":
            return Response(
                {"detail": "Request is already completed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        deletion_request.status = "rejected"
        deletion_request.admin_notes = admin_notes
        deletion_request.save()
        return Response(
            {"detail": "Deletion request rejected.", "status": deletion_request.status},
            status=status.HTTP_200_OK,
        )
    
    else:
        return Response(
            {"detail": "Invalid action. Use 'verify', 'process', or 'reject'."},
            status=status.HTTP_400_BAD_REQUEST,
        )


def perform_account_deletion(deletion_request, request=None):
    """
    Perform the actual account deletion via the shared account lifecycle
    safeguards.

    Applies the same anonymization, archive snapshot, session revocation,
    work stoppage, dependency gate and audit trail used by the centralized
    account lifecycle system. Financial records, historical rides,
    deliveries and audit history are retained.

    Raises account_lifecycle.services.LifecycleError when deletion is
    blocked (staff account or unresolved operational/financial
    dependencies); callers must translate it into an HTTP response.
    """
    user = deletion_request.user

    if user:
        self_service_anonymize(
            request,
            user,
            reason="User-initiated account deletion request",
        )

        # Mark deletion as complete
        deletion_request.status = "completed"
        deletion_request.completed_at = timezone.now()
        deletion_request.save()


@api_view(["GET"])
@permission_classes([IsAdminUser])
def admin_deletion_requests(request):
    """Admin endpoint to view all deletion requests."""
    status_filter = request.query_params.get("status", "").strip()
    
    requests = AccountDeletionRequest.objects.all().order_by("-created_at")
    
    if status_filter:
        requests = requests.filter(status=status_filter)
    
    return Response(
        {
            "results": [
                {
                    "id": req.id,
                    "user_id": req.user_id,
                    "email": req.email,
                    "phone_number": req.phone_number,
                    "user_type": req.user_type,
                    "status": req.status,
                    "verification_code_sent_at": (
                        req.verification_code_sent_at.isoformat()
                        if req.verification_code_sent_at
                        else None
                    ),
                    "verified_at": (
                        req.verified_at.isoformat()
                        if req.verified_at
                        else None
                    ),
                    "processing_started_at": (
                        req.processing_started_at.isoformat()
                        if req.processing_started_at
                        else None
                    ),
                    "completed_at": (
                        req.completed_at.isoformat()
                        if req.completed_at
                        else None
                    ),
                    "ip_address": req.ip_address,
                    "created_at": req.created_at.isoformat(),
                }
                for req in requests[:100]
            ]
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsAdminUser])
def admin_deletion_request_detail(request, request_id):
    """Admin endpoint to view a specific deletion request."""
    try:
        deletion_request = AccountDeletionRequest.objects.get(id=request_id)
    except AccountDeletionRequest.DoesNotExist:
        return Response(
            {"detail": "Deletion request not found."},
            status=status.HTTP_404_NOT_FOUND,
        )
    
    return Response(
        {
            "id": deletion_request.id,
            "user_id": deletion_request.user_id,
            "email": deletion_request.email,
            "phone_number": deletion_request.phone_number,
            "user_type": deletion_request.user_type,
            "status": deletion_request.status,
            "verification_code_sent_at": (
                deletion_request.verification_code_sent_at.isoformat()
                if deletion_request.verification_code_sent_at
                else None
            ),
            "verification_code_expiry": (
                deletion_request.verification_code_expiry.isoformat()
                if deletion_request.verification_code_expiry
                else None
            ),
            "verified_at": (
                deletion_request.verified_at.isoformat()
                if deletion_request.verified_at
                else None
            ),
            "processing_started_at": (
                deletion_request.processing_started_at.isoformat()
                if deletion_request.processing_started_at
                else None
            ),
            "completed_at": (
                deletion_request.completed_at.isoformat()
                if deletion_request.completed_at
                else None
            ),
            "verification_attempts": deletion_request.verification_attempts,
            "ip_address": deletion_request.ip_address,
            "device_info": deletion_request.device_info,
            "admin_notes": deletion_request.admin_notes,
            "created_at": deletion_request.created_at.isoformat(),
            "updated_at": deletion_request.updated_at.isoformat(),
        },
        status=status.HTTP_200_OK,
    )
