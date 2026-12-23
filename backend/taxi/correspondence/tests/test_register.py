from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework.test import APIClient

from correspondence.models import (
    CompanyIdentitySettings,
    CorrespondenceDocument,
    DocumentEmployeeLink,
    DocumentStatus,
)
from correspondence.register import (
    REGISTER_CATEGORIES,
    register_categories_payload,
    resolve_register_category,
)
from employees.models import StaffEmployee

User = get_user_model()


def _user(email, group):
    user = User.objects.create_user(email, password="x", is_staff=True)
    grp, _ = Group.objects.get_or_create(name=group)
    user.groups.add(grp)
    return user


class RegisterMappingTests(TestCase):
    def test_nineteen_categories_trilingual(self):
        self.assertEqual(len(REGISTER_CATEGORIES), 19)
        for _key, labels in REGISTER_CATEGORIES:
            self.assertTrue(labels["en"])
            self.assertTrue(labels["fr"])
            self.assertTrue(labels["ar"])

    def test_catalog_pairs_map_to_register_categories(self):
        self.assertEqual(resolve_register_category("hr", "recrutement"), "recruitment")
        self.assertEqual(
            resolve_register_category("hr", "contrats_nominations"), "contracts"
        )
        self.assertEqual(
            resolve_register_category("hr", "promotions_mutations"),
            "promotions_mutations",
        )
        self.assertEqual(
            resolve_register_category("hr", "remuneration_attestations"), "payroll"
        )
        self.assertEqual(
            resolve_register_category("governance", "nominations_delegations"),
            "nominations",
        )
        self.assertEqual(
            resolve_register_category("governance", "decisions_dg"),
            "direction_generale",
        )
        self.assertEqual(
            resolve_register_category("finance", "attestations_bancaires"),
            "banking_finance",
        )
        self.assertEqual(
            resolve_register_category("archives", "bordereaux_transmission"),
            "archives",
        )
        # Fallback by category for unknown subcategories / custom templates.
        self.assertEqual(resolve_register_category("hr", "custom_x"), "general_admin")
        self.assertEqual(resolve_register_category("unknown", ""), "")


class RegisterApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.ceo = _user("ceo-reg@test.local", "CEO")
        self.hr = _user("hr-reg@test.local", "HR Manager")
        self.hr_staff = _user("hrs-reg@test.local", "HR Staff")
        self.outsider = User.objects.create_user(
            "out-reg@test.local", password="x", is_staff=True
        )
        from employees.services.number_service import create_staff_employee

        self.employee = create_staff_employee(
            full_name="Mama Soumare",
            department="Direction Générale",
            job_title="Conseillère spéciale",
        )

    def _configure_identity(self):
        import io

        from employees.models import IdCardOfficialSettings
        from employees.services import ceo_signature_storage
        from PIL import Image

        CompanyIdentitySettings.objects.update_or_create(
            pk=1,
            defaults={"nif": "TEST-NIF-0001", "registration_number": "TEST-RC-0001"},
        )
        buf = io.BytesIO()
        Image.new("RGBA", (16, 8), (0, 0, 0, 255)).save(buf, "PNG")
        key = ceo_signature_storage.save_ceo_signature(buf.getvalue())
        IdCardOfficialSettings.objects.update_or_create(
            pk=1, defaults={"ceo_signature_key": key}
        )

    def _create_document(self, payload=None, user=None):
        self.client.force_authenticate(user or self.hr)
        base = {
            "category": "hr",
            "template_key": "attendance_attestation",
            "subject": "Attestation de travail",
            "recipient_name": "Ministry",
            "body": "Body",
            "language": "fr",
        }
        base.update(payload or {})
        response = self.client.post("/correspondence/documents/", base, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["id"]

    def _issue(self, pk):
        self._configure_identity()
        # Submit + approve + issue all as CEO so confidential documents (hidden
        # from the HR tier) follow the same workflow path.
        self.client.force_authenticate(self.ceo)
        submitted = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "pending_approval"},
            format="json",
        )
        self.assertEqual(submitted.status_code, 200, submitted.data)
        approved = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(approved.status_code, 200, approved.data)
        issued = self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "issued"},
            format="json",
        )
        self.assertEqual(issued.status_code, 200, issued.data)
        return issued

    def test_document_auto_classifies_into_register(self):
        pk = self._create_document()
        doc = CorrespondenceDocument.objects.get(pk=pk)
        self.assertEqual(doc.register_category, "attestations")

    def test_issued_letter_links_to_existing_employee_record(self):
        pk = self._create_document(
            {
                "recipient_name": self.employee.full_name,
                "recipient_kind": "employee",
                "recipient_record_id": str(self.employee.pk),
            }
        )
        self._issue(pk)
        link = DocumentEmployeeLink.objects.get(
            document_id=pk, employee=self.employee
        )
        self.assertIsNotNone(link)

        # The employee's administrative record exposes the document.
        self.client.force_authenticate(self.hr_staff)
        response = self.client.get(
            f"/correspondence/employees/{self.employee.employee_number}/documents/"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["employee"]["full_name"], "Mama Soumare")
        self.assertEqual(len(response.data["documents"]), 1)
        self.assertEqual(
            response.data["documents"][0]["linked_employees"][0]["employee_number"],
            self.employee.employee_number,
        )

    def test_unissued_letter_does_not_link(self):
        pk = self._create_document(
            {
                "recipient_name": self.employee.full_name,
                "recipient_kind": "employee",
                "recipient_record_id": str(self.employee.pk),
            }
        )
        self.assertFalse(DocumentEmployeeLink.objects.filter(document_id=pk).exists())

    def test_register_meta_editable_on_issued_document(self):
        pk = self._create_document()
        self._issue(pk)

        # Letter content stays locked…
        self.client.force_authenticate(self.ceo)
        locked = self.client.patch(
            f"/correspondence/documents/{pk}/", {"subject": "Changed"}, format="json"
        )
        self.assertEqual(locked.status_code, 409)

        # …but the register classification can still be corrected.
        meta = self.client.patch(
            f"/correspondence/documents/{pk}/register/",
            {"register_category": "payroll", "effective_on": "2027-01-15"},
            format="json",
        )
        self.assertEqual(meta.status_code, 200)
        doc = CorrespondenceDocument.objects.get(pk=pk)
        self.assertEqual(doc.register_category, "payroll")
        self.assertEqual(str(doc.effective_on), "2027-01-15")

    def test_register_meta_rejects_unknown_category(self):
        pk = self._create_document()
        self.client.force_authenticate(self.hr)
        response = self.client.patch(
            f"/correspondence/documents/{pk}/register/",
            {"register_category": "not_a_category"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_manual_link_and_unlink(self):
        pk = self._create_document()
        self.client.force_authenticate(self.hr)
        linked = self.client.post(
            f"/correspondence/documents/{pk}/employees/",
            {"employee_number": self.employee.employee_number},
            format="json",
        )
        self.assertIn(linked.status_code, (200, 201))
        self.assertTrue(
            DocumentEmployeeLink.objects.filter(
                document_id=pk, employee=self.employee
            ).exists()
        )
        unlinked = self.client.delete(
            f"/correspondence/documents/{pk}/employees/?employee_number={self.employee.employee_number}"
        )
        self.assertEqual(unlinked.status_code, 204)

    def test_register_categories_endpoint_counts_and_flags(self):
        self._create_document()
        self.client.force_authenticate(self.hr)
        response = self.client.get("/correspondence/register/categories/?language=fr")
        self.assertEqual(response.status_code, 200)
        cats = {row["key"]: row for row in response.data["categories"]}
        self.assertEqual(len(cats), 19)
        self.assertEqual(cats["attestations"]["count"], 1)
        self.assertTrue(cats["banking_finance"]["restricted"])
        self.assertEqual(cats["nominations"]["label"], "Nominations et affectations")

    def test_register_filters(self):
        pk = self._create_document(
            {
                "recipient_name": self.employee.full_name,
                "recipient_kind": "employee",
                "recipient_record_id": str(self.employee.pk),
                "register_category": "nominations",
            }
        )
        self._issue(pk)
        doc = CorrespondenceDocument.objects.get(pk=pk)
        doc.effective_on = "2027-01-15"
        doc.save(update_fields=["effective_on"])

        self.client.force_authenticate(self.hr)
        by_category = self.client.get(
            "/correspondence/documents/?register_category=nominations"
        )
        self.assertEqual(len(by_category.data), 1)
        by_employee = self.client.get(
            f"/correspondence/documents/?employee={self.employee.employee_number}"
        )
        self.assertEqual(len(by_employee.data), 1)
        by_reference = self.client.get(
            f"/correspondence/documents/?reference={doc.reference[:12]}"
        )
        self.assertEqual(len(by_reference.data), 1)
        by_effective = self.client.get(
            "/correspondence/documents/?effective_from=2027-01-01&effective_to=2027-01-31"
        )
        self.assertEqual(len(by_effective.data), 1)
        by_effective_miss = self.client.get(
            "/correspondence/documents/?effective_from=2027-02-01"
        )
        self.assertEqual(len(by_effective_miss.data), 0)

    def test_archives_register_includes_archived_status(self):
        pk = self._create_document()
        self._issue(pk)
        self.client.post(
            f"/correspondence/documents/{pk}/transition/",
            {"status": "archived"},
            format="json",
        )
        self.client.force_authenticate(self.hr)
        response = self.client.get(
            "/correspondence/documents/?register_category=archives"
        )
        self.assertEqual(len(response.data), 1)

    def test_confidential_linked_document_hidden_from_hr(self):
        pk = self._create_document(
            {
                "confidential": True,
                "recipient_name": self.employee.full_name,
                "recipient_kind": "employee",
                "recipient_record_id": str(self.employee.pk),
            }
        )
        self._issue(pk)
        # HR tier cannot see the confidential document, even through the
        # employee's administrative record.
        self.client.force_authenticate(self.hr_staff)
        response = self.client.get(
            f"/correspondence/employees/{self.employee.employee_number}/documents/"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["documents"], [])
        # The CEO tier still sees it.
        self.client.force_authenticate(self.ceo)
        response = self.client.get(
            f"/correspondence/employees/{self.employee.employee_number}/documents/"
        )
        self.assertEqual(len(response.data["documents"]), 1)

    def test_outsider_cannot_use_register_endpoints(self):
        self.client.force_authenticate(self.outsider)
        for url in (
            "/correspondence/register/categories/",
            f"/correspondence/employees/{self.employee.employee_number}/documents/",
        ):
            self.assertEqual(self.client.get(url).status_code, 403)

    def test_employee_number_link_requires_existing_record(self):
        pk = self._create_document()
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            f"/correspondence/documents/{pk}/employees/",
            {"employee_number": "YAM999999XXX"},
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    def test_register_categories_payload_language_fallback(self):
        rows = {r["key"]: r for r in register_categories_payload("ar")}
        self.assertEqual(rows["direction_generale"]["label"], "المديرية العامة")
        rows_en = {r["key"]: r for r in register_categories_payload("en")}
        self.assertEqual(rows_en["payroll"]["label"], "Remuneration and Salary Attestations")
