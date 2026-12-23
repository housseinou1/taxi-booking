"""Broadcast & Notifications Center tests.

Covers the CEO mandate's verification list: authorization, deduplication,
scheduling, SMS gating, opt-outs, honest delivery statistics and the test
notification path — all without sending real broadcasts.
"""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from broadcasts.audience import resolve_recipient_ids
from broadcasts.dispatch import dispatch_to_recipient
from broadcasts.models import (
    Broadcast,
    BroadcastCategory,
    BroadcastRecipient,
    BroadcastStatus,
    RecipientStatus,
)
from broadcasts.tasks import dispatch_broadcast_task, process_scheduled_broadcasts_task

User = get_user_model()


def _user(email, group=None, **fields):
    user = User.objects.create_user(email, password="x", is_staff=True, **fields)
    if group:
        grp, _ = Group.objects.get_or_create(name=group)
        user.groups.add(grp)
    return user


def _broadcast(**kwargs):
    defaults = {
        "reference": "BC-TEST-0001",
        "title_en": "Maintenance tonight",
        "title_fr": "Maintenance ce soir",
        "title_ar": "صيانة الليلة",
        "body_en": "The app will pause at 02:00.",
        "body_fr": "L'application sera en pause à 02:00.",
        "body_ar": "سيتوقف التطبيق الساعة 02:00.",
        "recipient_groups": ["riders"],
        "channels": ["in_app"],
    }
    defaults.update(kwargs)
    return Broadcast.objects.create(**defaults)


class AudienceResolutionTests(TestCase):
    def setUp(self):
        self.rider = _user("rider-b@test.local", user_type="rider")
        self.rider_driver = _user("both-b@test.local", user_type="rider")
        self.driver = _user("driver-b@test.local", user_type="driver")

    def test_deduplication_across_groups(self):
        """A user matching several groups yields exactly one recipient row."""
        broadcast = _broadcast(recipient_groups=["all_users", "riders"])
        resolved = resolve_recipient_ids(broadcast)
        self.assertIn(self.rider.pk, resolved["user_ids"])
        # all_users + riders overlaps — dedup must hold.
        self.assertEqual(len(resolved["user_ids"]), len(set(resolved["user_ids"])))

        dispatch_broadcast_task(broadcast.pk)
        rows = BroadcastRecipient.objects.filter(broadcast=broadcast, user=self.rider)
        self.assertEqual(rows.count(), 1)

    def test_platform_group_targets_token_holders_only(self):
        from notifications.models import FCMToken

        FCMToken.objects.create(user=self.rider, token="tok-android", device_type="android", app_type="rider")
        broadcast = _broadcast(recipient_groups=["android"])
        resolved = resolve_recipient_ids(broadcast)
        self.assertEqual(resolved["user_ids"], {self.rider.pk})

    def test_promotion_opt_out_skipped_but_emergency_reaches(self):
        from taxi.drivers.models import DriverProfile, DriverSettings

        profile = DriverProfile.objects.create(user=self.driver, status="approved")
        DriverSettings.objects.create(driver=profile, notifications_promotions=False, notifications_system=False)

        promo = _broadcast(category=BroadcastCategory.PROMOTION, recipient_groups=["drivers"])
        resolved = resolve_recipient_ids(promo)
        self.assertNotIn(self.driver.pk, resolved["user_ids"])
        self.assertIn(self.driver.pk, resolved["skipped_opt_out"])

        emergency = _broadcast(
            reference="BC-TEST-0002",
            category=BroadcastCategory.EMERGENCY,
            recipient_groups=["drivers"],
        )
        resolved = resolve_recipient_ids(emergency)
        self.assertIn(self.driver.pk, resolved["user_ids"])

    def test_ineligible_accounts_excluded(self):
        """Removed/suspended/deactivated/rejected accounts never resolve."""
        from account_lifecycle.models import AccountRecord
        from taxi.drivers.models import DriverProfile

        removed = _user("removed-b@test.local", user_type="rider")
        AccountRecord.objects.create(user=removed, stored_status="removed")
        suspended = _user("susp-b@test.local", user_type="rider")
        AccountRecord.objects.create(user=suspended, stored_status="suspended")
        deactivated = _user("deac-b@test.local", user_type="rider")
        deactivated.is_active = False
        deactivated.save(update_fields=["is_active"])
        rejected_driver = _user("rej-b@test.local", user_type="driver")
        DriverProfile.objects.create(user=rejected_driver, status="rejected")
        suspended_driver = _user("sdrv-b@test.local", user_type="driver")
        DriverProfile.objects.create(user=suspended_driver, status="approved", suspension_active=True)

        resolved = resolve_recipient_ids(_broadcast(recipient_groups=["all_users"]))
        for bad in (removed, suspended, deactivated, rejected_driver, suspended_driver):
            self.assertNotIn(bad.pk, resolved["user_ids"])
        self.assertIn(self.rider.pk, resolved["user_ids"])

    def test_future_suspension_window_does_not_block(self):
        from account_lifecycle.models import AccountRecord

        future = _user("future-b@test.local", user_type="rider")
        AccountRecord.objects.create(
            user=future,
            stored_status="suspended",
            suspension_starts_at=timezone.now() + timezone.timedelta(days=3),
        )
        resolved = resolve_recipient_ids(_broadcast(recipient_groups=["riders"]))
        self.assertIn(future.pk, resolved["user_ids"])

    def test_localized_prefers_recipient_language(self):
        broadcast = _broadcast(body_fr="", title_ar="")
        self.assertEqual(broadcast.localized("ar")["title"], "Maintenance tonight")
        self.assertEqual(broadcast.localized("fr")["body"], "The app will pause at 02:00.")
        self.assertEqual(broadcast.localized("fr")["title"], "Maintenance ce soir")


