"""Regression tests: per-document review controls for drivers and couriers.

Covers the CEO-mandated control matrix — View, Approve, Reject, Request
Additional Information, Request Resubmission, Download, Document History —
on both the driver admin path (/admin/documents/) and the courier admin path
(/deliveries/admin/couriers/<id>/documents/).

Guards verified: authentication, staff/module authorization, required reasons,
account status isolation (document decisions never approve a driver/courier
account), audit-history preservation across resubmission, and the new
``information_requested`` status round-trip.

Runs only on the throwaway test DB.
"""

import itertools
import shutil
import tempfile

from django.contrib.auth.models import Group
from django.core.files.base import ContentFile
from django.test import override_settings
from rest_framework.test import APITestCase

from authapp.models import User
from deliveries.models import DriverDeliverySettings
from security.models import AuditLog
from taxi.drivers.models import DriverDocument, DriverProfile

_counter = itertools.count(1)
DOC_BYTES = b"%PDF-1.4 test document bytes"


class _DocumentFixtureMixin:
    def _user(self, kind="driver", **extra):
        n = next(_counter)
        return User.objects.create_user(
            email=f"doc-review-{kind}{n}@example.com",
            password="x-Strong-Pass-1",
            first_name="Review",
            last_name=f"{kind.title()}{n}",
            phone_number=f"+22255{n:06d}",
            national_id_number=f"66{n:08d}",
            **extra,
        )

    def _admin(self):
        user = self._user("admin")
        user.is_staff = True
        user.is_superuser = True
        user.save(update_fields=["is_staff", "is_superuser"])
        Group.objects.get_or_create(name="CEO")[0].user_set.add(user)
        return user

    def _profile(self, status="pending"):
        n = next(_counter)
        user = self._user("driver", user_type="driver")
        return DriverProfile.objects.create(
            user=user,
            status=status,
            phone_number=user.phone_number,
            vehicle_plate=f"DR-{n:04d}",
            plate_number=f"DR-{n:04d}",
            driver_code=f"B{n:05d}",
            qr_code_uuid=f"00000000-0000-4000-8000-{n:012d}",
        )

    def _document(self, profile, document_type="license"):
        return DriverDocument.objects.create(
            driver=profile,
            document_type=document_type,
            file=ContentFile(DOC_BYTES, name=f"{document_type}.pdf"),
            status="pending_review",
        )


