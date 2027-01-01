"""Universal multi-role account tests.

Verifies the CEO directive: one person / one account may hold Rider, Driver
and Courier roles simultaneously, each with an INDEPENDENT approval state:

  rider   -> User.rider_status
  driver  -> DriverProfile.status
  courier -> DriverDeliverySettings.courier_status  (new, migration 0022)

Activating or deciding one role must never grant, revoke, or deactivate
another role or the account itself.
"""

import datetime

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from taxi.drivers.models import DriverProfile
from .models import DriverDeliverySettings

User = get_user_model()

VEHICLE_SETUP_URL = "/deliveries/courier/vehicle-setup/"
SUBMIT_URL = "/deliveries/courier/profile-setup/submit/"
ONBOARDING_URL = "/deliveries/courier/onboarding/"
DRIVER_REGISTER_URL = "/drivers/register/"


def _make_user(email, user_type="rider", **kwargs):
    defaults = dict(
        password="StrongPass123",
        first_name="Test",
        last_name="User",
        phone_number="+22246000001",
        email_verified=True,
        phone_verified_at=timezone.now(),
    )
    defaults.update(kwargs)
    return User.objects.create_user(email=email, user_type=user_type, **defaults)


def _make_profile(user, status="pending"):
    return DriverProfile.objects.create(
        user=user,
        status=status,
        plate_number="RIM-1234",
        vehicle_plate="RIM-1234",
        vehicle_make="Toyota",
        vehicle_model="Corolla",
        vehicle_color="White",
    )


class RiderToDriverActivationTests(APITestCase):
    """Rider -> Driver: existing account activates the driver role."""

    def setUp(self):
        self.user = _make_user("rider-only@example.com", user_type="rider")
        self.client.force_authenticate(self.user)

    def test_rider_can_start_driver_application(self):
        self.assertFalse(DriverProfile.objects.filter(user=self.user).exists())
        response = self.client.post(
            DRIVER_REGISTER_URL, {"phone_number": "+22246000001"}, format="multipart"
        )
        # 400 expected (missing required documents) — but the DriverProfile is
        # created for the existing account instead of a duplicate signup.
        self.assertIn(response.status_code, (200, 201, 400))
        profile = DriverProfile.objects.get(user=self.user)
        self.assertEqual(profile.status, "pending")
        # Rider approval untouched.
        self.user.refresh_from_db()
        self.assertEqual(self.user.rider_status, "approved")

    def test_driver_activation_does_not_change_rider_status(self):
        self.user.rider_status = "pending"
        self.user.save(update_fields=["rider_status"])
        self.client.post(DRIVER_REGISTER_URL, {}, format="multipart")
        self.user.refresh_from_db()
        self.assertEqual(self.user.rider_status, "pending")