class DispatchTests(TestCase):
    def setUp(self):
        self.user = _user("target@test.local", user_type="rider")
        self.broadcast = _broadcast()
        self.recipient = BroadcastRecipient.objects.create(broadcast=self.broadcast, user=self.user)

    def test_in_app_creates_notification_and_marks_submitted(self):
        dispatch_to_recipient(self.broadcast, self.recipient)
        self.recipient.refresh_from_db()
        self.assertEqual(self.recipient.status, RecipientStatus.SUBMITTED)
        self.assertIsNotNone(self.recipient.notification_id)
        self.assertEqual(self.recipient.notification.title, "Maintenance ce soir")  # fr preferred
        self.assertIn("in_app", self.recipient.channels_attempted)

    def test_dispatch_is_idempotent(self):
        dispatch_to_recipient(self.broadcast, self.recipient)
        dispatch_to_recipient(self.broadcast, self.recipient)  # second run is a no-op
        from notifications.models import NotificationHistory

        self.assertEqual(
            NotificationHistory.objects.filter(user=self.user, title__icontains="Maintenance").count(), 1
        )

    def test_push_prunes_invalid_tokens(self):
        from notifications.models import FCMToken

        token = FCMToken.objects.create(user=self.user, token="dead-token", device_type="android", app_type="rider")
        self.broadcast.channels = ["push"]
        self.broadcast.save(update_fields=["channels"])

        with patch("notifications.push.send_push_notification", return_value="invalid"):
            dispatch_to_recipient(self.broadcast, self.recipient)
        token.refresh_from_db()
        self.assertFalse(token.is_active)
        self.recipient.refresh_from_db()
        self.assertEqual(self.recipient.status, RecipientStatus.SKIPPED)

    def test_sms_channel_blocked_without_approval(self):
        self.user.phone_number = "+22200000000"
        self.user.save(update_fields=["phone_number"])
        self.broadcast.channels = ["sms"]
        self.broadcast.sms_approved = False
        self.broadcast.save(update_fields=["channels", "sms_approved"])

        dispatch_to_recipient(self.broadcast, self.recipient)
        self.recipient.refresh_from_db()
        self.assertEqual(self.recipient.status, RecipientStatus.FAILED)
        self.assertIn("not approved", self.recipient.provider_error)

    def test_read_state_sync_is_real(self):
        dispatch_to_recipient(self.broadcast, self.recipient)
        from broadcasts.dispatch import refresh_read_states

        self.assertEqual(refresh_read_states(self.broadcast), 0)  # not read yet — honest zero
        self.recipient.notification.is_read = True
        self.recipient.notification.save(update_fields=["is_read"])
        self.assertEqual(refresh_read_states(self.broadcast), 1)
        self.recipient.refresh_from_db()
        self.assertIsNotNone(self.recipient.read_at)


class ApiAuthorizationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.ceo = _user("ceo-bc@test.local", "CEO")
        self.admin = _user("admin-bc@test.local", "Administrator")
        self.viewer = _user("viewer-bc@test.local", "Support Agent")
        self.outsider = _user("out-bc@test.local")

    def test_view_requires_authorized_staff(self):
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get("/broadcasts/").status_code, 403)
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get("/broadcasts/").status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get("/broadcasts/").status_code, 200)

    def test_create_requires_manage_group(self):
        payload = {"title_en": "Hello", "recipient_groups": ["riders"], "channels": ["in_app"]}
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.post("/broadcasts/", payload, format="json").status_code, 403)
        self.client.force_authenticate(self.admin)
        response = self.client.post("/broadcasts/", payload, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data["reference"].startswith("BC-"))

    def test_send_requires_ceo_circle(self):
        broadcast = _broadcast()
        self.client.force_authenticate(self.admin)  # can manage, cannot send
        self.assertEqual(self.client.post(f"/broadcasts/{broadcast.pk}/send/").status_code, 403)
        self.client.force_authenticate(self.ceo)
        response = self.client.post(f"/broadcasts/{broadcast.pk}/send/")
        self.assertEqual(response.status_code, 200)
        broadcast.refresh_from_db()
        # Celery runs eagerly in tests — the send may already be complete.
        self.assertIn(broadcast.status, {BroadcastStatus.SENDING, BroadcastStatus.SENT})

    def test_sms_send_blocked_without_flag(self):
        broadcast = _broadcast(channels=["sms"], sms_approved=False)
        self.client.force_authenticate(self.ceo)
        response = self.client.post(f"/broadcasts/{broadcast.pk}/send/")
        self.assertEqual(response.status_code, 409)

    def test_test_send_targets_only_requester(self):
        broadcast = _broadcast(is_test=True, recipient_groups=["all_users"])
        _user("extra1@test.local")
        _user("extra2@test.local")
        self.client.force_authenticate(self.ceo)
        self.client.post(f"/broadcasts/{broadcast.pk}/send/")
        dispatch_broadcast_task(broadcast.pk)
        recipients = BroadcastRecipient.objects.filter(broadcast=broadcast)
        self.assertEqual(recipients.count(), 1)
        self.assertEqual(recipients.first().user, self.ceo)

    def test_lookups_offer_approved_operating_cities(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get("/broadcasts/lookups/")
        self.assertEqual(response.status_code, 200)
        cities = response.data["cities"]
        self.assertEqual(len(cities), 14)
        self.assertIn("Toulel", cities)
        self.assertIn("Nouakchott", cities)

    def test_legacy_broadcast_endpoint_is_retired(self):
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            "/operations/ceo-master/actions/broadcast/",
            {"title": "t", "message": "m"},
            format="json",
        )
        self.assertEqual(response.status_code, 410)

    def test_preview_returns_confirmation_payload(self):
        broadcast = _broadcast(recipient_groups=["riders", "drivers"])
        self.client.force_authenticate(self.ceo)
        response = self.client.post(f"/broadcasts/{broadcast.pk}/preview/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("total", response.data)
        self.assertIn("groups", response.data)
        self.assertEqual(response.data["title_en"], "Maintenance tonight")


class SchedulingTests(TestCase):
    def setUp(self):
        self.ceo = _user("ceo-sched@test.local", "CEO")
        self.client = APIClient()
        self.client.force_authenticate(self.ceo)

    def test_schedule_then_beat_dispatches(self):
        broadcast = _broadcast()
        response = self.client.post(
            f"/broadcasts/{broadcast.pk}/schedule/",
            {"scheduled_at": (timezone.now() - timezone.timedelta(minutes=1)).isoformat()},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        broadcast.refresh_from_db()
        self.assertEqual(broadcast.status, BroadcastStatus.SCHEDULED)

        result = process_scheduled_broadcasts_task()
        self.assertIn(broadcast.reference, result["dispatched"])

    def test_future_schedule_waits(self):
        broadcast = _broadcast()
        self.client.post(
            f"/broadcasts/{broadcast.pk}/schedule/",
            {"scheduled_at": (timezone.now() + timezone.timedelta(hours=3)).isoformat()},
            format="json",
        )
        result = process_scheduled_broadcasts_task()
        self.assertEqual(result["dispatched"], [])

    def test_expired_scheduled_broadcast_is_marked_expired(self):
        broadcast = _broadcast(
            status=BroadcastStatus.SCHEDULED,
            scheduled_at=timezone.now() - timezone.timedelta(hours=5),
            expires_at=timezone.now() - timezone.timedelta(hours=1),
        )
        process_scheduled_broadcasts_task()
        broadcast.refresh_from_db()
        self.assertEqual(broadcast.status, BroadcastStatus.EXPIRED)

    def test_cancel_scheduled(self):
        broadcast = _broadcast(status=BroadcastStatus.SCHEDULED)
        response = self.client.post(f"/broadcasts/{broadcast.pk}/cancel/")
        self.assertEqual(response.status_code, 200)
        broadcast.refresh_from_db()
        self.assertEqual(broadcast.status, BroadcastStatus.CANCELLED)
        # A cancelled broadcast can never be dispatched.
        dispatch_broadcast_task(broadcast.pk)
        broadcast.refresh_from_db()
        self.assertEqual(broadcast.status, BroadcastStatus.CANCELLED)
