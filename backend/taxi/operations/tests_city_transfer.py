from django.contrib.auth.models import Group
from django.utils import timezone
from rest_framework.test import APITestCase

from authapp.models import User
from cities.models import City, Region
from deliveries.models import DriverDeliverySettings
from security.models import AuditLog
from operations.city_transfer_models import OperatingCityTransferRequest
from taxi.drivers.models import DriverProfile


class CourierCityTransferTests(APITestCase):
    def setUp(self):
        nktt_region = Region.objects.create(name="Transfer NKTT")
        ndb_region = Region.objects.create(name="Transfer NDB")
        self.nouakchott = City.objects.create(
            region=nktt_region,
            name="Nouakchott",
            latitude=18.0,
            longitude=-15.0,
            is_active=True,
        )
        self.nouadhibou = City.objects.create(
            region=ndb_region,
            name="Nouadhibou",
            latitude=20.0,
            longitude=-17.0,
            is_active=True,
        )
        self.courier = User.objects.create_user(
            email="city-transfer-courier@example.com",
            password="StrongPass123",
            first_name="Aichetou",
            last_name="Test",
            phone_number="+22246112001",
            phone_verified_at=timezone.now(),
            national_id_number="4611200101",
            user_type="driver",
            city=self.nouadhibou,
        )
        DriverProfile.objects.create(
            user=self.courier,
            status="approved",
            plate_number="CT-1",
            vehicle_plate="CT-1",
            vehicle_make="Bike",
            vehicle_model="City",
            vehicle_color="Green",
        )
        DriverDeliverySettings.objects.create(
            driver=self.courier,
            delivery_vehicle_type="bicycle",
            delivery_cities=["Nouadhibou"],
        )
        self.ceo = User.objects.create_user(
            email="city-transfer-ceo@example.com",
            password="StrongPass123",
            first_name="CEO",
            last_name="Yala",
            phone_number="+22246112002",
            phone_verified_at=timezone.now(),
            national_id_number="4611200102",
            user_type="admin",
            is_staff=True,
            is_superuser=True,
        )
        Group.objects.get_or_create(name="CEO")

    def test_request_requires_reason_and_stays_pending(self):
        self.client.force_authenticate(self.courier)
        bad = self.client.post(
            "/auth/operating-city/transfer-request/",
            {"to_city_id": self.nouakchott.id, "reason": "no"},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)

        ok = self.client.post(
            "/auth/operating-city/transfer-request/",
            {
                "to_city_id": self.nouakchott.id,
                "reason": "Relocating family to Nouakchott",
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertEqual(ok.data["status"], "pending")
        self.courier.refresh_from_db()
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        self.assertEqual(self.courier.city_id, self.nouadhibou.id)
        self.assertEqual(list(settings.delivery_cities), ["Nouadhibou"])

    def test_ceo_reject_requires_reason_and_keeps_city(self):
        req = OperatingCityTransferRequest.objects.create(
            user=self.courier,
            kind=OperatingCityTransferRequest.KIND_COURIER,
            from_city=self.nouadhibou,
            to_city=self.nouakchott,
            reason="Need Nouakchott work",
            status=OperatingCityTransferRequest.STATUS_PENDING,
        )
        self.client.force_authenticate(self.ceo)
        bad = self.client.post(
            f"/operations/operating-city-transfers/{req.id}/decide/",
            {"action": "reject", "notes": ""},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)

        ok = self.client.post(
            f"/operations/operating-city-transfers/{req.id}/decide/",
            {"action": "reject", "notes": "Outside current launch coverage"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.courier.refresh_from_db()
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        self.assertEqual(self.courier.city_id, self.nouadhibou.id)
        self.assertEqual(list(settings.delivery_cities), ["Nouadhibou"])

    def test_ceo_approve_updates_authorized_city(self):
        req = OperatingCityTransferRequest.objects.create(
            user=self.courier,
            kind=OperatingCityTransferRequest.KIND_COURIER,
            from_city=self.nouadhibou,
            to_city=self.nouakchott,
            reason="Need Nouakchott work",
            status=OperatingCityTransferRequest.STATUS_PENDING,
        )
        self.client.force_authenticate(self.ceo)
        ok = self.client.post(
            f"/operations/operating-city-transfers/{req.id}/decide/",
            {"action": "approve", "notes": "Approved after interview"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.courier.refresh_from_db()
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        self.assertEqual(self.courier.city_id, self.nouakchott.id)
        self.assertEqual(list(settings.delivery_cities), ["Nouakchott"])

    def test_non_ceo_cannot_decide(self):
        staff = User.objects.create_user(
            email="city-transfer-staff@example.com",
            password="StrongPass123",
            first_name="Ops",
            last_name="Staff",
            phone_number="+22246112003",
            phone_verified_at=timezone.now(),
            national_id_number="4611200103",
            user_type="admin",
            is_staff=True,
            is_superuser=False,
        )
        req = OperatingCityTransferRequest.objects.create(
            user=self.courier,
            kind=OperatingCityTransferRequest.KIND_COURIER,
            from_city=self.nouadhibou,
            to_city=self.nouakchott,
            reason="Need Nouakchott work",
            status=OperatingCityTransferRequest.STATUS_PENDING,
        )
        self.client.force_authenticate(staff)
        response = self.client.post(
            f"/operations/operating-city-transfers/{req.id}/decide/",
            {"action": "approve", "notes": "Should fail"},
            format="json",
        )
        self.assertIn(response.status_code, {403, 401})

    def test_ceo_admin_correction_fixes_courier_delivery_cities(self):
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        settings.delivery_cities = ["Nouakchott"]
        settings.save(update_fields=["delivery_cities"])
        self.courier.city = self.nouadhibou
        self.courier.save(update_fields=["city"])

        self.client.force_authenticate(self.ceo)
        bad = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouadhibou.id,
                "action_type": "correction",
                "reason": "ab",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(bad.status_code, 400)

        ok = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouadhibou.id,
                "action_type": "correction",
                "reason": "Registration is Nouadhibou; leftover default Nouakchott",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.courier.refresh_from_db()
        settings.refresh_from_db()
        self.assertEqual(self.courier.city_id, self.nouadhibou.id)
        self.assertEqual(list(settings.delivery_cities), ["Nouadhibou"])
        self.assertEqual(ok.data["transfer"]["initiation"], "admin_correction")
        self.assertEqual(ok.data["transfer"]["status"], "approved")

    def test_ceo_admin_transfer_updates_city(self):
        self.client.force_authenticate(self.ceo)
        ok = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouakchott.id,
                "action_type": "transfer",
                "reason": "Authorized relocation to Nouakchott",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.courier.refresh_from_db()
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        self.assertEqual(self.courier.city_id, self.nouakchott.id)
        self.assertEqual(list(settings.delivery_cities), ["Nouakchott"])
        self.assertEqual(ok.data["transfer"]["initiation"], "admin_transfer")

    def test_admin_transfer_rejects_same_city(self):
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouadhibou.id,
                "action_type": "transfer",
                "reason": "Same city should fail for transfer",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_non_ceo_cannot_admin_change(self):
        staff = User.objects.create_user(
            email="city-admin-staff@example.com",
            password="StrongPass123",
            first_name="Ops",
            last_name="Viewer",
            phone_number="+22246112009",
            phone_verified_at=timezone.now(),
            national_id_number="4611200109",
            user_type="admin",
            is_staff=True,
            is_superuser=False,
        )
        self.client.force_authenticate(staff)
        response = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouakchott.id,
                "action_type": "transfer",
                "reason": "Should be forbidden",
                "confirm": True,
            },
            format="json",
        )
        self.assertIn(response.status_code, {403, 401})

    def test_pending_request_cancelled_by_admin_correction(self):
        pending = OperatingCityTransferRequest.objects.create(
            user=self.courier,
            kind=OperatingCityTransferRequest.KIND_COURIER,
            from_city=self.nouadhibou,
            to_city=self.nouakchott,
            reason="Applicant wants Nouakchott",
            status=OperatingCityTransferRequest.STATUS_PENDING,
        )
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        settings.delivery_cities = ["Nouakchott"]
        settings.save(update_fields=["delivery_cities"])
        self.client.force_authenticate(self.ceo)
        ok = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouadhibou.id,
                "action_type": "correction",
                "reason": "Fix leftover seed and supersede outdated applicant request",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(ok.data.get("pending_requests_cancelled"), 1)
        self.assertIn(pending.id, ok.data.get("cancelled_pending_request_ids") or [])
        pending.refresh_from_db()
        self.assertEqual(pending.status, OperatingCityTransferRequest.STATUS_CANCELLED)
        # Outdated pending request must not remain approvable.
        decide = self.client.post(
            f"/operations/operating-city-transfers/{pending.id}/decide/",
            {"decision": "approve", "ceo_notes": "Should fail"},
            format="json",
        )
        self.assertEqual(decide.status_code, 400)
        settings.refresh_from_db()
        self.assertEqual(settings.delivery_cities, ["Nouadhibou"])

    def test_admin_change_rejects_non_principal_town(self):
        town_region = Region.objects.create(name="Transfer Town")
        ouadane = City.objects.create(
            region=town_region,
            name="Ouadane",
            latitude=20.5,
            longitude=-11.4,
            is_active=True,
        )
        self.client.force_authenticate(self.ceo)
        bad = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": ouadane.id,
                "action_type": "correction",
                "reason": "Should not allow smaller town selection",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(bad.status_code, 400, bad.data)
        self.assertIn("principal", str(bad.data).lower())


    def test_admin_change_authorized_city_resolution_nouadhibou_nouakchott_aioun(self):
        """Audit from_city resolves from the authorized city, not registration."""
        aioun_region = Region.objects.create(name="Transfer Aioun")
        aioun = City.objects.create(
            region=aioun_region,
            name="Aioun",
            latitude=16.6,
            longitude=-9.6,
            is_active=True,
        )
        # A prior CEO-approved record makes the stored Nouakchott list an
        # intentional authorized city (not a leftover seed). Registration
        # city stays Nouadhibou.
        OperatingCityTransferRequest.objects.create(
            user=self.courier,
            kind=OperatingCityTransferRequest.KIND_COURIER,
            initiation=OperatingCityTransferRequest.INITIATION_ADMIN_CORRECTION,
            from_city=self.nouadhibou,
            to_city=self.nouakchott,
            reason="Earlier CEO correction to Nouakchott",
            status=OperatingCityTransferRequest.STATUS_APPROVED,
        )
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        settings.delivery_cities = ["Nouakchott"]
        settings.save(update_fields=["delivery_cities"])
        self.assertEqual(self.courier.city_id, self.nouadhibou.id)

        self.client.force_authenticate(self.ceo)
        ok = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": aioun.id,
                "action_type": "correction",
                "reason": "Authorized correction from Nouakchott to Aioun",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(ok.data["previous_authorized_city"], "Nouakchott")
        self.assertEqual(ok.data["registered_city"], "Nouadhibou")
        self.assertEqual(ok.data["new_authorized_city"], "Aioun")

        record = OperatingCityTransferRequest.objects.get(
            pk=ok.data["transfer"]["id"]
        )
        # Regression: from_city must resolve to the authorized city
        # (Nouakchott), never the registration city (Nouadhibou). The test
        # database also contains the seeded catalog rows, so assert on the
        # resolved name rather than a specific row id.
        self.assertEqual(record.from_city.name, "Nouakchott")
        self.assertNotEqual(record.from_city_id, self.nouadhibou.id)
        self.assertEqual(record.to_city_id, aioun.id)

        settings.refresh_from_db()
        self.courier.refresh_from_db()
        self.assertEqual(list(settings.delivery_cities), ["Aioun"])
        # Correction preserves the registration city.
        self.assertEqual(self.courier.city_id, self.nouadhibou.id)

        # HTTP-500 regression: the audit row must fit entity_type varchar(20)
        # — "operating_city_transfer" (23 chars) overflowed on production.
        audit = AuditLog.objects.get(
            action="admin_correction",
            details__transfer_request_id=record.id,
        )
        self.assertLessEqual(len(audit.entity_type), 20)
        self.assertEqual(audit.entity_type, "courier")
        self.assertEqual(audit.entity_id, str(self.courier.id))

    def test_admin_change_unresolvable_authorized_city_no_side_effects(self):
        """Unresolvable authorized city returns 400 and changes nothing."""
        # Stored authorized city is an approved operating name with no row in
        # the City registry, so the from_city lookup cannot resolve it.
        settings = DriverDeliverySettings.objects.get(driver=self.courier)
        settings.delivery_cities = ["Zouérat"]
        settings.save(update_fields=["delivery_cities"])

        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            "/operations/operating-city-admin-change/",
            {
                "user_id": self.courier.id,
                "to_city_id": self.nouakchott.id,
                "action_type": "correction",
                "reason": "Attempted correction that must fail safely",
                "confirm": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("Cannot resolve", str(response.data))

        # No side effects: no transfer record, stored cities and
        # registration city untouched.
        self.assertFalse(
            OperatingCityTransferRequest.objects.filter(user=self.courier).exists()
        )
        settings.refresh_from_db()
        self.courier.refresh_from_db()
        self.assertEqual(list(settings.delivery_cities), ["Zouérat"])
        self.assertEqual(self.courier.city_id, self.nouadhibou.id)
