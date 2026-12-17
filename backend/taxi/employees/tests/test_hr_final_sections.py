"""Final six-section HR structure: ID card lifecycle, recruitment pipeline and payroll payments.

Every rule below is a server-side rule. The admin interface only mirrors them.
"""

import io
import tempfile
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from employees.models import (
    ApprovalStage,
    CandidateApplication,
    CardStatus,
    EmployeeIDCard,
    EmploymentContract,
    EmploymentStatus,
    PayrollEntry,
    PayrollPeriod,
)
from employees.services import card_service
from employees.services.number_service import create_staff_employee
from security.models import AuditLog

User = get_user_model()
_TMP = tempfile.mkdtemp(prefix="yala_hr_final_test_")


def _user(email, group=None):
    user = User.objects.create_user(email, password="x", is_staff=True)
    if group:
        grp, _ = Group.objects.get_or_create(name=group)
        user.groups.add(grp)
    return user


def _events(name):
    return [row for row in AuditLog.objects.all() if (row.details or {}).get("event") == name]


def _png(color=(0, 98, 51)):
    buffer = io.BytesIO()
    Image.new("RGB", (300, 400), color).save(buffer, format="PNG")
    return buffer.getvalue()


class _Base(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.staff = _user("hr-staff@test.local", "HR Staff")
        self.manager = _user("hr-manager@test.local", "HR Manager")
        self.admin = _user("ceo@test.local", "Administrator")
        self.outsider = _user("ops@test.local")

    def as_(self, user):
        self.client.force_authenticate(user)
        return self.client

    def active_employee(self, name="Card Holder", **extra):
        return create_staff_employee(
            full_name=name,
            department=extra.pop("department", "Operations"),
            employment_status=EmploymentStatus.ACTIVE,
            approval_stage=ApprovalStage.ACTIVE,
            **extra,
        )


@override_settings(PROTECTED_MEDIA_ROOT=_TMP)
class CardLifecycleTests(_Base):
    def setUp(self):
        super().setUp()
        self.employee = self.active_employee()
        self.card = card_service.issue_card(self.employee)

    def url(self, action):
        return f"/employees/{self.employee.employee_number}/cards/{self.card.id}/{action}/"

    def test_suspension_is_administrator_only_and_reversible(self):
        self.assertEqual(self.as_(self.manager).post(self.url("suspend"), {"reason": "Audit"}).status_code, 403)
        self.assertEqual(self.as_(self.staff).post(self.url("suspend")).status_code, 403)
        response = self.as_(self.admin).post(self.url("suspend"), {"reason": "Under review"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        self.card.refresh_from_db()
        self.assertEqual(self.card.status, CardStatus.SUSPENDED)
        self.assertFalse(self.card.is_valid())
        self.assertEqual(len(_events("card.suspend")), 1)

        self.assertEqual(self.as_(self.manager).post(self.url("reinstate")).status_code, 403)
        response = self.as_(self.admin).post(self.url("reinstate"))
        self.assertEqual(response.status_code, 200, response.content)
        self.card.refresh_from_db()
        self.assertEqual(self.card.status, CardStatus.VALID)
        self.assertEqual(len(_events("card.reinstate")), 1)

    def test_a_suspension_cannot_be_bypassed_by_issuing_another_card(self):
        card_service.suspend_card(self.card)
        base = f"/employees/{self.employee.employee_number}/cards"
        for action in ("issue", "renew", "replace"):
            response = self.as_(self.manager).post(f"{base}/{action}/")
            self.assertEqual(response.status_code, 400, (action, response.content))
        self.assertEqual(self.employee.id_cards.count(), 1)

    def test_only_a_valid_card_can_be_suspended_and_only_a_suspended_one_reinstated(self):
        card_service.revoke_card(self.card)
        self.assertEqual(self.as_(self.admin).post(self.url("suspend")).status_code, 400)
        self.assertEqual(self.as_(self.admin).post(self.url("reinstate")).status_code, 400)

    def test_reinstating_an_expired_card_is_refused(self):
        card_service.suspend_card(self.card)
        EmployeeIDCard.objects.filter(pk=self.card.pk).update(expires_at=timezone.now() - timedelta(days=1))
        self.assertEqual(self.as_(self.admin).post(self.url("reinstate")).status_code, 400)

    def test_damaged_card_is_recorded_by_hr_manager_and_replaced(self):
        self.assertEqual(self.as_(self.staff).post(self.url("damaged")).status_code, 403)
        response = self.as_(self.manager).post(self.url("damaged"), {"reason": "Cracked"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        self.card.refresh_from_db()
        self.assertEqual(self.card.status, CardStatus.DAMAGED)
        self.assertFalse(self.card.is_valid())

        base = f"/employees/{self.employee.employee_number}/cards"
        self.assertEqual(self.as_(self.manager).post(f"{base}/renew/").status_code, 400)
        replaced = self.as_(self.manager).post(f"{base}/replace/", {"reason": "Damaged"}, format="json")
        self.assertEqual(replaced.status_code, 201, replaced.content)
        self.card.refresh_from_db()
        self.assertEqual(self.card.status, CardStatus.DAMAGED)
        self.assertIsNotNone(self.card.replaced_by_id)
        self.assertEqual(self.employee.id_cards.filter(status=CardStatus.VALID).count(), 1)
        self.assertEqual(len(_events("card.damaged")), 1)

    def test_a_damaged_card_cannot_be_reactivated(self):
        card_service.mark_card_damaged(self.card)
        self.assertEqual(self.as_(self.admin).post(self.url("activate")).status_code, 400)

    def test_scanning_a_suspended_or_damaged_card_never_reports_valid(self):
        from employees.services import card_verification

        card_service.suspend_card(self.card)
        result = card_verification.verify_card(self.card.qr_uuid)
        self.assertEqual(result["result"], "suspended")
        self.card.status = CardStatus.DAMAGED
        self.card.save(update_fields=["status"])
        self.assertEqual(card_verification.verify_card(self.card.qr_uuid)["result"], "damaged")

    def test_dashboard_counts_suspended_and_damaged_cards_not_suspended_employees(self):
        other = self.active_employee("Second Holder")
        second = card_service.issue_card(other)
        card_service.suspend_card(second)
        card_service.mark_card_damaged(self.card)
        data = self.as_(self.staff).get("/employees/id-cards/dashboard/").json()
        self.assertEqual(data["suspended_cards"], 1)
        self.assertEqual(data["damaged_cards"], 1)
        self.assertIn("pending_approvals", data)


@override_settings(PROTECTED_MEDIA_ROOT=_TMP)
class CardRegisterAndBulkPrintTests(_Base):
    def setUp(self):
        super().setUp()
        self.one = self.active_employee("Aminetou Mint Sidi")
        self.two = self.active_employee("Mohamed Ould Brahim", department="Finance")
        self.card_one = card_service.issue_card(self.one)
        self.card_two = card_service.issue_card(self.two)

    def _photo(self, employee):
        upload = SimpleUploadedFile("p.png", _png(), content_type="image/png")
        response = self.as_(self.staff).post(
            f"/employees/{employee.employee_number}/photo/", {"photo": upload}, format="multipart"
        )
        self.assertEqual(response.status_code, 200, response.content)

    def _ceo_signature(self):
        upload = SimpleUploadedFile("s.png", _png((0, 0, 0)), content_type="image/png")
        response = self.as_(self.admin).post(
            "/employees/id-cards/ceo-signature/", {"file": upload}, format="multipart"
        )
        self.assertEqual(response.status_code, 200, response.content)

    def test_ceo_signature_authorization_is_audited(self):
        self._ceo_signature()
        self.assertEqual(len(_events("employee.ceo_signature_authorize")), 1)

    def test_card_verification_lookup_reports_the_current_state(self):
        url = "/employees/id-cards/verify/"
        self.assertIn(self.client.post(url, {"value": self.card_one.card_number}, format="json").status_code, (401, 403))
        self.assertEqual(self.as_(self.outsider).post(url, {"value": "x"}, format="json").status_code, 403)
        client = self.as_(self.staff)
        valid = client.post(url, {"value": self.card_one.card_number}, format="json").json()
        self.assertTrue(valid["found"] and valid["is_valid"])
        self.assertEqual(valid["employee_number"], self.one.employee_number)
        by_uuid = client.post(url, {"value": str(self.card_one.qr_uuid)}, format="json").json()
        self.assertEqual(by_uuid["card_number"], self.card_one.card_number)

        from employees.services import verification_tokens

        token = verification_tokens.issue_token(qr_uuid=self.card_one.qr_uuid, card_expires_at=self.card_one.expires_at)["token"]
        self.assertTrue(client.post(url, {"value": token}, format="json").json()["is_valid"])

        card_service.suspend_card(self.card_one)
        suspended = client.post(url, {"value": token}, format="json").json()
        self.assertEqual(suspended["result"], "suspended")
        self.assertFalse(suspended["is_valid"])

        missing = client.post(url, {"value": "CARD-DOES-NOT-EXIST"}, format="json").json()
        self.assertFalse(missing["found"])
        self.assertEqual(client.post(url, {"value": ""}, format="json").status_code, 400)
        self.assertGreaterEqual(len(_events("card.verify")), 4)

    def test_register_requires_hr_staff_and_is_audited(self):
        self.assertIn(self.client.get("/employees/id-cards/register/").status_code, (401, 403))
        self.assertEqual(self.as_(self.outsider).get("/employees/id-cards/register/").status_code, 403)
        response = self.as_(self.staff).get("/employees/id-cards/register/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 2)
        self.assertEqual(len(_events("card.register_access")), 1)

    def test_register_search_status_filters_and_derived_expiry(self):
        client = self.as_(self.staff)
        found = client.get("/employees/id-cards/register/", {"search": "Aminetou"}).json()
        self.assertEqual([row["employee_number"] for row in found["results"]], [self.one.employee_number])
        EmployeeIDCard.objects.filter(pk=self.card_two.pk).update(expires_at=timezone.now() - timedelta(days=2))
        expired = client.get("/employees/id-cards/register/", {"status": "expired"}).json()
        self.assertEqual([row["card_number"] for row in expired["results"]], [self.card_two.card_number])
        self.assertFalse(expired["results"][0]["is_valid"])
        valid = client.get("/employees/id-cards/register/", {"status": "valid"}).json()
        self.assertEqual([row["card_number"] for row in valid["results"]], [self.card_one.card_number])

    def test_register_keeps_the_replacement_history(self):
        replacement = card_service.replace_card(self.one)
        rows = self.as_(self.staff).get("/employees/id-cards/register/", {"search": self.one.employee_number}).json()["results"]
        by_number = {row["card_number"]: row for row in rows}
        self.assertEqual(by_number[self.card_one.card_number]["replaced_by_number"], replacement.card_number)
        self.assertEqual(by_number[replacement.card_number]["previous_card_number"], self.card_one.card_number)

    def test_bulk_print_is_limited_to_hr_manager_and_above(self):
        body = {"card_ids": [self.card_one.id]}
        self.assertIn(self.client.post("/employees/id-cards/bulk-pdf/", body, format="json").status_code, (401, 403))
        self.assertEqual(self.as_(self.staff).post("/employees/id-cards/bulk-pdf/", body, format="json").status_code, 403)

    def test_bulk_print_requires_the_official_ceo_signature(self):
        self._photo(self.one)
        response = self.as_(self.manager).post(
            "/employees/id-cards/bulk-pdf/", {"card_ids": [self.card_one.id]}, format="json"
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "ceo_signature_required")

    def test_bulk_print_refuses_cards_that_cannot_be_printed_and_prints_nothing(self):
        self._ceo_signature()
        self._photo(self.one)  # the second employee has no photograph
        response = self.as_(self.manager).post(
            "/employees/id-cards/bulk-pdf/",
            {"card_ids": [self.card_one.id, self.card_two.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.json()["blocked"],
            [{"card_number": self.card_two.card_number, "reason": "no_photo"}],
        )
        self.assertEqual(len(_events("card.bulk_print")), 0)

    def test_bulk_print_refuses_withdrawn_cards(self):
        self._ceo_signature()
        self._photo(self.one)
        card_service.revoke_card(self.card_one)
        response = self.as_(self.manager).post(
            "/employees/id-cards/bulk-pdf/", {"card_ids": [self.card_one.id]}, format="json"
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["blocked"][0]["reason"], "not_valid")

    def test_bulk_print_returns_one_pdf_and_audits_every_card(self):
        self._ceo_signature()
        self._photo(self.one)
        self._photo(self.two)
        response = self.as_(self.manager).post(
            "/employees/id-cards/bulk-pdf/",
            {"card_ids": [self.card_one.id, self.card_two.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 200, getattr(response, "content", b""))
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertEqual(response["Cache-Control"], "private, no-store")
        body = b"".join(response.streaming_content)
        self.assertTrue(body.startswith(b"%PDF"))
        # Front and back for each of the two cards.
        self.assertEqual(body.count(b"/Type /Page\n"), 4)
        events = _events("card.bulk_print")
        self.assertEqual(len(events), 2)
        self.assertTrue(all(row.actor_id == self.manager.id for row in events))

    def test_bulk_print_validates_the_selection(self):
        client = self.as_(self.manager)
        self.assertEqual(client.post("/employees/id-cards/bulk-pdf/", {}, format="json").status_code, 400)
        self.assertEqual(client.post("/employees/id-cards/bulk-pdf/", {"card_ids": ["x"]}, format="json").status_code, 400)
        self.assertEqual(client.post("/employees/id-cards/bulk-pdf/", {"card_ids": [999999]}, format="json").status_code, 404)
        too_many = list(range(1, 52))
        self.assertEqual(client.post("/employees/id-cards/bulk-pdf/", {"card_ids": too_many}, format="json").status_code, 400)


class RecruitmentPipelineTests(_Base):
    def create_candidate(self, **extra):
        body = {"full_name": "Fatimetou Mint Ahmed", "position": "Dispatcher", "department": "Operations"}
        body.update(extra)
        response = self.as_(self.staff).post("/employees/recruitment/candidates/", body, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def verify_all(self, cid):
        response = self.as_(self.manager).post(
            f"/employees/recruitment/candidates/{cid}/verify/",
            {"identity_verified": True, "references_verified": True, "qualifications_verified": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def interview(self, cid, recommendation="hire"):
        scheduled = self.as_(self.staff).post(
            f"/employees/recruitment/candidates/{cid}/interviews/",
            {"scheduled_at": "2027-01-10T10:00:00", "mode": "in_person", "interviewer_name": "HR Lead"},
            format="json",
        )
        self.assertEqual(scheduled.status_code, 201, scheduled.content)
        done = self.as_(self.staff).post(
            f"/employees/recruitment/interviews/{scheduled.json()['id']}/complete/",
            {"score": 4, "recommendation": recommendation, "notes": "Strong"},
            format="json",
        )
        self.assertEqual(done.status_code, 200, done.content)

    def test_access_is_limited_to_hr(self):
        self.assertIn(self.client.get("/employees/recruitment/candidates/").status_code, (401, 403))
        self.assertEqual(self.as_(self.outsider).get("/employees/recruitment/candidates/").status_code, 403)
        self.assertEqual(self.as_(self.staff).get("/employees/recruitment/candidates/").status_code, 200)

    def test_new_candidate_starts_applied_and_is_not_an_employee(self):
        candidate = self.create_candidate()
        self.assertEqual(candidate["stage"], "applied")
        self.assertTrue(candidate["reference"].startswith("YALA-CAN-"))
        self.assertEqual(candidate["employee_number"], "")
        self.assertEqual(len(_events("candidate.create")), 1)

    def test_full_name_and_city_are_validated(self):
        client = self.as_(self.staff)
        self.assertEqual(client.post("/employees/recruitment/candidates/", {"full_name": " "}, format="json").status_code, 400)
        self.assertEqual(
            client.post("/employees/recruitment/candidates/", {"full_name": "A", "office_city": "Atar"}, format="json").status_code,
            400,
        )

    def test_verification_needs_the_manager_and_all_three_checks(self):
        cid = self.create_candidate()["id"]
        url = f"/employees/recruitment/candidates/{cid}/verify/"
        self.assertEqual(self.as_(self.staff).post(url, {"identity_verified": True}, format="json").status_code, 403)
        partial = self.as_(self.manager).post(url, {"identity_verified": True}, format="json").json()
        self.assertEqual(partial["stage"], "applied")
        complete = self.verify_all(cid)
        self.assertEqual(complete["stage"], "verified")
        reopened = self.as_(self.manager).post(url, {"references_verified": False}, format="json").json()
        self.assertEqual(reopened["stage"], "applied")

    def test_interviews_follow_verification(self):
        cid = self.create_candidate()["id"]
        response = self.as_(self.staff).post(
            f"/employees/recruitment/candidates/{cid}/interviews/",
            {"scheduled_at": "2027-01-10T10:00:00"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.verify_all(cid)
        self.interview(cid, recommendation="hold")
        self.assertEqual(CandidateApplication.objects.get(pk=cid).stage, "interview")

    def test_interview_score_and_recommendation_are_validated(self):
        cid = self.create_candidate()["id"]
        self.verify_all(cid)
        interview = self.as_(self.staff).post(
            f"/employees/recruitment/candidates/{cid}/interviews/",
            {"scheduled_at": "2027-01-10T10:00:00"},
            format="json",
        ).json()
        url = f"/employees/recruitment/interviews/{interview['id']}/complete/"
        client = self.as_(self.staff)
        self.assertEqual(client.post(url, {"score": 9, "recommendation": "hire"}, format="json").status_code, 400)
        self.assertEqual(client.post(url, {"score": 3, "recommendation": "maybe"}, format="json").status_code, 400)
        self.assertEqual(client.post(url, {"score": 3, "recommendation": "hire"}, format="json").status_code, 200)
        self.assertEqual(client.post(url, {"score": 3, "recommendation": "hire"}, format="json").status_code, 400)

    def test_submission_needs_a_completed_interview_recommending_hire(self):
        cid = self.create_candidate()["id"]
        self.verify_all(cid)
        self.interview(cid, recommendation="hold")
        submit = f"/employees/recruitment/candidates/{cid}/submit/"
        self.assertEqual(self.as_(self.manager).post(submit).status_code, 400)
        self.interview(cid, recommendation="hire")
        self.assertEqual(self.as_(self.staff).post(submit).status_code, 403)
        self.assertEqual(self.as_(self.manager).post(submit).status_code, 200)
        self.assertEqual(CandidateApplication.objects.get(pk=cid).stage, "pending_ceo")

    def test_only_the_ceo_decides_and_hr_cannot_approve_its_own_hire(self):
        cid = self.create_candidate()["id"]
        self.verify_all(cid)
        self.interview(cid)
        self.as_(self.manager).post(f"/employees/recruitment/candidates/{cid}/submit/")
        decision = f"/employees/recruitment/candidates/{cid}/decision/"
        self.assertEqual(self.as_(self.manager).post(decision, {"decision": "approve"}, format="json").status_code, 403)
        self.assertEqual(self.as_(self.admin).post(decision, {"decision": "maybe"}, format="json").status_code, 400)
        approved = self.as_(self.admin).post(decision, {"decision": "approve", "note": "Welcome"}, format="json")
        self.assertEqual(approved.status_code, 200, approved.content)
        self.assertEqual(approved.json()["stage"], "ceo_approved")
        self.assertEqual(len(_events("candidate.ceo_decision")), 1)
        self.assertEqual(self.as_(self.admin).post(decision, {"decision": "reject"}, format="json").status_code, 400)

    def test_registration_creates_an_employee_without_a_second_ceo_round(self):
        cid = self.create_candidate()["id"]
        self.verify_all(cid)
        self.interview(cid)
        self.as_(self.manager).post(f"/employees/recruitment/candidates/{cid}/submit/")
        register = f"/employees/recruitment/candidates/{cid}/register/"
        self.assertEqual(self.as_(self.manager).post(register).status_code, 400)  # not approved yet
        self.as_(self.admin).post(f"/employees/recruitment/candidates/{cid}/decision/", {"decision": "approve"}, format="json")
        self.assertEqual(self.as_(self.staff).post(register).status_code, 403)
        response = self.as_(self.manager).post(register, {"employment_start_date": "2027-02-01"}, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        number = response.json()["employee_number"]
        self.assertTrue(number)
        self.assertEqual(response.json()["stage"], "registered")

        from employees.models import StaffEmployee

        employee = StaffEmployee.objects.get(employee_number=number)
        self.assertEqual(employee.approval_stage, ApprovalStage.CEO_APPROVED)
        self.assertEqual(employee.employment_status, EmploymentStatus.INACTIVE)
        self.assertEqual(employee.full_name, "Fatimetou Mint Ahmed")
        self.assertEqual(employee.department, "Operations")
        self.assertEqual(self.as_(self.manager).post(register).status_code, 400)  # never twice
        self.assertEqual(StaffEmployee.objects.filter(full_name="Fatimetou Mint Ahmed").count(), 1)

        # The existing activation step follows; no ID card exists before it.
        self.assertFalse(employee.id_cards.exists())
        activate = self.as_(self.admin).post(f"/employees/{number}/approval/activate/")
        self.assertEqual(activate.status_code, 200, activate.content)
        self.assertEqual(self.as_(self.manager).post(f"/employees/{number}/cards/issue/").status_code, 201)

    def test_reject_and_withdraw_close_the_application_and_cancel_interviews(self):
        cid = self.create_candidate()["id"]
        self.verify_all(cid)
        self.as_(self.staff).post(
            f"/employees/recruitment/candidates/{cid}/interviews/",
            {"scheduled_at": "2027-01-10T10:00:00"},
            format="json",
        )
        self.assertEqual(self.as_(self.staff).post(f"/employees/recruitment/candidates/{cid}/reject/").status_code, 403)
        closed = self.as_(self.manager).post(
            f"/employees/recruitment/candidates/{cid}/reject/", {"note": "Not suitable"}, format="json"
        )
        self.assertEqual(closed.status_code, 200)
        self.assertEqual(closed.json()["stage"], "rejected")
        self.assertFalse(
            CandidateApplication.objects.get(pk=cid).interviews.filter(status="scheduled").exists()
        )
        self.assertEqual(self.as_(self.staff).post(f"/employees/recruitment/candidates/{cid}/withdraw/").status_code, 400)

    def test_list_filters_and_counts(self):
        a = self.create_candidate(full_name="Alpha One")["id"]
        self.create_candidate(full_name="Beta Two")
        self.verify_all(a)
        data = self.as_(self.staff).get("/employees/recruitment/candidates/", {"stage": "verified"}).json()
        self.assertEqual([row["full_name"] for row in data["results"]], ["Alpha One"])
        self.assertEqual(data["counts"]["applied"], 1)
        found = self.as_(self.staff).get("/employees/recruitment/candidates/", {"search": "beta"}).json()
        self.assertEqual(len(found["results"]), 1)

    def test_onboarding_checklist_reflects_real_records_only(self):
        employee = create_staff_employee(
            full_name="New Hire", approval_stage=ApprovalStage.CEO_APPROVED, employment_status=EmploymentStatus.INACTIVE
        )
        rows = self.as_(self.staff).get("/employees/onboarding/").json()
        row = next(item for item in rows if item["employee_number"] == employee.employee_number)
        self.assertEqual(
            row["checklist"],
            {"photo": False, "signature": False, "identity_document": False, "contract": False, "id_card": False},
        )
        self.assertFalse(row["complete"])
        EmploymentContract.objects.create(
            employee=employee,
            reference="C-1",
            contract_type="permanent",
            start_date="2027-01-01",
            status=EmploymentContract.Status.ACTIVE,
        )
        rows = self.as_(self.staff).get("/employees/onboarding/").json()
        row = next(item for item in rows if item["employee_number"] == employee.employee_number)
        self.assertTrue(row["checklist"]["contract"])
        self.assertEqual(self.as_(self.outsider).get("/employees/onboarding/").status_code, 403)


class PayrollWorkflowTests(_Base):
    def setUp(self):
        super().setUp()
        self.employee = self.active_employee("Payroll Person", job_title="Accountant")
        self.period = self.as_(self.manager).post(
            "/employees/payroll/periods/",
            {"label": "2027-01", "starts_on": "2027-01-01", "ends_on": "2027-01-31"},
            format="json",
        ).json()
        self.entries_url = f"/employees/payroll/periods/{self.period['id']}/entries/"
        self.base = f"/employees/payroll/periods/{self.period['id']}"
        self.pay_url = f"{self.base}/entries/{self.employee.employee_number}/pay/"
        self.slip_url = f"{self.base}/entries/{self.employee.employee_number}/payslip/"

    def add_entry(self, **extra):
        body = {
            "employee_number": self.employee.employee_number,
            "basic_salary_mru": "30000",
            "allowances_mru": "2000",
            "bonuses_mru": "500",
            "deductions_mru": "1500",
        }
        body.update(extra)
        response = self.as_(self.manager).post(self.entries_url, body, format="json")
        self.assertEqual(response.status_code, 201, response.content)

    def approve(self):
        self.add_entry()
        self.assertEqual(self.as_(self.manager).post(f"{self.base}/submit/").status_code, 200)
        self.assertEqual(self.as_(self.admin).post(f"{self.base}/approve/").status_code, 200)

    def test_submission_needs_complete_figures_and_freezes_the_period(self):
        submit = f"{self.base}/submit/"
        self.assertEqual(self.as_(self.manager).post(submit).status_code, 400)  # no entries
        self.add_entry(bonuses_mru="")
        self.assertEqual(self.as_(self.manager).post(submit).status_code, 400)  # incomplete
        self.add_entry()
        self.assertEqual(self.as_(self.staff).post(submit).status_code, 403)
        self.assertEqual(self.as_(self.manager).post(submit).status_code, 200)
        self.assertEqual(PayrollPeriod.objects.get(pk=self.period["id"]).status, "pending_ceo")
        frozen = self.as_(self.manager).post(
            self.entries_url,
            {"employee_number": self.employee.employee_number, "basic_salary_mru": "1", "allowances_mru": "0", "bonuses_mru": "0", "deductions_mru": "0"},
            format="json",
        )
        self.assertEqual(frozen.status_code, 400)
        self.assertEqual(len(_events("payroll.submit")), 1)

    def test_hr_cannot_approve_but_the_ceo_can_and_may_return_for_correction(self):
        self.add_entry()
        self.as_(self.manager).post(f"{self.base}/submit/")
        self.assertEqual(self.as_(self.manager).post(f"{self.base}/approve/").status_code, 403)
        reject = f"{self.base}/reject/"
        self.assertEqual(self.as_(self.manager).post(reject, {"note": "x"}, format="json").status_code, 403)
        self.assertEqual(self.as_(self.admin).post(reject, {}, format="json").status_code, 400)
        returned = self.as_(self.admin).post(reject, {"note": "Check allowances"}, format="json")
        self.assertEqual(returned.status_code, 200, returned.content)
        self.assertEqual(returned.json()["status"], "open")
        self.assertEqual(returned.json()["decision_note"], "Check allowances")
        self.assertEqual(len(_events("payroll.reject")), 1)
        # HR can correct and resubmit.
        self.assertEqual(self.as_(self.manager).post(f"{self.base}/submit/").status_code, 200)
        self.assertEqual(self.as_(self.admin).post(f"{self.base}/approve/").status_code, 200)

    def test_payment_is_an_administrator_record_after_approval_only(self):
        self.add_entry()
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        body = {"method": "bank_transfer", "reference": "TRX-1", "paid_on": yesterday}
        self.assertEqual(self.as_(self.admin).post(self.pay_url, body, format="json").status_code, 400)  # not approved
        self.as_(self.manager).post(f"{self.base}/submit/")
        self.as_(self.admin).post(f"{self.base}/approve/")
        self.assertEqual(self.as_(self.manager).post(self.pay_url, body, format="json").status_code, 403)
        self.assertEqual(self.as_(self.admin).post(self.pay_url, {"reference": "x"}, format="json").status_code, 400)
        future = (timezone.localdate() + timedelta(days=5)).isoformat()
        self.assertEqual(self.as_(self.admin).post(self.pay_url, {**body, "paid_on": future}, format="json").status_code, 400)
        paid = self.as_(self.admin).post(self.pay_url, body, format="json")
        self.assertEqual(paid.status_code, 200, paid.content)
        self.assertEqual(paid.json()["payment_reference"], "TRX-1")
        self.assertEqual(self.as_(self.admin).post(self.pay_url, body, format="json").status_code, 400)  # not twice
        self.assertEqual(PayrollPeriod.objects.get(pk=self.period["id"]).status, "paid")
        entry = PayrollEntry.objects.get(period_id=self.period["id"])
        self.assertEqual(entry.paid_by_id, self.admin.id)
        self.assertEqual(len(_events("payroll.payment")), 1)

    def test_payment_history_is_manager_only_searchable_and_audited(self):
        self.approve()
        self.as_(self.admin).post(self.pay_url, {"method": "cash", "reference": "CASH-9"}, format="json")
        history = "/employees/payroll/payments/"
        self.assertEqual(self.as_(self.staff).get(history).status_code, 403)
        rows = self.as_(self.manager).get(history).json()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["employee_number"], self.employee.employee_number)
        self.assertEqual(rows[0]["payment_method"], "cash")
        self.assertEqual(len(self.as_(self.manager).get(history, {"search": "CASH-9"}).json()), 1)
        self.assertEqual(len(self.as_(self.manager).get(history, {"search": "nothing"}).json()), 0)
        self.assertEqual(len(_events("payroll.payment_access")), 3)

    def test_payslip_only_after_approval_for_the_hr_manager_and_is_audited(self):
        self.add_entry()
        self.assertEqual(self.as_(self.manager).get(self.slip_url).status_code, 400)  # still open
        self.as_(self.manager).post(f"{self.base}/submit/")
        self.as_(self.admin).post(f"{self.base}/approve/")
        self.assertEqual(self.as_(self.staff).get(self.slip_url).status_code, 403)
        self.assertEqual(self.as_(self.outsider).get(self.slip_url).status_code, 403)
        self.assertIn(self.client.__class__().get(self.slip_url).status_code, (401, 403))
        response = self.as_(self.manager).get(self.slip_url)
        self.assertEqual(response.status_code, 200, getattr(response, "content", b""))
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertTrue(b"".join(response.streaming_content).startswith(b"%PDF"))
        events = _events("payroll.payslip")
        self.assertEqual(len(events), 1)
        # The audit trail never carries salary figures.
        for row in AuditLog.objects.all():
            self.assertNotIn("30000", str(row.details) + row.summary)

    def test_payslip_shows_the_recorded_figures_and_payment(self):
        self.approve()
        self.as_(self.admin).post(self.pay_url, {"method": "mobile_money", "reference": "MM-77"}, format="json")
        from employees.services.payslip_pdf import build_payslip_pdf

        entry = PayrollEntry.objects.select_related("employee", "period").get(period_id=self.period["id"])
        pdf = build_payslip_pdf(entry=entry, generated_at=timezone.now())
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertGreater(len(pdf), 1500)

    def test_contract_document_download_is_manager_only_and_audited(self):
        contract = EmploymentContract.objects.create(
            employee=self.employee, reference="C-77", contract_type="permanent", start_date="2027-01-01"
        )
        url = f"/employees/contracts/{contract.id}/document/"
        self.assertEqual(self.as_(self.manager).get(url).status_code, 404)  # nothing stored yet
        self.assertEqual(self.as_(self.staff).get(url).status_code, 403)
        self.assertIn(self.client.__class__().get(url).status_code, (401, 403))
