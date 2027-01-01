from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.utils import timezone
from rest_framework.test import APITestCase

from taxi.drivers.models import DriverProfile
from taxi.rides.models import Ride

from .models import AccountAuditEvent, AccountRecord
from .services import identity_is_held, resolve_status

User = get_user_model()


class AccountLifecycleTests(APITestCase):
    def setUp(self):
        self.ceo = User.objects.create_user(
            email="ceo-lifecycle@test.local",
            password="CeoPass123!",
            is_staff=True,
            is_superuser=True,
        )
        self.ops = User.objects.create_user(
            email="ops-lifecycle@test.local",
            password="OpsPass123!",
            is_staff=True,
        )
        self.ops.groups.add(Group.objects.get_or_create(name="Operations Manager")[0])
        self.rider = User.objects.create_user(
            email="rider-lifecycle@test.local",
            password="RiderPass123!",
            user_type="rider",
            phone_number="+22220000001",
            rider_status="approved",
        )
        self.driver_user = User.objects.create_user(
            email="driver-lifecycle@test.local",
            password="DriverPass123!",
            user_type="driver",
            phone_number="+22220000002",
        )
        self.driver = DriverProfile.objects.create(
            user=self.driver_user,
            status="approved",
            plate_number="LC-100",
            vehicle_plate="LC-100",
            vehicle_make="Toyota",
            vehicle_model="Corolla",
            vehicle_color="White",
        )

    def test_suspend_requires_reason_and_blocks_operations(self):
        self.client.force_authenticate(self.ceo)
        denied = self.client.post(f"/admin/accounts/{self.rider.id}/suspend/", {"reason": "no"}, format="json")
        self.assertEqual(denied.status_code, 400)
        response = self.client.post(
            f"/admin/accounts/{self.rider.id}/suspend/",
            {
                "reason": "Repeated policy violations",
                "notes": "Internal review only",
                "starts_at": timezone.now().isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.rider.refresh_from_db()
        self.assertEqual(resolve_status(self.rider), "suspended")
        self.assertTrue(self.rider.is_active)
        history = AccountAuditEvent.objects.filter(user=self.rider, action="suspend").first()
        self.assertIsNotNone(history)
        self.assertEqual(history.notes, "Internal review only")
        from .services import restriction_message

        self.assertIn("suspended", restriction_message(self.rider, "ride_request").lower())
        self.client.force_authenticate(self.rider)
        blocked = self.client.post("/rides/request/", {"pickup": "A", "destination": "B"}, format="json")
        self.assertEqual(blocked.status_code, 403)
        if blocked.data.get("code") != "integrity_required":
            self.assertEqual(blocked.data.get("code"), "account_restricted")

    def test_city_or_unauthenticated_cannot_remove(self):
        anonymous = self.client.post(
            f"/admin/accounts/{self.rider.id}/remove/",
            {"reason": "Unauthorized removal attempt"},
            format="json",
        )
        self.assertIn(anonymous.status_code, {401, 403})
        self.client.force_authenticate(self.ops)
        response = self.client.post(
            f"/admin/accounts/{self.rider.id}/remove/",
            {"reason": "City manager cannot remove"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_remove_archives_and_blocks_duplicate_registration(self):
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/admin/accounts/{self.rider.id}/remove/",
            {"reason": "Authorized platform removal", "notes": "CEO archive"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.rider.refresh_from_db()
        self.assertFalse(self.rider.is_active)
        self.assertEqual(resolve_status(self.rider), "removed")
        record = AccountRecord.objects.get(user=self.rider)
        self.assertTrue(record.identity_hold)
        self.assertTrue(identity_is_held(email=record.hold_email, phone=record.hold_phone))
        archives = self.client.get("/admin/accounts/archives/rider/?status=removed")
        self.assertEqual(archives.status_code, 200)
        self.assertGreaterEqual(archives.data["count"], 1)
        listed = self.client.get("/auth/admin/riders/")
        ids = [row["id"] for row in listed.data.get("results", listed.data if isinstance(listed.data, list) else [])]
        self.assertNotIn(self.rider.id, ids)
        blocked = self.client.post(
            f"/admin/accounts/{self.rider.id}/reactivate/",
            {"reason": "Should stay removed"},
            format="json",
        )
        self.assertEqual(blocked.status_code, 403)

    def test_permanent_delete_requires_ceo_password_and_retains_history(self):
        Ride.objects.create(
            rider=self.rider,
            pickup="A",
            destination="B",
            status="completed",
        )
        self.client.force_authenticate(self.ceo)
        refused = self.client.post(
            f"/admin/accounts/{self.rider.id}/permanent-delete/",
            {
                "reason": "Cleanup request",
                "password": "CeoPass123!",
                "confirmation": "PERMANENTLY DELETE",
            },
            format="json",
        )
        self.assertEqual(refused.status_code, 409)
        self.assertTrue(User.objects.filter(id=self.rider.id).exists())
        weak = self.client.post(
            f"/admin/accounts/{self.rider.id}/permanent-delete/",
            {
                "reason": "Cleanup request",
                "password": "wrong",
                "confirmation": "PERMANENTLY DELETE",
            },
            format="json",
        )
        self.assertEqual(weak.status_code, 403)

    def test_deactivate_blocked_when_active_ride_exists(self):
        Ride.objects.create(
            rider=self.rider,
            pickup="A",
            destination="B",
            status="requested",
        )
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/admin/accounts/{self.rider.id}/deactivate/",
            {"reason": "Close unused account"},
            format="json",
        )
        self.assertEqual(response.status_code, 409)
        self.rider.refresh_from_db()
        self.assertTrue(self.rider.is_active)

    def test_driver_suspend_sets_operational_flag(self):
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/admin/accounts/{self.driver_user.id}/suspend/",
            {"reason": "Safety review pending"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.driver.refresh_from_db()
        self.assertTrue(self.driver.suspension_active)
        self.assertFalse(self.driver.is_available)


class RegistrationArchiveTests(APITestCase):
    """Per-registration archives: pending registrations move to the archive
    without touching the user's other roles; restore returns to pending;
    permanent delete is CEO-gated with strong confirmation."""

    def setUp(self):
        self.ceo = User.objects.create_user(
            email="ceo-archive@test.local",
            password="CeoPass123!",
            is_staff=True,
            is_superuser=True,
        )
        self.ops = User.objects.create_user(
            email="ops-archive@test.local",
            password="OpsPass123!",
            is_staff=True,
        )
        self.ops.groups.add(Group.objects.get_or_create(name="Operations Manager")[0])
        self.pending_rider = User.objects.create_user(
            email="pending-rider@test.local",
            password="RiderPass123!",
            user_type="rider",
            phone_number="+22220000020",
            rider_status="pending",
        )
        self.pending_driver_user = User.objects.create_user(
            email="pending-driver@test.local",
            password="DriverPass123!",
            user_type="driver",
            phone_number="+22220000021",
        )
        self.pending_driver = DriverProfile.objects.create(
            user=self.pending_driver_user, status="pending"
        )
        # Multi-role: approved driver + pending courier registration
        self.multi_user = User.objects.create_user(
            email="multi-role@test.local",
            password="MultiPass123!",
            user_type="driver",
            phone_number="+22220000022",
        )
        self.multi_driver = DriverProfile.objects.create(
            user=self.multi_user, status="approved", plate_number="MR-1", vehicle_plate="MR-1"
        )
        from deliveries.models import DriverDeliverySettings

        self.multi_courier = DriverDeliverySettings.objects.create(
            driver=self.multi_user, courier_status="pending"
        )

    def _archive(self, user, domain, actor=None, **extra):
        self.client.force_authenticate(actor or self.ceo)
        return self.client.post(
            f"/admin/accounts/{user.id}/archive-registration/",
            {"domain": domain, "reason": "Pending registration cleanup", **extra},
            format="json",
        )

    def test_archive_pending_rider_removes_from_pending_lists(self):
        response = self._archive(self.pending_rider, "rider")
        self.assertEqual(response.status_code, 200, response.data)
        self.pending_rider.refresh_from_db()
        self.assertEqual(self.pending_rider.rider_status, "archived")
        listed = self.client.get("/admin/accounts/registration-archives/rider/")
        self.assertEqual(listed.status_code, 200)
        self.assertGreaterEqual(listed.data["count"], 1)
        self.assertEqual(listed.data["results"][0]["previous_status"], "pending")
        event = AccountAuditEvent.objects.filter(
            user=self.pending_rider, action="registration_archived"
        ).first()
        self.assertIsNotNone(event)
        riders = self.client.get("/auth/admin/riders/?status=pending")
        ids = [r["id"] for r in riders.data.get("results", [])]
        self.assertNotIn(self.pending_rider.id, ids)

    def test_restore_returns_registration_to_pending_not_approved(self):
        self._archive(self.pending_rider, "rider")
        from .models import RegistrationArchive

        archive = RegistrationArchive.objects.get(user=self.pending_rider, domain="rider")
        response = self.client.post(
            f"/admin/accounts/registration-archives/{archive.id}/restore/",
            {"reason": "Reviewed - legitimate applicant"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.pending_rider.refresh_from_db()
        self.assertEqual(self.pending_rider.rider_status, "pending")
        second = self.client.post(
            f"/admin/accounts/registration-archives/{archive.id}/restore/",
            {"reason": "Again"},
            format="json",
        )
        self.assertEqual(second.status_code, 409)

    def test_archive_rejects_non_pending_registration(self):
        approved_rider = User.objects.create_user(
            email="approved-rider@test.local",
            password="RiderPass123!",
            user_type="rider",
            rider_status="approved",
        )
        response = self._archive(approved_rider, "rider")
        self.assertEqual(response.status_code, 409, response.data)
        approved_rider.refresh_from_db()
        self.assertEqual(approved_rider.rider_status, "approved")

    def test_archive_requires_reason_and_domain_admin(self):
        denied = self._archive(self.pending_rider, "rider", reason="no")
        self.assertEqual(denied.status_code, 400)
        self.client.force_authenticate(None)
        anon = self.client.post(
            f"/admin/accounts/{self.pending_rider.id}/archive-registration/",
            {"domain": "rider", "reason": "Pending registration cleanup"},
            format="json",
        )
        self.assertIn(anon.status_code, {401, 403})

    def test_archived_courier_keeps_approved_driver_role(self):
        response = self._archive(self.multi_user, "courier")
        self.assertEqual(response.status_code, 200, response.data)
        self.multi_courier.refresh_from_db()
        self.multi_driver.refresh_from_db()
        self.assertEqual(self.multi_courier.courier_status, "archived")
        self.assertEqual(self.multi_driver.status, "approved")
        self.multi_user.refresh_from_db()
        self.assertTrue(self.multi_user.is_active)

    def test_permanent_delete_requires_ceo_password_and_confirmation(self):
        self._archive(self.pending_rider, "rider")
        from .models import RegistrationArchive

        archive = RegistrationArchive.objects.get(user=self.pending_rider, domain="rider")
        url = f"/admin/accounts/registration-archives/{archive.id}/permanent-delete/"
        self.client.force_authenticate(self.ops)
        denied = self.client.post(
            url,
            {"reason": "test cleanup", "password": "OpsPass123!", "confirmation": "PERMANENTLY DELETE"},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)
        self.client.force_authenticate(self.ceo)
        weak = self.client.post(
            url, {"reason": "test cleanup", "password": "wrong", "confirmation": "PERMANENTLY DELETE"}, format="json"
        )
        self.assertEqual(weak.status_code, 403)
        bad_confirm = self.client.post(
            url, {"reason": "test cleanup", "password": "CeoPass123!", "confirmation": "yes"}, format="json"
        )
        self.assertEqual(bad_confirm.status_code, 400)
        ok = self.client.post(
            url,
            {"reason": "test cleanup", "password": "CeoPass123!", "confirmation": "PERMANENTLY DELETE"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertFalse(User.objects.filter(id=self.pending_rider.id).exists())

    def test_approval_rejects_archived_registration(self):
        self._archive(self.pending_driver_user, "driver")
        response = self.client.post(
            f"/drivers/approve/{self.pending_driver.id}/", {}, format="json"
        )
        self.assertIn(response.status_code, {400, 409}, response.data)
        self.pending_driver.refresh_from_db()
        self.assertEqual(self.pending_driver.status, "archived")

    def test_bulk_archive_pending_by_domain(self):
        other = User.objects.create_user(
            email="pending-rider-2@test.local",
            password="RiderPass123!",
            user_type="rider",
            rider_status="pending",
        )
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            "/admin/accounts/registration-archives/rider/bulk-archive/",
            {"reason": "Pending registration cleanup"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertGreaterEqual(response.data["archived"], 2)
        self.pending_rider.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(self.pending_rider.rider_status, "archived")
        self.assertEqual(other.rider_status, "archived")
        self.multi_user.refresh_from_db()
        self.assertEqual(self.multi_user.rider_status, "approved")


class SelfServiceDeletionTests(APITestCase):
    """Legal self-service deletion integrated with lifecycle safeguards."""

    def setUp(self):
        self.staff = User.objects.create_user(
            email="staff-selfdelete@test.local",
            password="StaffPass123!",
            is_staff=True,
        )
        self.rider = User.objects.create_user(
            email="selfdel-rider@test.local",
            password="RiderPass123!",
            user_type="rider",
            phone_number="+22220000010",
            rider_status="approved",
        )

    def test_confirm_anonymizes_via_lifecycle_without_identity_hold(self):
        self.client.force_authenticate(self.rider)
        response = self.client.post(
            "/legal/account-deletion/confirm/",
            {"password": "RiderPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.rider.refresh_from_db()
        self.assertFalse(self.rider.is_active)
        self.assertEqual(self.rider.email, f"removed_{self.rider.id}@deleted.yalataxi.live")
        self.assertEqual(self.rider.phone_number, "")
        record = AccountRecord.objects.get(user=self.rider)
        self.assertEqual(record.stored_status, "removed")
        self.assertTrue(record.anonymized)
        self.assertFalse(record.identity_hold)
        audit = AccountAuditEvent.objects.filter(user=self.rider, action="anonymize").first()
        self.assertIsNotNone(audit)
        self.assertEqual(audit.details.get("source"), "self_service_deletion")
        from legal.models import AccountDeletionRequest

        deletion_request = AccountDeletionRequest.objects.get(user=self.rider)
        self.assertEqual(deletion_request.status, "completed")

    def test_confirm_blocked_by_active_ride_restores_request(self):
        Ride.objects.create(
            rider=self.rider,
            pickup="A",
            destination="B",
            status="requested",
        )
        self.client.force_authenticate(self.rider)
        response = self.client.post(
            "/legal/account-deletion/confirm/",
            {"password": "RiderPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 409)
        self.assertGreaterEqual(response.data["dependencies"]["active_rides"], 1)
        self.rider.refresh_from_db()
        self.assertTrue(self.rider.is_active)
        self.assertNotEqual(self.rider.email, f"removed_{self.rider.id}@deleted.yalataxi.live")
        from legal.models import AccountDeletionRequest

        deletion_request = AccountDeletionRequest.objects.get(user=self.rider)
        self.assertEqual(deletion_request.status, "verified")

    def test_staff_account_cannot_self_delete(self):
        self.client.force_authenticate(self.staff)
        response = self.client.post(
            "/legal/account-deletion/confirm/",
            {"password": "StaffPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.staff.refresh_from_db()
        self.assertTrue(self.staff.is_active)

    def test_admin_process_also_runs_lifecycle(self):
        from legal.models import AccountDeletionRequest

        deletion_request = AccountDeletionRequest.objects.create(
            user=self.rider,
            email=self.rider.email,
            status="verified",
        )
        admin = User.objects.create_user(
            email="admin-selfdel@test.local",
            password="AdminPass123!",
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(admin)
        response = self.client.post(
            f"/legal/admin/account-deletion/{deletion_request.id}/process/",
            {"action": "process"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.rider.refresh_from_db()
        self.assertFalse(self.rider.is_active)
        record = AccountRecord.objects.get(user=self.rider)
        self.assertTrue(record.anonymized)
        deletion_request.refresh_from_db()
        self.assertEqual(deletion_request.status, "completed")