class RiderToCourierActivationTests(APITestCase):
    """Rider -> Courier: the courier onboarding is open to any account."""

    def setUp(self):
        self.user = _make_user("rider-for-courier@example.com", user_type="rider")
        self.client.force_authenticate(self.user)

    def test_vehicle_setup_accepts_rider_accounts(self):
        response = self.client.post(
            VEHICLE_SETUP_URL,
            {
                "delivery_vehicle_type": "bicycle",
                "phone_number": "+22246000001",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        settings = DriverDeliverySettings.objects.get(driver=self.user)
        self.assertEqual(settings.delivery_vehicle_type, "bicycle")
        self.assertEqual(settings.courier_status, "pending")

    def test_rider_courier_keeps_driver_approval_untouched(self):
        self.client.post(
            VEHICLE_SETUP_URL,
            {"delivery_vehicle_type": "bicycle", "phone_number": "+22246000001"},
            format="json",
        )
        profile = DriverProfile.objects.get(user=self.user)
        # A courier profile exists (needed for documents) but the DRIVER role
        # is not approved — it was never applied for.
        self.assertEqual(profile.status, "pending")


class DriverToCourierIndependenceTests(APITestCase):
    """Driver -> Courier: courier application must not clobber driver approval."""

    def setUp(self):
        self.user = _make_user("driver-multi@example.com", user_type="driver")
        self.profile = _make_profile(self.user, status="approved")
        self.client.force_authenticate(self.user)

    def test_approved_driver_keeps_status_after_courier_setup(self):
        response = self.client.post(
            VEHICLE_SETUP_URL,
            {
                "delivery_vehicle_type": "motorcycle",
                "phone_number": "+22246000001",
                "vehicle_make": "Toyota",
                "vehicle_model": "Corolla",
                "vehicle_color": "White",
                "plate_number": "RIM-1234",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.status, "approved")


class CourierToDriverIndependenceTests(APITestCase):
    """Courier -> Driver: driver application must not demote courier approval."""

    def setUp(self):
        self.user = _make_user("courier-multi@example.com", user_type="driver")
        self.profile = _make_profile(self.user, status="approved")
        # Seed the required documents + valid dates so register_driver reaches
        # the status update instead of early-exiting on missing documents.
        blob = ContentFile(b"\x89PNG\r\n\x1a\n" + b"0" * 64, name="doc.png")
        for field in (
            "driver_photo",
            "license_file",
            "vehicle_registration",
            "insurance_document",
            "vignette_document",
        ):
            getattr(self.profile, field).save(f"{field}.png", blob, save=False)
        future = timezone.localdate() + datetime.timedelta(days=365)
        self.profile.phone_number = "+22246000001"
        self.profile.license_issued_at = timezone.localdate() - datetime.timedelta(days=365)
        self.profile.license_expires_at = future
        self.profile.vehicle_registration_expires_at = future
        self.profile.insurance_expires_at = future
        self.profile.vignette_expires_at = future
        self.profile.save()
        self.settings = DriverDeliverySettings.objects.create(
            driver=self.user,
            delivery_vehicle_type="motorcycle",
            courier_status="approved",
        )
        self.client.force_authenticate(self.user)

    def test_driver_reapplication_keeps_courier_approved(self):
        resp = self.client.post(DRIVER_REGISTER_URL, {}, format="multipart")
        self.profile.refresh_from_db()
        self.settings.refresh_from_db()
        self.assertEqual(resp.status_code, 200, getattr(resp, "data", None))
        # Driver application went back to pending — courier standing intact.
        self.assertEqual(self.profile.status, "pending")
        self.assertEqual(self.settings.courier_status, "approved")

    def test_courier_onboarding_state_uses_independent_status(self):
        self.profile.status = "pending"
        self.profile.save(update_fields=["status"])
        response = self.client.get(ONBOARDING_URL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["courier_status"], "approved")
        self.assertEqual(response.data["driver_status"], "pending")


class AdminDecisionIndependenceTests(APITestCase):
    """Admin courier approve/reject must not touch driver approval or account."""

    def setUp(self):
        self.user = _make_user("courier-admin@example.com", user_type="driver")
        self.profile = _make_profile(self.user, status="approved")
        self.settings = DriverDeliverySettings.objects.create(
            driver=self.user,
            delivery_vehicle_type="bicycle",
            courier_status="pending_review",
        )

    def test_courier_reject_preserves_account_and_driver(self):
        from security.views import admin_courier_action
        from rest_framework.test import APIRequestFactory, force_authenticate

        admin = User.objects.create_superuser(email="boss@example.com", password="x")
        factory = APIRequestFactory()
        request = factory.post(
            f"/security/admin/couriers/{self.profile.id}/action/",
            {"action": "reject", "reason": "Documents incomplete"},
            format="json",
        )
        force_authenticate(request, user=admin)
        response = admin_courier_action(request, self.profile.id)
        self.assertEqual(response.status_code, 200, response.data)

        self.settings.refresh_from_db()
        self.profile.refresh_from_db()
        self.user.refresh_from_db()
        self.assertEqual(self.settings.courier_status, "rejected")
        # Independence: driver approval and account access untouched.
        self.assertEqual(self.profile.status, "approved")
        self.assertTrue(self.user.is_active)
        self.assertTrue(self.user.rider_status == "approved")


class RolesPayloadTests(APITestCase):
    """Login/user payloads expose every registered role + its status."""

    def test_roles_block_reflects_each_role(self):
        from authapp.views import _user_roles

        user = _make_user("triple@example.com", user_type="driver")
        profile = _make_profile(user, status="approved")
        DriverDeliverySettings.objects.create(
            driver=user, delivery_vehicle_type="bicycle", courier_status="pending_review"
        )
        roles = _user_roles(user, profile)
        self.assertEqual(roles["rider"]["status"], "approved")
        self.assertEqual(roles["driver"]["status"], "approved")
        self.assertEqual(roles["courier"]["status"], "pending_review")
        self.assertTrue(roles["courier"]["registered"])

    def test_roles_for_rider_only_user(self):
        from authapp.views import _user_roles

        user = _make_user("solo-rider@example.com", user_type="rider")
        roles = _user_roles(user)
        self.assertTrue(roles["rider"]["registered"])
        self.assertFalse(roles["driver"]["registered"])
        self.assertFalse(roles["courier"]["registered"])


class AccountSecurityTests(APITestCase):
    """Takeover prevention: activation always requires an authenticated session."""

    def test_courier_setup_requires_authentication(self):
        response = self.client.post(
            VEHICLE_SETUP_URL, {"delivery_vehicle_type": "bicycle"}, format="json"
        )
        self.assertIn(response.status_code, (401, 403))

    def test_courier_submit_requires_authentication(self):
        response = self.client.post(SUBMIT_URL, {}, format="json")
        self.assertIn(response.status_code, (401, 403))

    def test_driver_register_requires_authentication(self):
        response = self.client.post(DRIVER_REGISTER_URL, {}, format="multipart")
        self.assertIn(response.status_code, (401, 403))

    def test_duplicate_email_registration_rejected(self):
        _make_user("taken@example.com")
        response = self.client.post(
            "/auth/register/",
            {
                "email": "taken@example.com",
                "password": "OtherPass123",
                "first_name": "A",
                "last_name": "B",
                "user_type": "rider",
                "phone_number": "+22246999999",
                "national_id_number": "999990001",
            },
            format="multipart",
            HTTP_X_APP_TYPE="rider",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("already registered", str(response.data).lower())


class PhoneVerificationWaiverTests(APITestCase):
    """CEO-authorized temporary exception (reversible): while
    YALA_PHONE_VERIFICATION_REQUIRED is False, approved drivers and couriers
    activate and receive work without a verified phone. Unverified numbers
    stay unverified; documents, signature and admin approval still apply."""

    def setUp(self):
        from cities.models import City, Region
        from payments.models import DriverPayoutMethod
        from taxi.drivers.models import DriverDocument

        region, _ = Region.objects.get_or_create(name="Nouakchott")
        city, _ = City.objects.get_or_create(
            region=region,
            name="Nouakchott",
            defaults={"latitude": 18.0735, "longitude": -15.9582},
        )
        self.user = _make_user(
            "courier-noverify@example.com",
            user_type="driver",
            phone_verified_at=None,
            city=city,
        )
        self.user.profile_picture.save(
            "photo.jpg", ContentFile(b"\x89PNG\r\n\x1a\n" + b"0" * 64), save=False
        )
        self.user.save()
        self.profile = _make_profile(self.user, status="approved")
        self.profile.terms_accepted = True
        self.profile.signature_image = "legal/courier_signatures/test.png"
        self.profile.signed_full_name = "Test User"
        self.profile.legal_declaration_accepted = True
        self.profile.terms_version = "v1.0"
        self.profile.save()
        self.settings = DriverDeliverySettings.objects.create(
            driver=self.user,
            delivery_vehicle_type="bicycle",
            courier_status="approved",
        )
        blob = ContentFile(b"\x89PNG\r\n\x1a\n" + b"0" * 64, name="doc.png")
        for doc_type in ("national_id_front", "national_id_back"):
            DriverDocument.objects.create(
                driver=self.profile, document_type=doc_type, file=blob, status="approved"
            )
        DriverPayoutMethod.objects.create(driver=self.user)
        self.client.force_authenticate(self.user)

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=True)
    def test_phone_step_blocks_ready_when_required(self):
        from deliveries.courier_onboarding import build_courier_onboarding_state

        state = build_courier_onboarding_state(self.user)
        self.assertFalse(state["ready"])
        self.assertFalse(state["can_deliver"])
        self.assertTrue(state["phone_verification_required"])
        self.assertEqual(state["message"], "Verify your phone number to continue.")
        phone_step = next(s for s in state["steps"] if s["id"] == "phone")
        self.assertFalse(phone_step["complete"])
        self.assertTrue(phone_step["blocking"])

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_waiver_lets_approved_courier_go_online(self):
        from deliveries.courier_onboarding import (
            build_courier_onboarding_state,
            courier_delivery_blocked_message,
        )

        state = build_courier_onboarding_state(self.user)
        self.assertTrue(state["ready"])
        self.assertTrue(state["can_deliver"])
        self.assertFalse(state["phone_verification_required"])
        self.assertEqual(courier_delivery_blocked_message(self.user), "")
        # Still honestly unverified — the step stays pending and non-blocking.
        phone_step = next(s for s in state["steps"] if s["id"] == "phone")
        self.assertFalse(phone_step["complete"])
        self.assertFalse(phone_step["blocking"])
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_phone_verified)

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_waiver_unblocks_driver_ride_gate(self):
        from taxi.rides.views import approved_driver_error

        self.assertEqual(approved_driver_error(self.user), "")

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=True)
    def test_driver_ride_gate_still_enforced_when_required(self):
        from taxi.rides.views import approved_driver_error

        self.assertIn("Verify your phone number", approved_driver_error(self.user))

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_bootstrap_pending_profile_does_not_block_approved_courier(self):
        # Courier 38 case: profile left "pending" by courier bootstrap while
        # courier_status is approved — the courier approval governs delivery.
        from deliveries.courier_onboarding import courier_delivery_blocked_message

        self.profile.status = "pending"
        self.profile.save(update_fields=["status"])
        self.assertEqual(courier_delivery_blocked_message(self.user), "")

    def test_submitted_driver_application_still_blocks_courier(self):
        from deliveries.courier_onboarding import courier_delivery_blocked_message

        self.profile.status = "pending_review"
        self.profile.save(update_fields=["status"])
        self.assertEqual(
            courier_delivery_blocked_message(self.user),
            "This account is pending approval.",
        )


class CustomerBookingPhoneWaiverTests(APITestCase):
    """The same temporary waiver applies to customer bookings: while
    YALA_PHONE_VERIFICATION_REQUIRED is False, an approved rider with an
    unverified phone can request rides and deliveries. With it True the
    booking gates must reject. Unverified numbers stay unverified either way."""

    def setUp(self):
        self.user = _make_user(
            "booking-noverify@example.com",
            user_type="rider",
            phone_verified_at=None,
        )
        self.client.force_authenticate(self.user)

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_delivery_request_not_blocked_by_phone_when_waived(self):
        response = self.client.post("/deliveries/request/", {}, format="json")
        self.assertNotEqual(
            getattr(response, "data", {}).get("code"), "phone_verification_required"
        )
        self.assertNotIn("phone number", str(getattr(response, "data", "")).lower())

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=True)
    def test_delivery_request_blocked_by_phone_when_required(self):
        response = self.client.post("/deliveries/request/", {}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data.get("code"), "phone_verification_required")

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_schedule_ride_not_blocked_by_phone_when_waived(self):
        response = self.client.post("/rides/schedule/", {}, format="json")
        body = str(getattr(response, "data", ""))
        self.assertNotIn("Verify your phone number", body)

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=True)
    def test_schedule_ride_blocked_by_phone_when_required(self):
        response = self.client.post("/rides/schedule/", {}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("Verify your phone number", str(response.data))

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_waiver_does_not_mark_phone_verified(self):
        self.client.post("/deliveries/request/", {}, format="json")
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_phone_verified)

    @override_settings(YALA_PHONE_VERIFICATION_REQUIRED=False)
    def test_customer_verification_reports_waiver(self):
        response = self.client.get("/security/customer/verification/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["phone_verification_required"])
        self.assertFalse(response.data["phone_verified"])
        self.assertNotIn("phone", response.data["missing_steps"])
