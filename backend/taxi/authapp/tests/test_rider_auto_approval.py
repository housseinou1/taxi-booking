"""Automatic YALA Rider approval. Drivers and couriers stay on manual review."""

import itertools
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from authapp.models import User
from authapp.rider_auto_approval import maybe_auto_approve_rider, rider_review_label
from deliveries.models import DriverDeliverySettings
from security.models import AuditLog, FraudFlag
from taxi.admin_approvals.models import ApprovalAction
from taxi.drivers.models import DriverDocument, DriverProfile
from taxi.drivers.services.document_image_quality import ImageQualityResult

_counter = itertools.count(1)
_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00"
    b"\x01\x01\x01\x00\x18\xdd\x8d\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _file(name):
    return SimpleUploadedFile(name, _PNG, content_type="image/png")


def _rider(**extra):
    n = next(_counter)
    extra.setdefault("first_name", "Amina")
    extra.setdefault("last_name", "Diallo")
    extra.setdefault("phone_number", f"+22245{n:06d}")
    extra.setdefault("national_id_number", f"55{n:08d}")
    extra.setdefault("user_type", "rider")
    extra.setdefault("rider_status", "pending")
    extra.setdefault("email_verified", True)
    extra.setdefault("profile_picture", _file(f"photo-{n}.png"))
    extra.setdefault("national_id_document", _file(f"id-{n}.png"))
    user = User.objects.create_user(
        email=f"rider-auto-{n}@example.com",
        password="x-Strong-Pass-1",
        **extra,
    )
    return user


class RiderAutoApprovalTests(TestCase):
    def test_email_verification_and_valid_documents_approve_the_rider(self):
        rider = _rider()
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=True),
        ), patch("authapp.rider_auto_approval._notify_rider") as notify, self.captureOnCommitCallbacks(
            execute=True
        ):
            approved = maybe_auto_approve_rider(rider)

        self.assertTrue(approved)
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "approved")
        self.assertEqual(rider.rider_approval_source, "automatic")
        self.assertTrue(rider.is_active)
        self.assertEqual(rider_review_label(rider), "Automatically approved")
        action = ApprovalAction.objects.get(target_user=rider, target_type="rider")
        self.assertEqual(action.action, "approve")
        self.assertIsNone(action.admin_id)
        self.assertTrue(
            AuditLog.objects.filter(entity_type="customer", entity_id=str(rider.pk), action="approve").exists()
        )
        notify.assert_called_once_with(rider.pk, "fr")

    def test_phone_verification_alone_is_enough(self):
        rider = _rider(email_verified=False, phone_verified_at=timezone.now())
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=True),
        ):
            self.assertTrue(maybe_auto_approve_rider(rider))
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "approved")

    def test_unverified_contact_stays_pending(self):
        rider = _rider(email_verified=False)
        self.assertFalse(maybe_auto_approve_rider(rider))
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "pending")
        self.assertEqual(rider_review_label(rider), "Pending")

    def test_invalid_document_stays_pending(self):
        rider = _rider()
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=False, messages=["Photo is unreadable."]),
        ):
            self.assertFalse(maybe_auto_approve_rider(rider))
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "pending")

    def test_missing_document_stays_pending(self):
        rider = _rider(national_id_document=None)
        self.assertFalse(maybe_auto_approve_rider(rider))
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "pending")

    def test_open_security_flag_stays_pending(self):
        rider = _rider()
        FraudFlag.objects.create(user=rider, reason="multi_account_device", status="open")
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=True),
        ):
            self.assertFalse(maybe_auto_approve_rider(rider))
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "pending")

    def test_duplicate_phone_stays_pending(self):
        rider = _rider()
        User.objects.create_user(
            email="other-rider@example.com",
            password="x-Strong-Pass-1",
            phone_number=rider.phone_number,
            first_name="Mamadou",
            last_name="Ba",
        )
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=True),
        ):
            self.assertFalse(maybe_auto_approve_rider(rider))
        rider.refresh_from_db()
        self.assertEqual(rider.rider_status, "pending")

    def test_rejected_or_held_accounts_are_not_reactivated(self):
        rejected = _rider(rider_status="rejected", rider_rejection_reason="Incomplete identity.")
        self.assertFalse(maybe_auto_approve_rider(rejected))
        held = _rider()
        ApprovalAction.objects.create(
            admin=None,
            admin_name="CEO",
            target_user=held,
            target_type="rider",
            action="request_info",
            reason="Please upload a clearer National ID.",
        )
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=True),
        ):
            self.assertFalse(maybe_auto_approve_rider(held))
        held.refresh_from_db()
        self.assertEqual(held.rider_status, "pending")

    def test_expired_driver_identity_record_is_classified_as_expired(self):
        rider = _rider()
        profile = DriverProfile.objects.create(user=rider, status="pending")
        DriverDocument.objects.create(
            driver=profile,
            document_type="national_id",
            file=_file("expired-id.png"),
            expires_at=timezone.localdate() - timedelta(days=1),
        )
        from authapp.rider_auto_approval import _identity_document_expired

        self.assertTrue(_identity_document_expired(rider))
        self.assertFalse(maybe_auto_approve_rider(rider))
        profile.refresh_from_db()
        self.assertEqual(profile.status, "pending")

    def test_driver_and_courier_approval_is_unchanged(self):
        driver = _rider(user_type="driver", rider_status="pending")
        profile = DriverProfile.objects.create(user=driver, status="pending")
        settings = DriverDeliverySettings.objects.create(driver=driver, courier_status="pending_review")
        self.assertFalse(maybe_auto_approve_rider(driver))
        profile.refresh_from_db()
        settings.refresh_from_db()
        driver.refresh_from_db()
        self.assertEqual(profile.status, "pending")
        self.assertEqual(settings.courier_status, "pending_review")
        self.assertEqual(driver.rider_status, "pending")