class DriverDocumentReviewControlsTests(_DocumentFixtureMixin, APITestCase):
    """Driver admin path: /admin/documents/"""

    @classmethod
    def setUpClass(cls):
        cls._media_root = tempfile.mkdtemp(prefix="doc-review-tests-")
        cls._media_override = override_settings(MEDIA_ROOT=cls._media_root)
        cls._media_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls._media_override.disable()
        shutil.rmtree(cls._media_root, ignore_errors=True)

    def setUp(self):
        self.admin = self._admin()
        self.profile = self._profile()
        self.client.force_authenticate(self.admin)

    # -- every document type is individually reviewable ----------------------

    def test_every_document_type_is_individually_approvable(self):
        for document_type, _label in DriverDocument.DOCUMENT_TYPES:
            document = self._document(self.profile, document_type)
            response = self.client.post(
                f"/admin/documents/{document.id}/approve/", {}, format="json"
            )
            self.assertEqual(
                response.status_code,
                200,
                f"approve failed for {document_type}: {response.data}",
            )
            document.refresh_from_db()
            self.assertEqual(document.status, "approved", document_type)
            self.assertEqual(document.reviewed_by_id, self.admin.id)
            self.assertIsNotNone(document.reviewed_at)

    # -- reject / resubmission / information request -------------------------

    def test_reject_requires_reason(self):
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/reject/", {}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        document.refresh_from_db()
        self.assertEqual(document.status, "pending_review")

    def test_reject_records_reason_and_reviewer(self):
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/reject/",
            {"reason": "Photo is blurry"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        document.refresh_from_db()
        self.assertEqual(document.status, "rejected")
        self.assertEqual(document.rejection_reason, "Photo is blurry")
        self.assertEqual(document.reviewed_by_id, self.admin.id)

    def test_request_replacement_marks_status(self):
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/request-replacement/",
            {"reason": "Document expired"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        document.refresh_from_db()
        self.assertEqual(document.status, "replacement_required")
        self.assertEqual(document.rejection_reason, "Document expired")

    def test_request_replacement_requires_reason(self):
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/request-replacement/",
            {},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_request_information_sets_status_and_note(self):
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/request-info/",
            {"reason": "Provide a clearer photo of the license number"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        document.refresh_from_db()
        self.assertEqual(document.status, "information_requested")
        self.assertEqual(
            document.admin_request_note,
            "Provide a clearer photo of the license number",
        )
        self.assertEqual(document.reviewed_by_id, self.admin.id)

    def test_request_information_requires_note(self):
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/request-info/", {}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        document.refresh_from_db()
        self.assertEqual(document.status, "pending_review")

    # -- account status isolation --------------------------------------------

    def test_document_decisions_never_change_account_status(self):
        document = self._document(self.profile)
        for url, body in (
            ("approve", {}),
            ("reject", {"reason": "bad"}),
            ("request-replacement", {"reason": "redo"}),
            ("request-info", {"reason": "more info"}),
        ):
            response = self.client.post(
                f"/admin/documents/{document.id}/{url}/", body, format="json"
            )
            self.assertEqual(response.status_code, 200, url)
            self.profile.refresh_from_db()
            self.assertEqual(self.profile.status, "pending", url)

    # -- listing metadata ----------------------------------------------------

    def test_admin_list_exposes_review_metadata(self):
        document = self._document(self.profile, "national_id_front")
        self.client.post(
            f"/admin/documents/{document.id}/request-info/",
            {"reason": "Need the back side too"},
            format="json",
        )
        response = self.client.get(
            f"/admin/documents/driver/{self.profile.id}/"
        )
        self.assertEqual(response.status_code, 200)
        row = next(
            d
            for d in response.data["documents"]
            if d["document_type"] == "national_id_front"
        )
        self.assertEqual(row["status"], "information_requested")
        self.assertEqual(row["display_status"], "information_requested")
        self.assertEqual(row["admin_request_note"], "Need the back side too")
        self.assertTrue(row["is_uploaded"])
        self.assertIn(self.admin.first_name, row["reviewed_by_name"])

    def test_admin_list_keeps_approved_and_rejected_visible(self):
        approved = self._document(self.profile, "license")
        rejected = self._document(self.profile, "insurance")
        self.client.post(f"/admin/documents/{approved.id}/approve/", {}, format="json")
        self.client.post(
            f"/admin/documents/{rejected.id}/reject/",
            {"reason": "expired"},
            format="json",
        )
        response = self.client.get(
            f"/admin/documents/driver/{self.profile.id}/"
        )
        statuses = {
            d["document_type"]: d["status"] for d in response.data["documents"]
        }
        self.assertEqual(statuses["license"], "approved")
        self.assertEqual(statuses["insurance"], "rejected")

    # -- history -------------------------------------------------------------

    def test_history_endpoint_returns_all_decisions(self):
        document = self._document(self.profile)
        self.client.post(f"/admin/documents/{document.id}/reject/",
                         {"reason": "blurry"}, format="json")
        self.client.post(f"/admin/documents/{document.id}/request-replacement/",
                         {"reason": "upload again"}, format="json")
        self.client.post(f"/admin/documents/{document.id}/request-info/",
                         {"reason": "confirm number"}, format="json")
        self.client.post(f"/admin/documents/{document.id}/approve/",
                         {}, format="json")

        response = self.client.get(f"/admin/documents/{document.id}/history/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["document_id"], document.id)
        history = response.data["history"]
        self.assertGreaterEqual(len(history), 4)
        summaries = " | ".join(entry["summary"] for entry in history)
        for expected in ("rejected", "replacement", "information", "approved"):
            self.assertIn(expected, summaries.lower())
        # every entry carries who/when
        for entry in history:
            self.assertTrue(entry["actor"])
            self.assertTrue(entry["created_at"])

    def test_resubmission_preserves_audit_history(self):
        """Reject -> driver re-uploads -> pending_review; rejection stays in log."""
        document = self._document(self.profile)
        self.client.post(
            f"/admin/documents/{document.id}/reject/",
            {"reason": "unreadable"},
            format="json",
        )
        # Simulate the driver-side re-upload path (same service the view uses).
        from taxi.drivers.services.document_service import DocumentService

        DocumentService().upload_document(
            self.profile,
            "license",
            ContentFile(DOC_BYTES, name="license-v2.pdf"),
        )
        document.refresh_from_db()
        self.assertEqual(document.status, "pending_review")
        self.assertTrue(
            AuditLog.objects.filter(
                action="document_approval",
                entity_type="document",
                entity_id=str(document.id),
            ).exists()
        )

    # -- authorization --------------------------------------------------------

    def test_unauthenticated_denied(self):
        self.client.force_authenticate(None)
        document = self._document(self.profile)
        for method, url in (
            ("get", f"/admin/documents/driver/{self.profile.id}/"),
            ("post", f"/admin/documents/{document.id}/approve/"),
            ("post", f"/admin/documents/{document.id}/request-info/"),
            ("get", f"/admin/documents/{document.id}/history/"),
        ):
            response = getattr(self.client, method)(
                url, {}, format="json"
            )
            self.assertEqual(response.status_code, 401, url)

    def test_non_staff_denied(self):
        self.client.force_authenticate(self._user("rider", user_type="rider"))
        document = self._document(self.profile)
        response = self.client.post(
            f"/admin/documents/{document.id}/approve/", {}, format="json"
        )
        self.assertEqual(response.status_code, 403)


class CourierDocumentReviewControlsTests(_DocumentFixtureMixin, APITestCase):
    """Courier admin path: /deliveries/admin/couriers/<profile_id>/documents/"""

    @classmethod
    def setUpClass(cls):
        cls._media_root = tempfile.mkdtemp(prefix="courier-doc-tests-")
        cls._media_override = override_settings(MEDIA_ROOT=cls._media_root)
        cls._media_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls._media_override.disable()
        shutil.rmtree(cls._media_root, ignore_errors=True)

    def setUp(self):
        self.admin = self._admin()
        self.profile = self._profile(status="pending_review")
        # A DriverProfile only appears in the courier queryset once it has
        # delivery settings — this mirrors real courier registration.
        self.settings = DriverDeliverySettings.objects.create(
            driver=self.profile.user,
            delivery_mode_enabled=True,
            delivery_vehicle_type="motorcycle",
        )
        self.client.force_authenticate(self.admin)

    def _url(self, document, action=""):
        base = (
            f"/deliveries/admin/couriers/{self.profile.id}"
            f"/documents/{document.id}/"
        )
        return f"{base}{action}/" if action else base

    def test_courier_document_approve(self):
        document = self._document(self.profile, "national_id")
        response = self.client.post(self._url(document, "approve"), {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        document.refresh_from_db()
        self.assertEqual(document.status, "approved")
        self.assertTrue(response.data["account_status_unchanged"])

    def test_courier_document_reject(self):
        document = self._document(self.profile, "license")
        response = self.client.post(
            self._url(document, "reject"),
            {"reason": "License photo unreadable"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        document.refresh_from_db()
        self.assertEqual(document.status, "rejected")
        self.assertEqual(document.rejection_reason, "License photo unreadable")

    def test_courier_document_reject_requires_reason(self):
        document = self._document(self.profile, "license")
        response = self.client.post(
            self._url(document, "reject"), {}, format="json"
        )
        self.assertEqual(response.status_code, 400)

    def test_courier_document_request_replacement(self):
        document = self._document(self.profile, "insurance")
        response = self.client.post(
            self._url(document, "request-replacement"),
            {"reason": "Insurance expired"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        document.refresh_from_db()
        self.assertEqual(document.status, "replacement_required")

    def test_courier_document_request_info(self):
        document = self._document(self.profile, "vignette")
        response = self.client.post(
            self._url(document, "request-info"),
            {"note": "Confirm the vignette period"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        document.refresh_from_db()
        self.assertEqual(document.status, "information_requested")
        self.assertEqual(document.admin_request_note, "Confirm the vignette period")
        self.assertTrue(response.data["account_status_unchanged"])

    def test_courier_document_request_info_requires_note(self):
        document = self._document(self.profile, "vignette")
        response = self.client.post(
            self._url(document, "request-info"), {}, format="json"
        )
        self.assertEqual(response.status_code, 400)

    def test_courier_decisions_never_change_account_status(self):
        document = self._document(self.profile, "carte_grise")
        self.client.post(self._url(document, "approve"), {}, format="json")
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.status, "pending_review")

    def test_courier_document_file_streams_to_admin(self):
        document = self._document(self.profile, "national_id_front")
        response = self.client.get(self._url(document))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"].split(";")[0], "application/pdf")
        self.assertIn("inline", response.get("Content-Disposition", ""))
        content = b"".join(response.streaming_content)
        self.assertEqual(content, DOC_BYTES)

    def test_courier_document_download_attachment(self):
        document = self._document(self.profile, "national_id_back")
        response = self.client.get(self._url(document) + "?download=1")
        self.assertEqual(response.status_code, 200)
        disposition = response.get("Content-Disposition", "")
        self.assertIn("attachment", disposition)
        self.assertIn(
            f"courier-{self.profile.id}-national_id_back", disposition
        )

    def test_courier_document_file_requires_authentication(self):
        document = self._document(self.profile, "license")
        self.client.force_authenticate(None)
        response = self.client.get(self._url(document))
        self.assertEqual(response.status_code, 401)

    def test_courier_document_actions_require_admin(self):
        document = self._document(self.profile, "license")
        self.client.force_authenticate(self._user("rider", user_type="rider"))
        for method, url in (
            ("get", self._url(document)),
            ("post", self._url(document, "approve")),
            ("post", self._url(document, "request-info")),
        ):
            response = getattr(self.client, method)(url, {}, format="json")
            self.assertEqual(response.status_code, 403, url)

    def test_courier_audit_entries_visible_in_history_endpoint(self):
        """Courier decisions log under entity_type='courier' — the shared
        history endpoint must still find them via details.document_id."""
        document = self._document(self.profile, "license")
        self.client.post(
            self._url(document, "reject"),
            {"reason": "blurry"},
            format="json",
        )
        response = self.client.get(f"/admin/documents/{document.id}/history/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            any("rejected" in entry["summary"].lower()
                for entry in response.data["history"]),
            response.data["history"],
        )

    def test_document_on_other_driver_not_accessible(self):
        other = self._profile()
        DriverDeliverySettings.objects.create(driver=other.user)
        document = self._document(other, "license")
        # courier queryset accepts the doc's own driver id, not self.profile.id
        response = self.client.get(
            f"/deliveries/admin/couriers/{self.profile.id}"
            f"/documents/{document.id}/"
        )
        self.assertEqual(response.status_code, 404)
