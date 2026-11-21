"""CV & Resume Builder — CEO policy tests.

Workflow: upload -> template -> free preview -> pay 150 MRU -> download.
Covers extraction, paywall (402), webhook-only entitlement, duplicate-charge
prevention, free re-downloads, per-CV charging, deletion and ownership scoping.
"""

import hashlib
import hmac
import io
import json
import zipfile
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from academy.models import CVDocument, CVPayment
from academy.services.cv_pdf import generate_cv_pdf
from payments.providers import WebhookVerification
from security.models import AuditLog

User = get_user_model()


def _sign(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def _pdf_bytes(lines) -> bytes:
    """Minimal valid PDF readable by pypdf with extractable text."""
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    y = 800
    for line in lines:
        c.drawString(60, y, line)
        y -= 16
    c.save()
    return buf.getvalue()


def _docx_bytes(lines) -> bytes:
    """Minimal DOCX (zip with word/document.xml)."""
    body = "".join(
        f'<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:r><w:t>{line}</w:t></w:r></w:p>'
        for line in lines
    )
    xml = (
        '<?xml version="1.0"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


SAMPLE = ["Ahmed Fall", "ahmed@example.com", "+222 46 00 00 00", "Experience",
          "Driver at YALA 2021-2024", "Education", "Bac Nouakchott 2020"]


class CVBuilderTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(email="cvuser@test.local", password="pw-12345")
        self.other = User.objects.create_user(email="cvother@test.local", password="pw-12345")
        self.client.force_authenticate(self.user)

    def _upload(self, fmt="pdf", user=None):
        if user:
            self.client.force_authenticate(user)
        content = _pdf_bytes(SAMPLE) if fmt == "pdf" else _docx_bytes(SAMPLE)
        upload = SimpleUploadedFile(f"cv.{fmt}", content, content_type="application/octet-stream")
        resp = self.client.post("/academy/cv/upload/", {"file": upload}, format="multipart")
        if user:
            self.client.force_authenticate(self.user)
        return resp

    def _pay_webhook(self, payment, amount=None, status_="completed"):
        body = json.dumps(
            {
                "payment_reference": payment.payment_reference,
                "status": status_,
                "amount": str(amount if amount is not None else payment.price_mru),
                "provider_reference": "MOCK-CV-TX",
            }
        ).encode()
        return self.client.post(
            "/academy/cv/payments/bankily/callback/",
            body,
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE=_sign("test-webhook-secret", body),
        )

    # ── upload & extraction ──

    def test_upload_pdf_extracts_sections(self):
        resp = self._upload("pdf")
        self.assertEqual(resp.status_code, 201)
        cv = CVDocument.objects.get(user=self.user)
        self.assertEqual(cv.file_format, "pdf")
        self.assertIn("ahmed@example.com", cv.extracted_data["emails"])
        self.assertTrue(cv.extracted_data["name"])
        self.assertTrue(cv.extracted_data["sections"].get("experience"))

    def test_upload_docx_extracts_text(self):
        resp = self._upload("docx")
        self.assertEqual(resp.status_code, 201)
        cv = CVDocument.objects.get(user=self.user)
        self.assertIn("ahmed@example.com", cv.extracted_data["emails"])

    def test_upload_rejects_bad_extension(self):
        upload = SimpleUploadedFile("cv.txt", b"not a cv", content_type="text/plain")
        resp = self.client.post("/academy/cv/upload/", {"file": upload}, format="multipart")
        self.assertEqual(resp.status_code, 400)

    def test_upload_requires_auth(self):
        self.client.force_authenticate(None)
        upload = SimpleUploadedFile("cv.pdf", _pdf_bytes(SAMPLE))
        resp = self.client.post("/academy/cv/upload/", {"file": upload}, format="multipart")
        self.assertEqual(resp.status_code, 401)

    # ── preview / paywall ──

    def test_preview_is_free(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        resp = self.client.get(f"/academy/cv/{cv.id}/preview/")
        self.assertEqual(resp.status_code, 200)
        body = b"".join(resp.streaming_content)
        self.assertTrue(body.startswith(b"%PDF"))

    def test_download_blocked_402_until_payment(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        resp = self.client.get(f"/academy/cv/{cv.id}/download/")
        self.assertEqual(resp.status_code, 402)
        self.assertEqual(resp.data["code"], "payment_required")

    # ── payment ──

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_pay_creates_150_pending_and_is_idempotent(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        r1 = self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r1.data["amount"], "150.00")
        r2 = self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "sedad"}, format="json")
        self.assertEqual(r2.status_code, 200)  # same pending re-used, no duplicate charge
        self.assertEqual(CVPayment.objects.filter(cv=cv).count(), 1)
        cv.refresh_from_db()
        self.assertNotEqual(cv.status, "paid")  # no entitlement without webhook

    def test_pay_rejects_unknown_provider(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        resp = self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "paypal"}, format="json")
        self.assertEqual(resp.status_code, 400)

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_verified_webhook_unlocks_download_and_redownload_free(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        payment = CVPayment.objects.get(cv=cv)
        self.assertEqual(self._pay_webhook(payment).status_code, 200)
        cv.refresh_from_db()
        self.assertEqual(cv.status, "paid")
        for _ in range(2):  # re-downloads never re-charge
            resp = self.client.get(f"/academy/cv/{cv.id}/download/")
            self.assertEqual(resp.status_code, 200)
            self.assertTrue(b"".join(resp.streaming_content).startswith(b"%PDF"))
        # paying again is refused
        again = self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        self.assertEqual(again.status_code, 400)
        self.assertEqual(again.data["code"], "already_paid")

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_webhook_bad_signature_rejected(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        payment = CVPayment.objects.get(cv=cv)
        body = json.dumps({"payment_reference": payment.payment_reference, "status": "completed", "amount": "150.00"}).encode()
        resp = self.client.post(
            "/academy/cv/payments/bankily/callback/",
            body,
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE="deadbeef",
        )
        self.assertEqual(resp.status_code, 403)
        payment.refresh_from_db()
        self.assertEqual(payment.status, "pending_payment")

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_webhook_amount_mismatch_rejected(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        payment = CVPayment.objects.get(cv=cv)
        resp = self._pay_webhook(payment, amount=Decimal("1.00"))
        self.assertEqual(resp.status_code, 400)
        cv.refresh_from_db()
        self.assertNotEqual(cv.status, "paid")

    # ── per-CV charging / ownership / deletion ──

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_new_cv_requires_new_payment(self):
        self._upload()
        self._upload()
        cvs = list(CVDocument.objects.filter(user=self.user).order_by("id"))
        self.client.post(f"/academy/cv/{cvs[0].id}/pay/", {"provider": "bankily"}, format="json")
        self._pay_webhook(CVPayment.objects.get(cv=cvs[0]))
        # second CV still paywalled
        resp = self.client.get(f"/academy/cv/{cvs[1].id}/download/")
        self.assertEqual(resp.status_code, 402)

    def test_owner_scoping(self):
        self._upload(user=self.other)
        cv = CVDocument.objects.get(user=self.other)
        for url in (
            f"/academy/cv/{cv.id}/",
            f"/academy/cv/{cv.id}/preview/",
            f"/academy/cv/{cv.id}/download/",
        ):
            self.assertEqual(self.client.get(url).status_code, 404)

    def test_delete_removes_record_and_file(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        path = cv.original_file.name
        storage = cv.original_file.storage
        resp = self.client.delete(f"/academy/cv/{cv.id}/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(CVDocument.objects.filter(pk=cv.pk).exists())
        self.assertFalse(storage.exists(path))

    def test_patch_template_and_language(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        resp = self.client.patch(f"/academy/cv/{cv.id}/", {"template": "executive", "language": "ar"}, format="json")
        self.assertEqual(resp.status_code, 200)
        cv.refresh_from_db()
        self.assertEqual((cv.template, cv.language), ("executive", "ar"))
        bad = self.client.patch(f"/academy/cv/{cv.id}/", {"template": "hack"}, format="json")
        self.assertEqual(bad.status_code, 400)

    def test_list_only_own_cvs(self):
        self._upload()
        self._upload(user=self.other)
        resp = self.client.get("/academy/cv/mine/")
        self.assertEqual(len(resp.data["cvs"]), 1)

    def test_upload_is_private_and_audited(self):
        from django.conf import settings
        from pathlib import Path

        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        stored = Path(cv.original_file.path).resolve()
        self.assertTrue(stored.is_relative_to(Path(settings.PROTECTED_MEDIA_ROOT).resolve()))
        self.assertFalse(stored.is_relative_to(Path(settings.MEDIA_ROOT).resolve()))
        with self.assertRaises(ValueError):
            cv.original_file.url
        self.assertNotEqual(stored.name, "cv.pdf")
        self.assertTrue(
            AuditLog.objects.filter(
                action="document_generated", entity_type="cv_document", entity_id=str(cv.id)
            ).exists()
        )

    def test_preview_is_audited(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.get(f"/academy/cv/{cv.id}/preview/")
        self.assertTrue(
            AuditLog.objects.filter(entity_id=str(cv.id), summary__startswith="CV preview").exists()
        )

    def test_patch_cannot_mark_paid(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        resp = self.client.patch(f"/academy/cv/{cv.id}/", {"status": "paid"}, format="json")
        self.assertEqual(resp.status_code, 200)
        cv.refresh_from_db()
        self.assertEqual(cv.status, "uploaded")
        blocked = self.client.get(f"/academy/cv/{cv.id}/download/")
        self.assertEqual(blocked.status_code, 402)

    def test_upload_rejects_fake_pdf_bytes(self):
        upload = SimpleUploadedFile("cv.pdf", b"not-a-pdf", content_type="application/pdf")
        resp = self.client.post("/academy/cv/upload/", {"file": upload}, format="multipart")
        self.assertEqual(resp.status_code, 400)
        self.assertFalse(CVDocument.objects.filter(user=self.user).exists())

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_webhook_without_amount_does_not_unlock(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        payment = CVPayment.objects.get(cv=cv)
        body = json.dumps(
            {"payment_reference": payment.payment_reference, "status": "completed", "provider_reference": "TX-1"}
        ).encode()
        resp = self.client.post(
            "/academy/cv/payments/bankily/callback/",
            body,
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE=_sign("test-webhook-secret", body),
        )
        self.assertEqual(resp.status_code, 400)
        cv.refresh_from_db()
        self.assertNotEqual(cv.status, "paid")

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret", SEDAD_WEBHOOK_SECRET="test-webhook-secret")
    def test_webhook_provider_mismatch_rejected(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "sedad"}, format="json")
        payment = CVPayment.objects.get(cv=cv)
        resp = self._pay_webhook(payment)
        self.assertEqual(resp.status_code, 400)
        cv.refresh_from_db()
        self.assertNotEqual(cv.status, "paid")

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_provider_reference_cannot_unlock_a_second_cv(self):
        self._upload()
        self._upload()
        cvs = list(CVDocument.objects.filter(user=self.user).order_by("id"))
        for cv in cvs:
            self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        first, second = [CVPayment.objects.get(cv=cv) for cv in cvs]
        self.assertEqual(self._pay_webhook(first).status_code, 200)
        reused = self._pay_webhook(second)
        self.assertEqual(reused.status_code, 409)
        second.cv.refresh_from_db()
        self.assertNotEqual(second.cv.status, "paid")

    def test_live_confirmation_blocked_until_ceo_flag(self):
        self._upload()
        cv = CVDocument.objects.get(user=self.user)
        self.client.post(f"/academy/cv/{cv.id}/pay/", {"provider": "bankily"}, format="json")
        payment = CVPayment.objects.get(cv=cv)
        verification = WebhookVerification(
            provider="bankily",
            verified=True,
            mode="live",
            event={
                "payment_reference": payment.payment_reference,
                "status": "completed",
                "amount": "150.00",
                "provider_reference": "LIVE-1",
            },
        )
        with self.settings(CV_PAYMENTS_LIVE=False):
            with self._patch_webhook(verification) as resp:
                self.assertEqual(resp.status_code, 403)
        cv.refresh_from_db()
        self.assertNotEqual(cv.status, "paid")

    def test_arabic_template_embeds_rtl_font(self):
        pdf = generate_cv_pdf(
            {
                "name": "أحمد فال",
                "emails": ["ahmed@example.com"],
                "phones": ["+222 46 00 00 00"],
                "sections": {"experience": ["سائق في يالا"]},
            },
            template="modern",
            language="ar",
            watermark=True,
        )
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertIn("NotoNaskhArabic".encode(), pdf)

    def _patch_webhook(self, verification):
        from unittest.mock import patch

        class _Response:
            def __enter__(self_inner):
                self_inner._patcher = patch(
                    "payments.provider_security.verify_webhook", return_value=verification
                )
                self_inner._patcher.start()
                body = b"{}"
                self_inner.response = self.client.post(
                    "/academy/cv/payments/bankily/callback/",
                    body,
                    content_type="application/json",
                    HTTP_X_YALA_SIGNATURE="ignored",
                )
                return self_inner.response

            def __exit__(self_inner, *args):
                self_inner._patcher.stop()

        return _Response()
