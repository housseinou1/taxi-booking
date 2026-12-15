"""HR approval, cards, contracts, documents, departments, and payroll."""

from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework.test import APIClient

from employees.models import ApprovalStage, CardStatus, EmploymentStatus, PayrollEntry
from employees.services.card_service import issue_card, mark_card_lost, revoke_card
from employees.services.number_service import create_staff_employee

User = get_user_model()


def _group(user, name):
    group, _ = Group.objects.get_or_create(name=name)
    user.groups.add(group)
    return user


class HrReleaseTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.hr = _group(User.objects.create_user("hr-rel@test.local", password="x", is_staff=True), "HR Manager")
        self.admin = _group(User.objects.create_user("ceo-rel@test.local", password="x", is_staff=True), "Administrator")
        self.recorded = create_staff_employee(
            full_name="Recorded Employee",
            employment_status=EmploymentStatus.ACTIVE,
        )

    def dashboard(self):
        self.client.force_authenticate(self.hr)
        return self.client.get("/employees/id-cards/dashboard/").json()

    def test_missing_card_is_not_pending_ceo_approval(self):
        data = self.dashboard()
        self.assertEqual(data["pending_ceo_approval"], 0)
        self.assertGreaterEqual(data["employees_without_active_card"], 1)
        self.assertEqual(self.recorded.approval_stage, ApprovalStage.RECORDED)

    def test_workflow_keeps_card_issue_separate(self):
        self.client.force_authenticate(self.hr)
        created = self.client.post("/employees/", {"full_name": "New Hire"}, format="json")
        self.assertEqual(created.status_code, 201, created.content)
        number = created.json()["employee_number"]
        self.assertEqual(created.json()["approval_stage"], "pending_hr")
        self.assertEqual(created.json()["employment_status"], "inactive")
        self.assertEqual(self.dashboard()["pending_ceo_approval"], 0)

        verified = self.client.post(f"/employees/{number}/approval/hr-verify/")
        self.assertEqual(verified.status_code, 200, verified.content)
        self.assertEqual(self.dashboard()["pending_ceo_approval"], 1)

        denied = self.client.post(f"/employees/{number}/approval/ceo/")
        self.assertEqual(denied.status_code, 403)

        self.client.force_authenticate(self.admin)
        approved = self.client.post(f"/employees/{number}/approval/ceo/")
        self.assertEqual(approved.json()["approval_stage"], "ceo_approved")
        blocked = self.client.post(f"/employees/{number}/cards/issue/")
        self.assertEqual(blocked.status_code, 400)

        activated = self.client.post(f"/employees/{number}/approval/activate/")
        self.assertEqual(activated.json()["employment_status"], "active")
        self.client.force_authenticate(self.hr)
        issued = self.client.post(f"/employees/{number}/cards/issue/")
        self.assertEqual(issued.status_code, 201, issued.content)

    def test_lost_and_revoked_stay_distinct(self):
        active = issue_card(self.recorded)
        mark_card_lost(active)
        other = create_staff_employee(full_name="Second", employment_status=EmploymentStatus.ACTIVE)
        revoked = issue_card(other)
        revoke_card(revoked)
        data = self.dashboard()
        self.assertEqual(data["lost_cards"], 1)
        self.assertEqual(data["revoked_cards"], 1)
        active.refresh_from_db()
        revoked.refresh_from_db()
        self.assertEqual(active.status, CardStatus.LOST)
        self.assertEqual(revoked.status, CardStatus.REVOKED)

    def test_contract_is_not_signed_automatically(self):
        self.client.force_authenticate(self.hr)
        response = self.client.post(
            "/employees/contracts/",
            {
                "employee_number": self.recorded.employee_number,
                "reference": "CTR-001",
                "contract_type": "permanent",
                "start_date": "2026-01-01",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["status"], "draft")
        self.assertIsNone(response.json()["approved_at"])

    def test_payroll_uses_only_entered_amounts(self):
        self.client.force_authenticate(self.hr)
        period = self.client.post(
            "/employees/payroll/periods/",
            {"label": "2026-01", "starts_on": "2026-01-01", "ends_on": "2026-01-31"},
            format="json",
        )
        self.assertEqual(period.status_code, 201, period.content)
        period_id = period.json()["id"]
        blank = self.client.post(
            f"/employees/payroll/periods/{period_id}/entries/",
            {"employee_number": self.recorded.employee_number},
            format="json",
        )
        self.assertIsNone(blank.json()["net_salary_mru"])
        filled = self.client.post(
            f"/employees/payroll/periods/{period_id}/entries/",
            {
                "employee_number": self.recorded.employee_number,
                "basic_salary_mru": "1000.00",
                "allowances_mru": "100.00",
                "bonuses_mru": "50.00",
                "deductions_mru": "25.00",
            },
            format="json",
        )
        self.assertEqual(Decimal(filled.json()["gross_salary_mru"]), Decimal("1150.00"))
        self.assertEqual(Decimal(filled.json()["net_salary_mru"]), Decimal("1125.00"))
        self.client.force_authenticate(self.admin)
        approved = self.client.post(f"/employees/payroll/periods/{period_id}/approve/")
        self.assertEqual(approved.status_code, 200, approved.content)
        self.assertFalse(approved.json()["payment_sent"])
        self.assertEqual(approved.json()["status"], "ceo_approved")
        self.assertEqual(PayrollEntry.objects.get().net_salary_mru, Decimal("1125.00"))

    def test_documents_require_hr_and_departments_do_not_appoint_directors(self):
        self.assertIn(self.client.get("/employees/documents/").status_code, (401, 403))
        self.client.force_authenticate(self.hr)
        created = self.client.post(
            "/employees/departments/",
            {"name": "Finance", "city": "Nouakchott"},
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.content)
        self.assertEqual(created.json()["director_employee_number"], "")
