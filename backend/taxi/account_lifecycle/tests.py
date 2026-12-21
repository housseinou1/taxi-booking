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
