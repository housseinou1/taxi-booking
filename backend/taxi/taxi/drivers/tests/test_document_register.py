"""Driver document register: every eligible driver, real statistics, city scope."""

import itertools
import shutil
import tempfile
from datetime import timedelta

from django.contrib.auth.models import Group
from django.core.files.base import ContentFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from authapp.models import User
from cities.models import City, Region
from security.models import AuditLog
from taxi.drivers.models import DriverDocument, DriverProfile
from taxi.drivers.services.document_service import REQUIRED_DOCUMENT_TYPES

_counter = itertools.count(1)
DOC_BYTES = b"%PDF-1.4 register test"


class DriverDocumentRegisterTests(APITestCase):
    @classmethod
    def setUpClass(cls):
        cls._media_root = tempfile.mkdtemp(prefix="doc-register-tests-")
        cls._media_override = override_settings(MEDIA_ROOT=cls._media_root)
        cls._media_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls._media_override.disable()
        shutil.rmtree(cls._media_root, ignore_errors=True)

    def setUp(self):
        n = next(_counter)
        self.region, _ = Region.objects.get_or_create(name=f"Register Region {n}")
        self.nouakchott = City.objects.filter(name="Nouakchott").first() or City.objects.create(
            region=self.region, name="Nouakchott"
        )
        self.rosso = City.objects.filter(name="Rosso").first() or City.objects.create(
            region=self.region, name="Rosso"
        )
        self.toulel = City.objects.filter(name="Toulel").first() or City.objects.create(
            region=self.region, name="Toulel"
        )
        self.admin = self._staff("ceo", superuser=True, group="CEO")
        self.client.force_authenticate(self.admin)

    def _user(self, **extra):
        n = next(_counter)
        defaults = {
            "email": f"register-{n}@example.com",
            "password": "x-Strong-Pass-1",
            "first_name": "Register",
            "last_name": f"Driver{n}",
            "phone_number": f"+22246{n:06d}",
            "national_id_number": f"77{n:08d}",
            "user_type": "driver",
        }
        defaults.update(extra)
        return User.objects.create_user(**defaults)

    def _staff(self, kind, superuser=False, group=None, city=None):
        user = self._user(
            email=f"{kind}-{next(_counter)}@admin.example.com",
            user_type="rider",
            city=city,
        )
        user.is_staff = True
        user.is_superuser = superuser
        user.save(update_fields=["is_staff", "is_superuser"])
        if group:
            Group.objects.get_or_create(name=group)[0].user_set.add(user)
        return user

    def _profile(self, city, status="pending"):
        n = next(_counter)
        user = self._user(city=city)
        return DriverProfile.objects.create(
            user=user,
            status=status,
            phone_number=user.phone_number,
            vehicle_plate=f"RG-{n:04d}",
            plate_number=f"RG-{n:04d}",
            driver_code=f"R{n:05d}"[-6:],
            qr_code_uuid=f"00000000-0000-4000-8000-{n:012d}",
            driver_category="gold",
            car_type="regular",
        )

    def _document(self, profile, document_type, status="pending_review", expires_at=None):
        return DriverDocument.objects.create(
            driver=profile,
            document_type=document_type,
            file=ContentFile(DOC_BYTES, name=f"{document_type}.pdf"),
            status=status,
            expires_at=expires_at,
        )

    def test_register_includes_drivers_without_uploads(self):
        missing = self._profile(self.nouakchott)
        uploaded = self._profile(self.rosso)
        self._document(uploaded, "license")

        response = self.client.get("/admin/documents/register/", {"page_size": 50})
        self.assertEqual(response.status_code, 200)
        ids = {row["driver_id"] for row in response.data["results"]}
        self.assertIn(missing.id, ids)
        self.assertIn(uploaded.id, ids)
        missing_row = next(row for row in response.data["results"] if row["driver_id"] == missing.id)
        self.assertEqual(missing_row["uploaded_documents"], 0)
        self.assertTrue(missing_row["flags"]["missing_required_documents"])
        self.assertGreaterEqual(response.data["statistics"]["registered_drivers"], 2)
        self.assertEqual(
            response.data["statistics"]["registered_drivers"],
            DriverProfile.objects.count(),
        )
        self.assertEqual(len(response.data["results"]), response.data["count"])
        self.assertIn("Toulel", response.data["cities"])
        self.assertEqual(len(response.data["cities"]), 14)

    def test_statistics_match_register_flags_and_overlap(self):
        verified = self._profile(self.nouakchott, status="approved")
        for doc_type in REQUIRED_DOCUMENT_TYPES:
            self._document(
                verified,
                doc_type,
                status="approved",
                expires_at=timezone.localdate() + timedelta(days=120),
            )
        awaiting = self._profile(self.rosso)
        self._document(awaiting, "license", status="pending_review")
        rejected = self._profile(self.toulel)
        self._document(rejected, "insurance", status="rejected")
        expired = self._profile(self.nouakchott)
        self._document(
            expired,
            "license",
            status="approved",
            expires_at=timezone.localdate() - timedelta(days=1),
        )
        missing = self._profile(self.rosso)

        response = self.client.get("/admin/documents/register/", {"page_size": 100})
        stats = response.data["statistics"]
        rows = {row["driver_id"]: row for row in response.data["results"]}
        self.assertEqual(stats["registered_drivers"], 5)
        self.assertTrue(rows[verified.id]["flags"]["documents_verified"])
        self.assertTrue(rows[awaiting.id]["flags"]["awaiting_verification"])
        self.assertTrue(rows[rejected.id]["flags"]["rejected_documents"])
        self.assertTrue(rows[expired.id]["flags"]["expired_documents"])
        self.assertTrue(rows[missing.id]["flags"]["missing_required_documents"])
        self.assertEqual(
            stats["documents_verified"],
            sum(1 for row in rows.values() if row["flags"]["documents_verified"]),
        )
        self.assertEqual(stats["counting_rules"]["registered_drivers"], "exclusive")
        self.assertEqual(stats["counting_rules"]["missing_required_documents"], "overlapping")

    def test_city_manager_cannot_see_other_cities(self):
        local = self._profile(self.rosso)
        foreign = self._profile(self.nouakchott)
        manager = self._staff("city", group="Operations Manager", city=self.rosso)
        self.client.force_authenticate(manager)

        response = self.client.get("/admin/documents/register/", {"page_size": 50})
        self.assertEqual(response.status_code, 200)
        ids = {row["driver_id"] for row in response.data["results"]}
        self.assertIn(local.id, ids)
        self.assertNotIn(foreign.id, ids)
        self.assertEqual(response.data["scope"], "city")
        self.assertEqual(response.data["cities"], ["Rosso"])

        denied = self.client.get(f"/admin/documents/driver/{foreign.id}/")
        self.assertEqual(denied.status_code, 403)

    def test_unauthenticated_and_non_staff_denied(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/admin/documents/register/").status_code, 401)
        rider = self._user(user_type="rider")
        self.client.force_authenticate(rider)
        self.assertEqual(self.client.get("/admin/documents/register/").status_code, 403)

    def test_profile_lists_required_slots_including_missing(self):
        profile = self._profile(self.nouakchott)
        self._document(profile, "license")
        response = self.client.get(f"/admin/documents/driver/{profile.id}/profile/")
        self.assertEqual(response.status_code, 200)
        types = {row["document_type"] for row in response.data["documents"]}
        for required in REQUIRED_DOCUMENT_TYPES:
            self.assertIn(required, types)
        missing = next(
            row for row in response.data["documents"] if row["document_type"] == "insurance"
        )
        self.assertEqual(missing["status"], "missing")
        self.assertFalse(missing["is_uploaded"])

    def test_access_log_and_export_require_authorization(self):
        profile = self._profile(self.nouakchott)
        document = self._document(profile, "license")
        view = self.client.post(
            f"/admin/documents/{document.id}/access/",
            {"action": "view"},
            format="json",
        )
        self.assertEqual(view.status_code, 200)
        self.assertIn("file_url", view.data)
        self.assertTrue(view.data["file_url"])
        self.assertIn("file_endpoint", view.data)
        preview = self.client.get(f"/admin/documents/{document.id}/file/")
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview["Content-Type"].split(";")[0], "application/pdf")
        self.assertIn("inline", preview.get("Content-Disposition", ""))
        preview.close()
        self.assertTrue(
            AuditLog.objects.filter(
                entity_type="document",
                entity_id=str(document.id),
                summary__icontains="view",
            ).exists()
        )
        export = self.client.get("/admin/documents/register/export/")
        self.assertEqual(export.status_code, 200)
        self.assertIn("text/csv", export["Content-Type"])

        support = self._staff("support", group="Support")
        self.client.force_authenticate(support)
        denied_export = self.client.get("/admin/documents/register/export/")
        self.assertEqual(denied_export.status_code, 403)

    def test_approve_still_refuses_missing_file_and_does_not_auto_approve(self):
        profile = self._profile(self.nouakchott)
        document = self._document(profile, "license")
        document.file.delete(save=True)
        response = self.client.post(
            f"/admin/documents/{document.id}/approve/", {}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        document.refresh_from_db()
        self.assertEqual(document.status, "pending_review")
        profile.refresh_from_db()
        self.assertEqual(profile.status, "pending")

    def test_approve_records_reviewer_reason_without_auto_approving_account(self):
        profile = self._profile(self.nouakchott)
        document = self._document(profile, "license")
        response = self.client.post(
            f"/admin/documents/{document.id}/approve/",
            {"reason": "Licence photo is readable and matches the driver."},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        document.refresh_from_db()
        self.assertEqual(document.status, "approved")
        profile.refresh_from_db()
        self.assertEqual(profile.status, "pending")
        self.assertTrue(
            AuditLog.objects.filter(
                entity_type="document",
                entity_id=str(document.id),
                action="document_approval",
                details__reason="Licence photo is readable and matches the driver.",
            ).exists()
        )
