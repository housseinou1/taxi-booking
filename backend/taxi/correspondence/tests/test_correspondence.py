from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from correspondence.catalog import TEMPLATES
from correspondence.identity import identity_for_language, letterhead_identifier_line
from correspondence.models import CompanyIdentitySettings, CorrespondenceDocument, DocumentStatus
from correspondence.services.reference import allocate_reference, format_reference
from correspondence.services.render import render_pdf, render_word
from security.models import AuditLog

User = get_user_model()


def _user(email, group):
    user = User.objects.create_user(email, password="x", is_staff=True)
    grp, _ = Group.objects.get_or_create(name=group)
    user.groups.add(grp)
    return user


class CorrespondenceWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.ceo = _user("ceo-corr@test.local", "CEO")
        self.hr = _user("hr-corr@test.local", "HR Manager")
        self.outsider = User.objects.create_user("out-corr@test.local", password="x", is_staff=True)
        self.admin = _user("admin-corr@test.local", "Administrator")

    def _stage_signature(self):
        # Issuance requires the official signature artwork to exist — stage one.
        import io

        from employees.models import IdCardOfficialSettings
        from employees.services import ceo_signature_storage
        from PIL import Image

        buf = io.BytesIO()
        Image.new("RGBA", (16, 8), (0, 0, 0, 255)).save(buf, "PNG")
        key = ceo_signature_storage.save_ceo_signature(buf.getvalue())
        IdCardOfficialSettings.objects.update_or_create(
            pk=1, defaults={"ceo_signature_key": key}
        )

    def _configure_identity(self):
        CompanyIdentitySettings.objects.update_or_create(
            pk=1,
            defaults={"nif": "TEST-NIF-0001", "registration_number": "TEST-RC-0001"},
        )
        self._stage_signature()

    def test_reference_format_and_uniqueness(self):
        first = allocate_reference("hr")
        second = allocate_reference("hr")
        self.assertEqual(first[:12], format_reference("HR", int(first.split("-")[2]), 1)[:12])
        self.assertNotEqual(first, second)
        self.assertTrue(first.startswith("YALA-HR-"))
        self.assertEqual(len({first, second}), 2)

    def test_french_is_default_and_subject_follows_document_language(self):
        self.client.force_authenticate(self.hr)
        # No explicit language/subject → French is the default and the French
        # template subject is used — never an English fallback.
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "finance",
                "template_key": "bank_account_opening",
                "recipient_name": "BIM Bank",
                "body": "Contenu",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["language"], "fr")
        self.assertEqual(created.data["subject"], "Demande d'ouverture de compte professionnel")
        self.assertTrue(created.data["greeting"].startswith("Madame"))
        # Explicit Arabic → Arabic subject and content.
        arabic = self.client.post(
            "/correspondence/documents/",
            {
                "category": "finance",
                "template_key": "bank_account_opening",
                "language": "ar",
                "recipient_name": "بنك",
                "body": "نص",
            },
            format="json",
        )
        self.assertEqual(arabic.data["language"], "ar")
        self.assertEqual(arabic.data["subject"], "طلب فتح حساب مصرفي للأعمال")

    def test_approval_auto_cleans_bracket_instructions(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "invitation_letter",
                "subject": "Invitation",
                "recipient_name": "Ministry",
                "body": "Programme: [Add any programme details, dress code or confirmation instructions.]",
            },
            format="json",
        )
        pk = created.data["id"]
        self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": "pending_approval"}, format="json")
        approved = self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": "approved"}, format="json")
        self.assertEqual(approved.status_code, 200)
        self.assertNotIn("[", approved.data["body"])
        self.assertIn("Programme:", approved.data["body"])

    def test_approval_blocked_when_body_only_instructions(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "invitation_letter",
                "subject": "Invitation",
                "recipient_name": "Ministry",
                "body": "[Add any programme details, dress code or confirmation instructions.]",
            },
            format="json",
        )
        pk = created.data["id"]
        self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": "pending_approval"}, format="json")
        blocked = self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": "approved"}, format="json")
        self.assertEqual(blocked.status_code, 409)

    def test_catalog_categories_are_translated(self):
        self.client.force_authenticate(self.hr)
        fr = self.client.get("/correspondence/catalog/?language=fr")
        labels = {row["key"]: row["label"] for row in fr.data["categories"]}
        self.assertEqual(labels["finance"], "Administration bancaire et financière")
        ar = self.client.get("/correspondence/catalog/?language=ar")
        labels = {row["key"]: row["label"] for row in ar.data["categories"]}
        self.assertEqual(labels["finance"], "الإدارة المصرفية والمالية")

    def test_catalog_includes_required_templates(self):
        keys = {item["key"] for item in TEMPLATES}
        self.assertIn("official_administrative_letter", keys)
        self.assertIn("employment_certificate", keys)
        self.assertIn("bank_account_opening", keys)
        self.assertIn("letter_to_ministries", keys)
        self.assertIn("city_manager_appointment", keys)
        self.assertGreaterEqual(len(TEMPLATES), 200)
        required = {item["key"] for item in TEMPLATES if item["requires_company_identifiers"]}
        self.assertIn("bank_account_opening", required)
        self.assertIn("tax_correspondence", required)
        self.assertNotIn("internal_memorandum", required)
        missing = [
            item["key"]
            for item in TEMPLATES
            if any(not item[field].get(lang) for field in ("names", "subjects", "bodies") for lang in ("en", "fr", "ar"))
        ]
        self.assertEqual(missing, [])
        from correspondence.catalog import SUBCATEGORY_LABELS

        ungrouped = [
            item["key"]
            for item in TEMPLATES
            if item["subcategory"] not in SUBCATEGORY_LABELS.get(item["category"], {})
        ]
        self.assertEqual(ungrouped, [])

    def test_outsider_cannot_list_documents(self):
        self.client.force_authenticate(self.outsider)
        response = self.client.get("/correspondence/documents/")
        self.assertEqual(response.status_code, 403)

    def test_create_writes_audit_within_existing_audit_columns(self):
        self.client.force_authenticate(self.hr)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "Audit letter",
                "recipient_name": "Ministry",
                "body": "Body",
                "language": "en",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        log = AuditLog.objects.filter(details__event="correspondence.create").latest("created_at")
        self.assertEqual(log.action, "admin_action")
        self.assertEqual(log.entity_type, "document")
        self.assertLessEqual(len(log.action), 30)
        self.assertLessEqual(len(log.entity_type), 20)

    def test_create_submit_approve_sign_issue_and_lock(self):
        self.client.force_authenticate(self.hr)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "Test letter",
                "recipient_name": "Ministry",
                "body": "Body",
                "language": "en",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        pk = created.data["id"]
        self.assertTrue(created.data["reference"].startswith("YALA-ADM-"))
        self.assertFalse(created.data["signature_applied"])
        self.assertFalse(created.data["stamp_applied"])

        submitted = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "pending_approval"},
            format="json",
        )
        self.assertEqual(submitted.status_code, 200)

        denied = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

        self.client.force_authenticate(self.ceo)
        approved = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(approved.status_code, 200)
        self.assertTrue(approved.data["stamp_applied"])
        self.assertFalse(approved.data["signature_applied"])
        signed = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "signed"},
            format="json",
        )
        self.assertEqual(signed.status_code, 200)
        self.assertTrue(signed.data["signature_applied"])
        self.assertTrue(signed.data["stamp_applied"])
        blocked = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "issued"},
            format="json",
        )
        self.assertEqual(blocked.status_code, 409)
        self._configure_identity()
        issued = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "issued"},
            format="json",
        )
        self.assertEqual(issued.status_code, 200)

        locked = self.client.patch(
            f"/correspondence/documents/{pk}/",
            {"subject": "Changed"},
            format="json",
        )
        self.assertEqual(locked.status_code, 409)

        pdf = self.client.get(f"/correspondence/documents/{pk}/pdf/")
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf["Content-Type"], "application/pdf")

        word = self.client.get(f"/correspondence/documents/{pk}/word/")
        self.assertEqual(word.status_code, 200)

        token = CorrespondenceDocument.objects.get(pk=pk).verification_token
        verify = self.client.get(f"/correspondence/verify/{token}/")
        self.assertEqual(verify.status_code, 200)
        self.assertTrue(verify.data["authentic"])
        self.assertNotIn("body", verify.data)

    def test_approved_document_issues_directly_with_automatic_signature(self):
        self.client.force_authenticate(self.hr)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "Direct issuance",
                "recipient_name": "Ministry of Finance",
                "body": "Body text.",
                "language": "fr",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        pk = created.data["id"]
        self.client.post(
            f"/correspondence/documents/{pk}/transition/", {"status": "pending_approval"}, format="json"
        )
        self._configure_identity()
        self.client.force_authenticate(self.ceo)
        approved = self.client.post(
            f"/correspondence/documents/{pk}/transition/", {"status": "approved"}, format="json"
        )
        self.assertEqual(approved.status_code, 200)
        self.assertTrue(approved.data["stamp_applied"])
        self.assertFalse(approved.data["signature_applied"])
        # No separate signing step: issuance applies the signature automatically.
        issued = self.client.post(
            f"/correspondence/documents/{pk}/transition/", {"status": "issued"}, format="json"
        )
        self.assertEqual(issued.status_code, 200)
        self.assertTrue(issued.data["signature_applied"])
        self.assertTrue(issued.data["stamp_applied"])
        self.assertEqual(issued.data["status"], "issued")

    def test_delete_allowed_for_draft_pending_but_not_official(self):
        self.client.force_authenticate(self.ceo)
        payload = {
            "category": "administration",
            "template_key": "official_administrative_letter",
            "subject": "Delete me",
            "recipient_name": "Ministry",
            "body": "Body",
        }
        draft = self.client.post("/correspondence/documents/", payload, format="json")
        self.assertEqual(self.client.delete(f"/correspondence/documents/{draft.data['id']}/").status_code, 204)
        self.assertFalse(CorrespondenceDocument.objects.filter(pk=draft.data["id"]).exists())

        pending = self.client.post("/correspondence/documents/", payload, format="json")
        pk = pending.data["id"]
        self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": "pending_approval"}, format="json")
        self.assertEqual(self.client.delete(f"/correspondence/documents/{pk}/").status_code, 204)
        self.assertFalse(CorrespondenceDocument.objects.filter(pk=pk).exists())

        # Cancelled documents are historical records — they must be voided
        # (archived), not permanently deleted.
        cancelled = self.client.post("/correspondence/documents/", payload, format="json")
        pk = cancelled.data["id"]
        self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": "cancelled"}, format="json")
        self.assertEqual(self.client.delete(f"/correspondence/documents/{pk}/").status_code, 409)
        self.assertTrue(CorrespondenceDocument.objects.filter(pk=pk).exists())
        voided = self.client.post(
            f"/correspondence/documents/{pk}/void/",
            {"reason": "Withdrawn in error", "confirm": True},
            format="json",
        )
        self.assertEqual(voided.status_code, 200)
        self.assertTrue(CorrespondenceDocument.objects.get(pk=pk).is_voided)

        self._configure_identity()
        issued = self.client.post("/correspondence/documents/", payload, format="json")
        pk = issued.data["id"]
        for status in ("pending_approval", "approved", "issued"):
            self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": status}, format="json")
        self.assertEqual(self.client.delete(f"/correspondence/documents/{pk}/").status_code, 409)
        self.assertTrue(CorrespondenceDocument.objects.filter(pk=pk).exists())

    def _issue_doc(self, subject="Void me"):
        payload = {
            "category": "administration",
            "template_key": "official_administrative_letter",
            "subject": subject,
            "recipient_name": "Ministry",
            "body": "Body",
        }
        created = self.client.post("/correspondence/documents/", payload, format="json")
        pk = created.data["id"]
        for status in ("pending_approval", "approved", "issued"):
            self.client.post(f"/correspondence/documents/{pk}/transition/", {"status": status}, format="json")
        return pk

    def test_void_requires_reason_confirm_and_ceo(self):
        self.client.force_authenticate(self.ceo)
        self._configure_identity()
        pk = self._issue_doc()
        url = f"/correspondence/documents/{pk}/void/"

        self.assertEqual(self.client.post(url, {}, format="json").status_code, 400)
        self.assertEqual(self.client.post(url, {"reason": "x"}, format="json").status_code, 400)
        self.assertEqual(
            self.client.post(url, {"confirm": True}, format="json").status_code, 400
        )

        # A non-CEO editor cannot invalidate an official document.
        self.client.force_authenticate(self.hr)
        self.assertEqual(
            self.client.post(
                url, {"reason": "mistake", "confirm": True}, format="json"
            ).status_code,
            403,
        )
        doc = CorrespondenceDocument.objects.get(pk=pk)
        self.assertIsNone(doc.voided_at)

    def test_void_issued_document_preserves_record_and_revokes_qr(self):
        self.client.force_authenticate(self.ceo)
        self._configure_identity()
        pk = self._issue_doc()
        doc = CorrespondenceDocument.objects.get(pk=pk)
        token = str(doc.verification_token)

        response = self.client.post(
            f"/correspondence/documents/{pk}/void/",
            {"reason": "Issued in error", "confirm": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        doc.refresh_from_db()
        self.assertIsNotNone(doc.voided_at)
        self.assertEqual(doc.voided_by, self.ceo)
        self.assertEqual(doc.void_reason, "Issued in error")
        self.assertEqual(doc.status, DocumentStatus.ISSUED)

        # Removed from the active register but still reachable by the CEO
        # through Archives documentaires with its reason and audit metadata.
        listing = self.client.get("/correspondence/documents/")
        self.assertNotIn(pk, [d["id"] for d in listing.data])
        archives = self.client.get("/correspondence/documents/?register_category=archives")
        rows = [d for d in archives.data if d["id"] == pk]
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["voided"])
        self.assertEqual(rows[0]["void_reason"], "Issued in error")
        detail = self.client.get(f"/correspondence/documents/{pk}/")
        self.assertEqual(detail.status_code, 200)
        self.assertTrue(detail.data["voided"])

        verify = self.client.get(f"/correspondence/verify/{token}/")
        self.assertEqual(verify.status_code, 410)
        self.assertFalse(verify.data["authentic"])

        # A previously issued share link is revoked along with the document.
        share = self.client.post(f"/correspondence/documents/{pk}/share/", {}, format="json")
        self.assertEqual(share.status_code, 404)

    def test_void_rejects_draft_like_statuses(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {"category": "administration", "subject": "Draft", "recipient_name": "X"},
            format="json",
        )
        pk = created.data["id"]
        self.assertEqual(
            self.client.post(
                f"/correspondence/documents/{pk}/void/",
                {"reason": "why", "confirm": True},
                format="json",
            ).status_code,
            409,
        )
        self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "pending_approval"},
            format="json",
        )
        self.assertEqual(
            self.client.post(
                f"/correspondence/documents/{pk}/void/",
                {"reason": "why", "confirm": True},
                format="json",
            ).status_code,
            409,
        )

    def test_voided_document_visible_only_to_approvers_in_archives(self):
        self.client.force_authenticate(self.ceo)
        self._configure_identity()
        pk = self._issue_doc()
        doc = CorrespondenceDocument.objects.get(pk=pk)
        share = self.client.post(f"/correspondence/documents/{pk}/share/", {}, format="json")
        self.assertEqual(share.status_code, 200)
        share_token = doc.share_token or CorrespondenceDocument.objects.get(pk=pk).share_token

        response = self.client.post(
            f"/correspondence/documents/{pk}/void/",
            {"reason": "Issued in error", "confirm": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        # CEO sees the voided document inside Archives documentaires with
        # its removal reason and audit metadata.
        archives = self.client.get("/correspondence/documents/?register_category=archives")
        rows = [d for d in archives.data if d["id"] == pk]
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["voided"])
        self.assertEqual(rows[0]["void_reason"], "Issued in error")
        self.assertIsNotNone(rows[0]["voided_at"])
        self.assertTrue(rows[0]["voided_by_name"])

        # The original content remains downloadable for authorized staff.
        self.assertEqual(self.client.get(f"/correspondence/documents/{pk}/pdf/").status_code, 200)

        # But it is gone from the active register and employee records.
        active = self.client.get("/correspondence/documents/")
        self.assertNotIn(pk, [d["id"] for d in active.data])

        # Non-approver staff cannot see it even in Archives documentaires.
        self.client.force_authenticate(self.hr)
        archives = self.client.get("/correspondence/documents/?register_category=archives")
        self.assertNotIn(pk, [d["id"] for d in archives.data])
        self.assertEqual(self.client.get(f"/correspondence/documents/{pk}/").status_code, 404)

        # Revoked share links no longer serve the document.
        if share_token:
            self.client.force_authenticate(None)
            self.assertEqual(
                self.client.get(f"/correspondence/shared/{share_token}/").status_code, 404
            )

    def test_voided_document_removed_from_employee_record(self):
        self.client.force_authenticate(self.ceo)
        self._configure_identity()
        from employees.models import StaffEmployee

        employee = StaffEmployee.objects.create(
            employee_number="YALA-EMP-000900",
            full_name="Archive Employee",
            department="Direction Générale",
        )
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "Void me",
                "recipient_name": employee.full_name,
                "recipient_kind": "employee",
                "recipient_record_id": str(employee.pk),
                "body": "Body",
            },
            format="json",
        )
        pk = created.data["id"]
        for status in ("pending_approval", "approved", "issued"):
            self.client.post(
                f"/correspondence/documents/{pk}/transition/", {"status": status}, format="json"
            )
        docs = self.client.get(f"/correspondence/employees/{employee.employee_number}/documents/")
        self.assertIn(pk, [d["id"] for d in docs.data["documents"]])

        self.client.post(
            f"/correspondence/documents/{pk}/void/",
            {"reason": "Issued in error", "confirm": True},
            format="json",
        )
        docs = self.client.get(f"/correspondence/employees/{employee.employee_number}/documents/")
        self.assertNotIn(pk, [d["id"] for d in docs.data["documents"]])

    def test_signature_is_not_applied_on_create(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {"category": "finance", "template_key": "bank_account_opening", "subject": "Bank"},
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertFalse(created.data["signature_applied"])
        self.assertEqual(created.data["status"], DocumentStatus.DRAFT)
        self.assertTrue(created.data["reference"].startswith("YALA-FIN-"))

    def test_cancelled_document_keeps_audit_but_is_invalidated(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "To be cancelled",
                "recipient_name": "Ministry",
                "body": "Body",
            },
            format="json",
        )
        pk = created.data["id"]
        for status in ("pending_approval", "approved"):
            response = self.client.post(
                f"/correspondence/documents/{pk}/transition/",
                {"status": status},
                format="json",
            )
            self.assertEqual(response.status_code, 200)
        cancelled = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "cancelled", "reason": "Withdrawn"},
            format="json",
        )
        self.assertEqual(cancelled.status_code, 200)
        document = CorrespondenceDocument.objects.get(pk=pk)
        self.assertTrue(document.stamp_applied)
        pdf = self.client.get(f"/correspondence/documents/{pk}/pdf/")
        self.assertEqual(pdf.status_code, 200)
        from correspondence.services.render import _stamp_visible

        self.assertFalse(_stamp_visible(document))

    def test_public_verify_hides_body_and_confidential_subject(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "Secret subject",
                "recipient_name": "Ministry",
                "body": "Secret body",
                "confidential": True,
            },
            format="json",
        )
        pk = created.data["id"]
        self._configure_identity()
        for status in ("pending_approval", "approved", "signed", "issued"):
            self.client.post(
                f"/correspondence/documents/{pk}/transition/",
                {"status": status},
                format="json",
            )
        token = CorrespondenceDocument.objects.get(pk=pk).verification_token
        self.client.force_authenticate(user=None)
        verify = self.client.get(f"/correspondence/verify/{token}/")
        self.assertEqual(verify.status_code, 200)
        self.assertNotIn("body", verify.data)
        self.assertNotIn("subject", verify.data)

    def test_confidential_documents_are_hidden_from_hr(self):
        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "hr",
                "template_key": "salary_certificate",
                "subject": "Salary",
                "confidential": True,
            },
            format="json",
        )
        pk = created.data["id"]
        self.client.force_authenticate(self.hr)
        listed = self.client.get("/correspondence/documents/")
        ids = [row["id"] for row in listed.data]
        self.assertNotIn(pk, ids)
        hidden = self.client.get(f"/correspondence/documents/{pk}/")
        self.assertEqual(hidden.status_code, 404)

    def test_letterhead_is_preserved_and_numbers_are_not_invented(self):
        identity = identity_for_language("en")
        self.assertEqual(identity["legal_name"], "YALA TECHNOLOGIES – MAURITANIA SUARL")
        self.assertEqual(identity["arabic_name"], "يالا تكنولوجيز – موريتانيا")
        self.assertIn("Sebkha", identity["address"]["en"])
        self.assertEqual(identity["nif"], "")
        self.assertEqual(identity["registration_number"], "")
        self.assertTrue(identity["identity_complete"])
        self.assertEqual(letterhead_identifier_line(identity), "")
        self.assertFalse(identity["show_nif"])
        self.assertFalse(identity["show_registration"])

    def test_only_ceo_can_configure_company_identity(self):
        self.client.force_authenticate(self.hr)
        denied = self.client.put(
            "/correspondence/identity/",
            {"nif": "SHOULD-NOT-SAVE", "registration_number": "NOPE"},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)
        self.client.force_authenticate(self.admin)
        admin_denied = self.client.put(
            "/correspondence/identity/",
            {"nif": "SHOULD-NOT-SAVE", "registration_number": "NOPE"},
            format="json",
        )
        self.assertEqual(admin_denied.status_code, 403)
        self.client.force_authenticate(self.ceo)
        saved = self.client.put(
            "/correspondence/identity/",
            {"nif": "CEO-NIF-100", "registration_number": "CEO-RC-100"},
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["nif"], "CEO-NIF-100")
        self.assertTrue(saved.data["identity_complete"])
        self.assertEqual(saved.data["letterhead_identifiers"], "NIF: CEO-NIF-100 · Registration: CEO-RC-100")
        loaded = self.client.get("/correspondence/identity/")
        self.assertEqual(loaded.data["registration_number"], "CEO-RC-100")

    def test_documents_can_issue_without_identifiers_and_letterhead_hides_them(self):
        identity = identity_for_language("en")
        document = CorrespondenceDocument(
            reference="YALA-ADM-2026-000099",
            category="administration",
            language="en",
            subject="Letterhead check",
            recipient_name="Ministry",
            body="Body",
        )
        pdf = render_pdf(document)
        word = render_word(document)
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertNotIn(b"NIF:", word)
        self.assertNotIn(b"Registration:", word)
        self.assertEqual(identity["letterhead_identifiers"], "")
        arabic = CorrespondenceDocument(
            reference="YALA-ADM-2026-000098",
            category="administration",
            language="ar",
            subject="فحص",
            recipient_name="الوزارة",
            body="نص",
        )
        arabic_pdf = render_pdf(arabic)
        arabic_word = render_word(arabic)
        self.assertTrue(arabic_pdf.startswith(b"%PDF"))
        self.assertIn(b'dir="rtl"', arabic_word)

        self.client.force_authenticate(self.ceo)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "Optional identifiers",
                "recipient_name": "Ministry",
                "body": "Body",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertTrue(created.data["requires_company_identifiers"])
        self.assertFalse(created.data["issuance_blocked"])
        pk = created.data["id"]
        self._stage_signature()
        for status in ("pending_approval", "approved", "issued"):
            response = self.client.post(
                f"/correspondence/documents/{pk}/transition/",
                {"status": status},
                format="json",
            )
            self.assertEqual(response.status_code, 200)
        issued = CorrespondenceDocument.objects.get(pk=pk)
        self.assertEqual(issued.status, DocumentStatus.ISSUED)
        self.assertTrue(issued.stamp_applied)
        self.assertTrue(issued.signature_applied)

        internal = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "internal_memorandum",
                "subject": "Internal note",
                "recipient_name": "Staff",
                "body": "Body",
            },
            format="json",
        )
        self.assertEqual(internal.status_code, 201)
        self.assertFalse(internal.data["requires_company_identifiers"])
        self.assertFalse(internal.data["issuance_blocked"])
        internal_pk = internal.data["id"]
        self._configure_identity()
        for status in ("pending_approval", "approved", "signed", "issued"):
            response = self.client.post(
                f"/correspondence/documents/{internal_pk}/transition/",
                {"status": status},
                format="json",
            )
            self.assertEqual(response.status_code, 200)
        issued = CorrespondenceDocument.objects.get(pk=internal_pk)
        self.assertEqual(issued.status, DocumentStatus.ISSUED)

    def test_manual_recipient_is_not_linked_to_a_registered_record(self):
        self.client.force_authenticate(self.hr)
        created = self.client.post(
            "/correspondence/documents/",
            {
                "category": "administration",
                "template_key": "official_administrative_letter",
                "subject": "External recipient",
                "recipient_name": "Banque Centrale",
                "recipient_kind": "driver",
                "recipient_record_id": "999999",
                "body": "Body",
                "language": "fr",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["recipient_name"], "Banque Centrale")
        self.assertEqual(created.data["recipient_kind"], "")
        self.assertEqual(created.data["recipient_record_id"], "")

    def test_stamp_and_signature_previews_are_private(self):
        self.client.force_authenticate(self.ceo)
        self._configure_identity()
        stamp = self.client.get("/correspondence/stamp/preview/")
        signature = self.client.get("/correspondence/signature/preview/")
        self.assertEqual(stamp.status_code, 200)
        self.assertEqual(signature.status_code, 200)
        self.assertEqual(stamp["Content-Type"], "image/png")
        self.assertEqual(signature["Content-Type"], "image/png")
        self.assertIn("private, no-store", stamp["Cache-Control"])
        self.assertIn("private, no-store", signature["Cache-Control"])
        self.assertIn("inline", stamp["Content-Disposition"])
        self.assertIn("inline", signature["Content-Disposition"])


class CorrespondenceTranslationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.ceo = _user("ceo-tr@test.local", "CEO")
        self.hr = _user("hr-tr@test.local", "HR Manager")
        self.outsider = User.objects.create_user("out-tr@test.local", password="x", is_staff=True)

    def _doc(self, **overrides):
        defaults = dict(
            reference=allocate_reference("hr"),
            category="hr",
            language="ar",
            subject="قرار تعيين",
            recipient_name="Mama Soumare",
            greeting="السيدة المحترمة،",
            body='<p dir="rtl">نحن نكرمكم بخالص التقدير</p>',
            closing="وتفضلوا بقبول فائق الاحترام",
            signatory_title="المؤسس والمدير العام",
            status="draft",
        )
        defaults.update(overrides)
        return CorrespondenceDocument.objects.create(**defaults)

    @patch("correspondence.services.translate.translate_text")
    def test_fields_endpoint_translates_and_preserves_markup(self, engine):
        engine.side_effect = lambda text, source, target: f"<{target}>{text}</{target}>"
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            "/correspondence/translate/",
            {
                "source_language": "ar",
                "target_language": "fr",
                "fields": {
                    "subject": "اختبار",
                    "body": '<p dir="rtl">نص عربي</p>',
                    "greeting": "",
                },
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        fields = response.data["fields"]
        self.assertEqual(fields["subject"], "<fr>اختبار</fr>")
        self.assertIn("<p", fields["body"])
        self.assertIn("<fr>نص عربي</fr>", fields["body"])
        # RTL block markup follows the target language.
        self.assertIn('dir="ltr"', fields["body"])
        self.assertNotIn("greeting", fields)

    @patch("correspondence.services.translate.translate_text")
    def test_protected_spans_survive_translation(self, engine):
        engine.side_effect = lambda text, source, target: text
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            "/correspondence/translate/",
            {
                "source_language": "fr",
                "target_language": "ar",
                "fields": {
                    "subject": "Lettre YALA-HR-2026-000003 pour admin@yalataxi.live le 2026-12-24"
                },
                "protect": ["Mama Soumare"],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        subject = response.data["fields"]["subject"]
        self.assertIn("YALA-HR-2026-000003", subject)
        self.assertIn("admin@yalataxi.live", subject)
        self.assertIn("2026-12-24", subject)

    def test_fields_endpoint_validation_and_permissions(self):
        self.client.force_authenticate(self.hr)
        same = self.client.post(
            "/correspondence/translate/",
            {"source_language": "fr", "target_language": "fr", "fields": {}},
            format="json",
        )
        self.assertEqual(same.status_code, 400)
        bad = self.client.post(
            "/correspondence/translate/",
            {"source_language": "fr", "target_language": "xx", "fields": {}},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)
        self.client.force_authenticate(self.outsider)
        denied = self.client.post(
            "/correspondence/translate/",
            {"source_language": "fr", "target_language": "en", "fields": {"subject": "x"}},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

    @patch("correspondence.services.translate.translate_text")
    def test_translate_issued_document_creates_linked_draft_copy(self, engine):
        engine.side_effect = lambda text, source, target: f"{target}:{text}"
        doc = self._doc(status="issued", signature_applied=True, stamp_applied=True)
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            f"/correspondence/documents/{doc.pk}/translate/",
            {"target_language": "fr"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        data = response.data
        self.assertEqual(data["status"], "draft")
        self.assertEqual(data["language"], "fr")
        self.assertNotEqual(data["reference"], doc.reference)
        self.assertEqual(data["translation_of"]["id"], doc.pk)
        self.assertTrue(data["subject"].startswith("fr:"))
        self.assertFalse(data["signature_applied"])
        self.assertFalse(data["stamp_applied"])
        doc.refresh_from_db()
        self.assertEqual(doc.language, "ar")
        self.assertEqual(doc.status, DocumentStatus.ISSUED)
        self.assertTrue(doc.signature_applied)
        self.assertTrue(
            AuditLog.objects.filter(
                summary__icontains="correspondence.translate"
            ).exists()
            or AuditLog.objects.filter(details__event="correspondence.translate").exists()
        )
        detail = self.client.get(f"/correspondence/documents/{doc.pk}/")
        self.assertEqual(detail.data["translations"][0]["language"], "fr")
        self.assertEqual(detail.data["translations"][0]["status"], "draft")

    @patch("correspondence.services.translate.translate_text")
    def test_translate_document_validation(self, engine):
        doc = self._doc()
        self.client.force_authenticate(self.hr)
        same = self.client.post(
            f"/correspondence/documents/{doc.pk}/translate/",
            {"target_language": "ar"},
            format="json",
        )
        self.assertEqual(same.status_code, 400)
        bad = self.client.post(
            f"/correspondence/documents/{doc.pk}/translate/",
            {"target_language": "xx"},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)
        self.assertFalse(engine.called)

    def test_translate_voided_document_rejected(self):
        voided = self._doc(status="issued", voided_at=timezone.now())
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/correspondence/documents/{voided.pk}/translate/",
            {"target_language": "fr"},
            format="json",
        )
        self.assertEqual(response.status_code, 409)

    @patch("correspondence.services.translate.translate_text")
    def test_translate_service_outage_returns_503(self, engine):
        from correspondence.services.translate import TranslationUnavailable

        engine.side_effect = TranslationUnavailable("engine down")
        doc = self._doc()
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            f"/correspondence/documents/{doc.pk}/translate/",
            {"target_language": "fr"},
            format="json",
        )
        self.assertEqual(response.status_code, 503)

    def test_confidential_documents_never_leave_the_platform(self):
        """Confidential documents must never be sent to an external MT provider."""
        self.client.force_authenticate(self.hr)
        fields_resp = self.client.post(
            "/correspondence/translate/",
            {
                "source_language": "fr",
                "target_language": "ar",
                "confidential": True,
                "fields": {"subject": "x"},
            },
            format="json",
        )
        self.assertEqual(fields_resp.status_code, 403)
        doc = self._doc(confidential=True)
        # Approver-tier users can see confidential documents but the
        # translation endpoint still refuses them.
        self.client.force_authenticate(self.ceo)
        copy_resp = self.client.post(
            f"/correspondence/documents/{doc.pk}/translate/",
            {"target_language": "fr"},
            format="json",
        )
        self.assertEqual(copy_resp.status_code, 403)
        self.assertEqual(CorrespondenceDocument.objects.count(), 1)

    @patch("correspondence.services.translate.translate_text")
    def test_names_amounts_and_identifiers_survive(self, engine):
        """Personal names, financial amounts, NIF/ID numbers and references
        are restored verbatim after translation."""
        engine.side_effect = lambda text, source, target: text
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            "/correspondence/translate/",
            {
                "source_language": "fr",
                "target_language": "ar",
                "fields": {
                    "body": (
                        "Mama Soumare percevra 125 000 MRU par mois, "
                        "NIF 12345678, compte MR1300000123456789012345, "
                        "référence YALA-HR-2026-000003, téléphone +222 22 11 43 73."
                    ),
                },
                "protect": ["Mama Soumare"],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        body = response.data["fields"]["body"]
        for expected in (
            "Mama Soumare",
            "125 000 MRU",
            "12345678",
            "MR1300000123456789012345",
            "YALA-HR-2026-000003",
            "+222 22 11 43 73",
        ):
            self.assertIn(expected, body)

    @patch("correspondence.services.translate.translate_text")
    def test_recipient_name_is_protected_inside_translated_body(self, engine):
        """The stored recipient/signatory names are automatically protected
        inside the body — a name must never be altered by the engine."""
        engine.side_effect = lambda text, source, target: f"{target}:{text}"
        doc = self._doc(body="<p>Nous informons Mama Soumare de sa nomination.</p>", language="fr")
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            f"/correspondence/documents/{doc.pk}/translate/",
            {"target_language": "ar"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertIn("Mama Soumare", response.data["body"])
