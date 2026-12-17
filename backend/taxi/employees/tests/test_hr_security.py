"""HR confidentiality: contracts, personnel documents, payroll, and their audit trail."""

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from employees.models import EmployeeDocument, EmploymentStatus
from employees.services.number_service import create_staff_employee
from security.models import AuditLog

User = get_user_model()


def _user(email, group=None):
    user = User.objects.create_user(email, password="x", is_staff=True)
    if group:
        grp, _ = Group.objects.get_or_create(name=group)
        user.groups.add(grp)
    return user


def _events(name):
    return [row for row in AuditLog.objects.all() if (row.details or {}).get("event") == name]


class HrConfidentialityTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.staff = _user("hr-staff@test.local", "HR Staff")
        self.manager = _user("hr-manager@test.local", "HR Manager")
        self.admin = _user("ceo@test.local", "Administrator")
        self.outsider = _user("ops@test.local")
        self.employee = create_staff_employee(
            full_name="Confidential Person",
            employment_status=EmploymentStatus.ACTIVE,
        )

    def test_hr_staff_cannot_read_confidential_registers(self):
        self.client.force_authenticate(self.staff)
        for path in ("/employees/contracts/", "/employees/documents/", "/employees/payroll/periods/"):
            self.assertEqual(self.client.get(path).status_code, 403, path)

    def test_outsiders_and_anonymous_are_rejected(self):
        for path in ("/employees/contracts/", "/employees/documents/", "/employees/payroll/periods/"):
            self.assertIn(self.client.get(path).status_code, (401, 403), path)
        self.client.force_authenticate(self.outsider)
        for path in ("/employees/contracts/", "/employees/documents/", "/employees/payroll/periods/"):
            self.assertEqual(self.client.get(path).status_code, 403, path)

    def test_manager_reads_are_audited(self):
        self.client.force_authenticate(self.manager)
        self.assertEqual(self.client.get("/employees/contracts/").status_code, 200)
        self.assertEqual(self.client.get("/employees/payroll/periods/").status_code, 200)
        self.assertEqual(len(_events("contract.access")), 1)
        self.assertEqual(len(_events("payroll.access")), 1)

    def test_payroll_period_creation_is_audited_and_sends_no_payment(self):
        self.client.force_authenticate(self.manager)
        response = self.client.post(
            "/employees/payroll/periods/",
            {"label": "2026-02", "starts_on": "2026-02-01", "ends_on": "2026-02-28"},
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertFalse(response.json()["payment_sent"])
        self.assertEqual(len(_events("payroll.period_create")), 1)

    def test_payroll_audit_never_stores_salary_figures(self):
        self.client.force_authenticate(self.manager)
        period = self.client.post(
            "/employees/payroll/periods/",
            {"label": "2026-03", "starts_on": "2026-03-01", "ends_on": "2026-03-31"},
            format="json",
        ).json()
        self.client.post(
            f"/employees/payroll/periods/{period['id']}/entries/",
            {
                "employee_number": self.employee.employee_number,
                "basic_salary_mru": "9999.00",
                "allowances_mru": "0",
                "bonuses_mru": "0",
                "deductions_mru": "0",
            },
            format="json",
        )
        for row in AuditLog.objects.all():
            self.assertNotIn("9999", str(row.details) + row.summary)

    def test_payroll_approval_is_limited_to_administrators(self):
        self.client.force_authenticate(self.manager)
        period = self.client.post(
            "/employees/payroll/periods/",
            {"label": "2026-04", "starts_on": "2026-04-01", "ends_on": "2026-04-30"},
            format="json",
        ).json()
        denied = self.client.post(f"/employees/payroll/periods/{period['id']}/approve/")
        self.assertEqual(denied.status_code, 403)

    def test_contract_approval_needs_administrator_and_uploaded_document(self):
        self.client.force_authenticate(self.manager)
        created = self.client.post(
            "/employees/contracts/",
            {
                "employee_number": self.employee.employee_number,
                "reference": "CTR-SEC-1",
                "contract_type": "fixed_term",
                "start_date": "2026-01-01",
                "end_date": "2026-12-31",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.content)
        contract_id = created.json()["id"]
        self.assertEqual(self.client.post(f"/employees/contracts/{contract_id}/approve/").status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(f"/employees/contracts/{contract_id}/approve/").status_code, 400)

    def test_document_verification_and_protected_file_access(self):
        self.client.force_authenticate(self.manager)
        upload = SimpleUploadedFile("id.pdf", b"%PDF-1.4 test", content_type="application/pdf")
        with override_settings(MEDIA_ROOT=self._tmp()):
            created = self.client.post(
                "/employees/documents/",
                {
                    "employee_number": self.employee.employee_number,
                    "category": "identity",
                    "title": "National ID",
                    "document": upload,
                },
                format="multipart",
            )
            self.assertEqual(created.status_code, 201, created.content)
            doc_id = created.json()["id"]
            self.assertEqual(created.json()["verification_status"], "unverified")

            self.assertEqual(
                self.client.post(f"/employees/documents/{doc_id}/verify/", {"status": "bogus"}, format="json").status_code,
                400,
            )
            ok = self.client.post(f"/employees/documents/{doc_id}/verify/", {"status": "verified"}, format="json")
            self.assertEqual(ok.status_code, 200, ok.content)
            self.assertEqual(ok.json()["verification_status"], "verified")
            self.assertEqual(len(_events("document.verify")), 1)

            self.client.force_authenticate(self.staff)
            self.assertEqual(self.client.post(f"/employees/documents/{doc_id}/verify/", {"status": "verified"}, format="json").status_code, 403)
            self.assertEqual(self.client.get(f"/employees/documents/{doc_id}/file/").status_code, 403)

    def test_cannot_verify_a_document_without_a_file(self):
        document = EmployeeDocument.objects.create(
            employee=self.employee, category="employment", title="Letter"
        )
        self.client.force_authenticate(self.manager)
        response = self.client.post(f"/employees/documents/{document.id}/verify/", {"status": "verified"}, format="json")
        self.assertEqual(response.status_code, 400)

    def _tmp(self):
        import tempfile

        directory = tempfile.mkdtemp()
        self.addCleanup(__import__("shutil").rmtree, directory, True)
        return directory


class HrLeaveAndPipelineTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.staff = _user("leave-staff@test.local", "HR Staff")
        self.manager = _user("leave-manager@test.local", "HR Manager")
        self.employee = create_staff_employee(
            full_name="Leave Person", employment_status=EmploymentStatus.ACTIVE
        )

    def _request_leave(self):
        self.client.force_authenticate(self.manager)
        created = self.client.post(
            "/employees/attendance/leave/",
            {
                "employee_number": self.employee.employee_number,
                "leave_type": "annual",
                "start_date": "2026-05-04",
                "end_date": "2026-05-08",
                "status": "pending",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.content)
        self.assertEqual(created.json()["status"], "pending")
        return created.json()["id"]

    def test_pending_leave_is_decided_by_hr_manager_and_audited(self):
        leave_id = self._request_leave()
        self.client.force_authenticate(self.staff)
        denied = self.client.post(f"/employees/attendance/leave/{leave_id}/approve/")
        self.assertEqual(denied.status_code, 403)
        self.client.force_authenticate(self.manager)
        approved = self.client.post(f"/employees/attendance/leave/{leave_id}/approve/")
        self.assertEqual(approved.status_code, 200, approved.content)
        self.assertEqual(approved.json()["status"], "approved")
        self.assertEqual(len(_events("employee.leave_decision")), 1)
        again = self.client.post(f"/employees/attendance/leave/{leave_id}/reject/")
        self.assertEqual(again.status_code, 400)

    def test_unknown_leave_decision_is_rejected(self):
        leave_id = self._request_leave()
        self.assertEqual(self.client.post(f"/employees/attendance/leave/{leave_id}/maybe/").status_code, 400)
        self.assertEqual(self.client.post("/employees/attendance/leave/99999/approve/").status_code, 404)

    def test_recruitment_filters_by_approval_stage_and_dashboard_pipeline(self):
        self.client.force_authenticate(self.manager)
        created = self.client.post("/employees/", {"full_name": "Applicant One"}, format="json")
        self.assertEqual(created.status_code, 201, created.content)
        pending = self.client.get("/employees/", {"approval_stage": "pending_hr"}).json()
        names = [row["full_name"] for row in pending["results"]]
        self.assertEqual(names, ["Applicant One"])
        pipeline = self.client.get("/employees/id-cards/dashboard/").json()["hiring_pipeline"]
        self.assertEqual(pipeline["pending_hr"], 1)
        self.assertEqual(pipeline["pending_ceo"], 0)
