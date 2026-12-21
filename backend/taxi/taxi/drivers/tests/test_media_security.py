"""Document preview MIME types, disposition, and authenticated media serving."""

import tempfile

from django.contrib.auth.models import Group
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authapp.models import User
from taxi.drivers.models import DriverDocument, DriverProfile
from taxi.media_security import sign_media_path, sniff_document_mime

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 16
PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00"
    b"\x01\x01\x01\x00\x18\xdd\x8d\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)
WEBP = b"RIFF" + b"\x00" * 4 + b"WEBP" + b"\x00" * 8
PDF = b"%PDF-1.4 preview test"


class DocumentMimeSniffTests(TestCase):
    def test_sniffs_supported_formats(self):
        self.assertEqual(sniff_document_mime("a.jpg", JPEG), "image/jpeg")
        self.assertEqual(sniff_document_mime("a.jpeg", JPEG), "image/jpeg")
        self.assertEqual(sniff_document_mime("a.png", PNG), "image/png")
        self.assertEqual(sniff_document_mime("a.webp", WEBP), "image/webp")
        self.assertEqual(sniff_document_mime("a.pdf", PDF), "application/pdf")
        self.assertEqual(sniff_document_mime("no-extension", JPEG), "image/jpeg")


class SecureMediaPreviewTests(TestCase):
    def setUp(self):
        self._media = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.override = override_settings(
            MEDIA_ROOT=self._media.name,
            MEDIA_USE_X_ACCEL_REDIRECT=False,
        )
        self.override.enable()
        self.admin = User.objects.create_user(
            email="media-admin@example.com",
            password="x-Strong-Pass-1",
            first_name="Media",
            last_name="Admin",
            phone_number="+22255000001",
            national_id_number="9900000001",
        )
        self.admin.is_staff = True
        self.admin.is_superuser = True
        self.admin.save(update_fields=["is_staff", "is_superuser"])
        Group.objects.get_or_create(name="CEO")[0].user_set.add(self.admin)
        driver_user = User.objects.create_user(
            email="media-driver@example.com",
            password="x-Strong-Pass-1",
            first_name="Media",
            last_name="Driver",
            phone_number="+22255000002",
            national_id_number="9900000002",
            user_type="driver",
        )
        self.profile = DriverProfile.objects.create(
            user=driver_user,
            status="approved",
            phone_number=driver_user.phone_number,
            vehicle_plate="MD-0001",
            plate_number="MD-0001",
            driver_code="B90001",
            qr_code_uuid="00000000-0000-4000-8000-000000090001",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def tearDown(self):
        self.override.disable()
        self._media.cleanup()

    def _document(self, name, payload):
        return DriverDocument.objects.create(
            driver=self.profile,
            document_type="license",
            file=ContentFile(payload, name=name),
            status="pending_review",
        )

    def test_admin_file_endpoint_returns_preview_mime_types(self):
        cases = (
            ("license.jpg", JPEG, "image/jpeg"),
            ("license.png", PNG, "image/png"),
            ("license.webp", WEBP, "image/webp"),
            ("license.pdf", PDF, "application/pdf"),
        )
        for name, payload, mime in cases:
            document = self._document(name, payload)
            response = self.client.get(f"/admin/documents/{document.id}/file/")
            self.assertEqual(response.status_code, 200, name)
            self.assertEqual(response["Content-Type"].split(";")[0], mime)
            self.assertIn("inline", response.get("Content-Disposition", ""))
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertEqual(b"".join(response.streaming_content), payload)
            response.close()
            self.assertEqual(document.status, "pending_review")

    def test_admin_file_download_uses_attachment(self):
        document = self._document("license.pdf", PDF)
        response = self.client.get(f"/admin/documents/{document.id}/file/?download=1")
        self.assertEqual(response.status_code, 200)
        self.assertIn("attachment", response.get("Content-Disposition", ""))
        self.assertEqual(response["Content-Type"].split(";")[0], "application/pdf")
        response.close()

    def test_signed_media_preview_is_not_served_as_html(self):
        document = self._document("license.jpg", JPEG)
        signed = sign_media_path(document.file.name)
        response = self.client.get(f"/media/{document.file.name}?{signed}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"].split(";")[0], "image/jpeg")
        self.assertNotIn("text/html", response["Content-Type"])
        self.assertEqual(b"".join(response.streaming_content), JPEG)
        response.close()

    def test_unauthenticated_media_is_rejected(self):
        document = self._document("license.jpg", JPEG)
        anonymous = APIClient()
        response = anonymous.get(f"/media/{document.file.name}")
        self.assertEqual(response.status_code, 401)

    def test_x_accel_response_keeps_document_mime_type(self):
        document = self._document("license.png", PNG)
        signed = sign_media_path(document.file.name)
        with override_settings(MEDIA_USE_X_ACCEL_REDIRECT=True):
            response = self.client.get(f"/media/{document.file.name}?{signed}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"].split(";")[0], "image/png")
        self.assertTrue(response["X-Accel-Redirect"].startswith("/protected-media/"))
        self.assertEqual(response.content, b"")