class RiderReviewLabelApiTests(APITestCase):
    def test_admin_list_labels_automatic_and_manual_review(self):
        n = next(_counter)
        admin = User.objects.create_user(
            email=f"ceo-rider-label-{n}@example.com",
            password="x-Strong-Pass-1",
            first_name="Yala",
            last_name="CEO",
            is_staff=True,
            is_superuser=True,
        )
        Group.objects.get_or_create(name="CEO")[0].user_set.add(admin)
        automatic = _rider(rider_status="approved", rider_approval_source="automatic")
        pending = _rider(rider_status="pending", email_verified=False)
        self.client.force_authenticate(admin)
        response = self.client.get("/auth/admin/riders/")
        self.assertEqual(response.status_code, 200)
        labels = {row["id"]: row["rider_status_label"] for row in response.data["results"]}
        self.assertEqual(labels[automatic.id], "Automatically approved")
        self.assertEqual(labels[pending.id], "Pending")


class RiderApprovalSmsTests(TestCase):
    def _approve(self, accept_language=""):
        rider = _rider()
        with patch(
            "authapp.rider_auto_approval.analyze_national_id_image",
            return_value=ImageQualityResult(passed=True),
        ):
            with self.captureOnCommitCallbacks(execute=True):
                self.assertTrue(maybe_auto_approve_rider(rider, accept_language))
        rider.refresh_from_db()
        return rider

    @patch("notifications.push.send_push_to_user")
    @patch("authapp.phone_views.send_sms")
    def test_french_sms_after_approval_and_not_sent_twice(self, send_sms, _push):
        rider = self._approve("fr-MR,fr;q=0.9")
        self.assertEqual(rider.rider_status, "approved")
        self.assertEqual(rider.rider_approval_source, "automatic")
        send_sms.assert_called_once()
        phone, message = send_sms.call_args.args
        self.assertEqual(phone, rider.phone_number)
        self.assertIn("Bonjour Amina,", message)
        self.assertIn("Votre inscription sur YALA Rider a été approuvée.", message)
        self.assertIn("www.yalataxi.live", message)
        self.assertNotIn(rider.national_id_number, message)
        self.assertNotIn(rider.phone_number, message)
        notice = rider.rider_approval_notice
        self.assertEqual(notice.status, "sent")
        self.assertEqual(notice.language, "fr")
        self.assertEqual(notice.attempts, 1)
        self.assertEqual(notice.phone_last4, rider.phone_number[-4:])
        history = rider.notification_history.get(notification_type="rider_approval_sms")
        self.assertEqual(history.data["delivery_status"], "sent")
        self.assertNotIn(rider.national_id_number, history.body)

        from authapp.rider_approval_sms import deliver_rider_approval_sms

        self.assertEqual(deliver_rider_approval_sms(rider.pk, "ar"), "skipped")
        send_sms.assert_called_once()

    @patch("notifications.push.send_push_to_user")
    @patch("authapp.phone_views.send_sms")
    def test_arabic_sms_follows_preferred_language(self, send_sms, _push):
        rider = self._approve("ar-MR,ar;q=0.9,fr;q=0.8")
        message = send_sms.call_args.args[1]
        self.assertIn("مرحباً Amina،", message)
        self.assertIn("تمت الموافقة على تسجيلك في تطبيق YALA Rider.", message)
        self.assertIn("www.yalataxi.live", message)
        self.assertEqual(rider.rider_approval_notice.language, "ar")

    @patch("notifications.push.send_push_to_user")
    @patch("authapp.phone_views.send_sms")
    def test_english_preference_uses_french_sms(self, send_sms, _push):
        self._approve("en-US,en;q=0.9")
        message = send_sms.call_args.args[1]
        self.assertIn("Bonjour Amina,", message)
        self.assertNotIn("مرحباً", message)

    @patch("authapp.tasks.send_rider_approval_sms_task.apply_async")
    @patch("notifications.push.send_push_to_user")
    @patch("authapp.phone_views.send_sms", side_effect=RuntimeError("provider down"))
    def test_sms_failure_keeps_the_account_approved(self, _send_sms, _push, retry):
        rider = self._approve()
        self.assertEqual(rider.rider_status, "approved")
        self.assertTrue(rider.is_active)
        notice = rider.rider_approval_notice
        self.assertEqual(notice.status, "failed")
        self.assertEqual(notice.provider_error, "delivery_failed")
        self.assertEqual(notice.attempts, 1)
        history = rider.notification_history.get(notification_type="rider_approval_sms")
        self.assertEqual(history.data["delivery_status"], "failed")
        retry.assert_called_once()

    @patch("authapp.phone_views.send_sms")
    def test_pending_rider_is_not_texted_until_approval(self, send_sms):
        from authapp.rider_approval_sms import deliver_rider_approval_sms, remember_rider_sms_language

        rider = _rider(rider_status="pending")
        remember_rider_sms_language(rider, "ar-MR")
        self.assertEqual(deliver_rider_approval_sms(rider.pk), "skipped")
        send_sms.assert_not_called()
        rider.rider_status = "approved"
        rider.rider_approval_source = "manual"
        rider.save(update_fields=["rider_status", "rider_approval_source"])
        self.assertEqual(deliver_rider_approval_sms(rider.pk), "sent")
        self.assertIn("مرحباً Amina،", send_sms.call_args.args[1])
        self.assertEqual(deliver_rider_approval_sms(rider.pk, "fr"), "skipped")
        send_sms.assert_called_once()

    @patch("authapp.phone_views.send_sms")
    def test_driver_is_not_sent_an_approval_sms(self, send_sms):
        driver = _rider(user_type="driver", rider_status="pending")
        from authapp.rider_approval_sms import deliver_rider_approval_sms

        self.assertEqual(deliver_rider_approval_sms(driver.pk), "skipped")
        send_sms.assert_not_called()
        self.assertFalse(hasattr(driver, "rider_approval_notice") and driver.rider_approval_notice)
