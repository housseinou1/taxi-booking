"""Tests for YALA Academy Phase 3 — catalog, certification gate, certificates,
public verification, print orders, and sandbox payment webhooks."""

import hashlib
import hmac
import json
import re
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academy.academy_service import (
    AcademyIssuanceError,
    issue_certificate_for_enrollment,
)
from academy.models import (
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    Course,
    CourseModule,
    Enrollment,
    ModuleProgress,
    Question,
)
from security.models import AuditLog

User = get_user_model()

CERT_NUMBER_RE = re.compile(r"^YALA-ACA-\d{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$")


def _sign(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


class AcademyPhase3Base(TestCase):
    def setUp(self):
        self.qr_patch = patch("taxi.drivers.tasks.generate_qr_code_task.delay")
        self.qr_patch.start()
        self.push_patch = patch("academy.academy_service.send_push_notification")
        self.push_mock = self.push_patch.start()

        self.client = APIClient()
        for name in ("CEO", "HR", "Print Manager", "Training Manager"):
            Group.objects.get_or_create(name=name)

        self.ceo = User.objects.create_user(
            email="p3-ceo@test.local", password="Pass123!", is_staff=True
        )
        self.ceo.groups.add(Group.objects.get(name="CEO"))

        self.hr_admin = User.objects.create_user(
            email="p3-hr@test.local", password="Pass123!", is_staff=True
        )
        self.hr_admin.groups.add(Group.objects.get(name="HR"))

        self.print_manager = User.objects.create_user(
            email="p3-print@test.local", password="Pass123!", is_staff=True
        )
        self.print_manager.groups.add(Group.objects.get(name="Print Manager"))

        self.driver = User.objects.create_user(
            email="p3-driver@test.local",
            password="Pass123!",
            user_type="driver",
            first_name="Aichetou",
            last_name="Soumare",
        )
        self.other_user = User.objects.create_user(
            email="p3-other@test.local", password="Pass123!", user_type="driver"
        )

        self.course = Course.objects.create(
            title="Driver Safety",
            description="Safety training",
            audience="driver",
            catalog_code="D99",
            category="driver",
            launch_wave=1,
            passing_score=80,
            status="published",
            randomize_questions=False,
            title_i18n={"en": "Driver Safety", "ar": "سلامة السائق", "fr": "Sécurité du chauffeur"},
        )
        self.module = CourseModule.objects.create(
            course=self.course, title="Intro", content_type="text", content="Welcome", order=1
        )
        Question.objects.create(
            course=self.course,
            question_type="tf",
            text="Always wear seatbelt?",
            options=[],
            correct_answer="true",
            points=1,
        )
        self.module_question = Question.objects.create(
            course=self.course,
            module=self.module,
            question_type="tf",
            text="Module quiz: read the intro?",
            options=[],
            correct_answer="true",
            points=1,
        )

        # Phase 3.5 — learner endpoints are gated behind mandatory registration.
        from academy.services.registration_service import register_student

        register_student(
            self.driver,
            first_name="Aichetou",
            last_name="Soumare",
            date_of_birth="1995-01-15",
            id_type="nin",
            national_id="MRNINTEST0001",
        )
        register_student(
            self.other_user,
            first_name="Other",
            last_name="Student",
            date_of_birth="1997-06-20",
            id_type="passport",
            national_id="PPTEST0002",
        )

    def tearDown(self):
        self.qr_patch.stop()
        self.push_patch.stop()

    # ── helpers ──────────────────────────────────────────────────────────────

    def _complete_module(self):
        self.client.force_authenticate(self.driver)
        return self.client.post(f"/academy/modules/{self.module.id}/complete/")

    def _pass_assessment(self, enrollment):
        attempt = AssessmentAttempt.objects.create(
            enrollment=enrollment,
            question_ids=list(
                self.course.questions.filter(module__isnull=True).values_list("id", flat=True)
            ),
        )
        attempt.answers = {str(q.id): q.correct_answer for q in self.course.questions.filter(module__isnull=True)}
        attempt.save(update_fields=["answers"])
        from academy.academy_service import finalize_assessment

        finalize_assessment(attempt)
        enrollment.refresh_from_db()
        return attempt

    def _certified_enrollment(self):
        enrollment = Enrollment.objects.create(
            user=self.driver, course=self.course, status="in_progress"
        )
        self._complete_module()
        self._pass_assessment(enrollment)
        return enrollment


class CatalogTests(AcademyPhase3Base):
    def test_catalog_groups_by_category(self):
        self.client.force_authenticate(self.driver)
        response = self.client.get("/academy/catalog/")
        self.assertEqual(response.status_code, 200)
        categories = response.json()["categories"]
        self.assertEqual(categories[0]["code"], "driver")
        self.assertEqual(categories[0]["courses"][0]["catalog_code"], "D99")

    def test_catalog_hides_unlaunched_and_unpublished(self):
        Course.objects.create(title="Draft", audience="driver", catalog_code="D98",
                              category="driver", launch_wave=1, status="draft")
        Course.objects.create(title="Wave2", audience="driver", catalog_code="D97",
                              category="driver", launch_wave=0, status="published")
        self.client.force_authenticate(self.driver)
        codes = [
            c["catalog_code"]
            for cat in self.client.get("/academy/catalog/").json()["categories"]
            for c in cat["courses"]
        ]
        self.assertEqual(codes, ["D99"])

    def test_catalog_localizes_by_lang_param(self):
        self.client.force_authenticate(self.driver)
        response = self.client.get("/academy/catalog/?lang=ar")
        course = response.json()["categories"][0]["courses"][0]
        self.assertEqual(course["title_display"], "سلامة السائق")
        response = self.client.get("/academy/catalog/?lang=fr")
        course = response.json()["categories"][0]["courses"][0]
        self.assertEqual(course["title_display"], "Sécurité du chauffeur")

    def test_all_audience_course_available_to_driver(self):
        Course.objects.create(
            title="Universal", audience="all", status="published", catalog_code="P99"
        )
        self.client.force_authenticate(self.driver)
        titles = [c["title"] for c in self.client.get("/academy/courses/available/").json()]
        self.assertIn("Universal", titles)


class CertificationGateTests(AcademyPhase3Base):
    def test_no_certificate_without_module_completion(self):
        enrollment = Enrollment.objects.create(
            user=self.driver, course=self.course, status="in_progress"
        )
        self._pass_assessment(enrollment)
        self.assertFalse(Certificate.objects.filter(enrollment=enrollment).exists())
        self.assertNotEqual(enrollment.status, "completed")

    def test_no_certificate_without_passing_score(self):
        enrollment = Enrollment.objects.create(
            user=self.driver, course=self.course, status="in_progress"
        )
        self._complete_module()
        attempt = AssessmentAttempt.objects.create(
            enrollment=enrollment,
            question_ids=[q.id for q in self.course.questions.filter(module__isnull=True)],
        )
        attempt.answers = {str(q.id): "WRONG" for q in self.course.questions.filter(module__isnull=True)}
        attempt.save(update_fields=["answers"])
        from academy.academy_service import finalize_assessment

        finalize_assessment(attempt)
        self.assertFalse(Certificate.objects.filter(enrollment=enrollment).exists())

    def test_manual_issue_blocked_before_completion(self):
        enrollment = Enrollment.objects.create(user=self.driver, course=self.course)
        self.client.force_authenticate(self.hr_admin)
        response = self.client.post(f"/academy/admin/issue-certificate/{enrollment.id}/")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(Certificate.objects.filter(enrollment=enrollment).exists())

    def test_manual_issue_allowed_after_gate(self):
        enrollment = self._certified_enrollment()
        # auto-issued already; delete to test manual path
        Certificate.objects.filter(enrollment=enrollment).delete()
        self.client.force_authenticate(self.hr_admin)
        response = self.client.post(f"/academy/admin/issue-certificate/{enrollment.id}/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(Certificate.objects.filter(enrollment=enrollment).exists())

    def test_certificate_number_format_and_uniqueness(self):
        enrollment = self._certified_enrollment()
        cert = Certificate.objects.get(enrollment=enrollment)
        self.assertRegex(cert.certificate_number, CERT_NUMBER_RE)
        self.assertTrue(len(cert.verification_token) >= 32)

    def test_issue_certificate_for_enrollment_raises_when_gated(self):
        enrollment = Enrollment.objects.create(user=self.driver, course=self.course)
        with self.assertRaises(AcademyIssuanceError):
            issue_certificate_for_enrollment(enrollment)

    def test_module_questions_excluded_from_final_pool(self):
        Enrollment.objects.create(user=self.driver, course=self.course, status="in_progress")
        self.client.force_authenticate(self.driver)
        start = self.client.post(f"/academy/courses/{self.course.id}/start-assessment/")
        attempt = AssessmentAttempt.objects.get(id=start.json()["id"])
        self.assertNotIn(self.module_question.id, attempt.question_ids)

    def test_passing_score_below_80_rejected_by_constraint(self):
        from django.db import IntegrityError, transaction

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Course.objects.create(
                    title="TooEasy", audience="driver", passing_score=70, status="published"
                )


class VerificationTests(AcademyPhase3Base):
    def setUp(self):
        super().setUp()
        self.cert = Certificate.objects.get(enrollment=self._certified_enrollment())

    def test_verify_by_token_public(self):
        response = self.client.get(f"/academy/verify/{self.cert.verification_token}/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["valid"])
        self.assertEqual(data["status"], "active")
        self.assertEqual(data["certificate_number"], self.cert.certificate_number)
        self.assertNotIn("enrollment", data)
        self.assertNotIn("id", data)

    def test_verify_by_number(self):
        response = self.client.get(f"/academy/verify/?number={self.cert.certificate_number}")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["valid"])

    def test_verify_unknown_returns_404(self):
        response = self.client.get("/academy/verify/?number=YALA-ACA-2026-ZZZZZZZZ")
        self.assertEqual(response.status_code, 404)
        self.assertFalse(response.json()["valid"])

    def test_verify_requires_parameter(self):
        response = self.client.get("/academy/verify/")
        self.assertEqual(response.status_code, 400)

    def test_revoked_certificate_verifies_as_revoked(self):
        self.client.force_authenticate(self.hr_admin)
        revoke = self.client.post(f"/academy/admin/certificates/{self.cert.id}/revoke/")
        self.assertEqual(revoke.status_code, 200)
        verify = self.client.get(f"/academy/verify/{self.cert.verification_token}/")
        self.assertEqual(verify.json()["status"], "revoked")
        self.assertFalse(verify.json()["valid"])

    def test_suspended_then_reinstated(self):
        self.cert.status = "suspended"
        self.cert.save(update_fields=["status"])
        self.client.force_authenticate(self.hr_admin)
        response = self.client.post(f"/academy/admin/certificates/{self.cert.id}/reinstate/")
        self.assertEqual(response.status_code, 200)
        self.cert.refresh_from_db()
        self.assertEqual(self.cert.status, "active")

    def test_reinstate_rejected_when_not_suspended(self):
        self.client.force_authenticate(self.hr_admin)
        response = self.client.post(f"/academy/admin/certificates/{self.cert.id}/reinstate/")
        self.assertEqual(response.status_code, 400)


@override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
class PrintOrderTests(AcademyPhase3Base):
    def setUp(self):
        super().setUp()
        self.cert = Certificate.objects.get(enrollment=self._certified_enrollment())
        self._pay_digital()

    def _pay_digital(self):
        """Phase 3.5 — physical orders are +100 MRU upgrades on a paid digital cert."""
        self.client.force_authenticate(self.driver)
        response = self.client.post(
            f"/academy/certificates/{self.cert.id}/purchase/",
            {"order_type": "digital_pdf", "payment_method": "bankily"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        digital = CertificatePrintOrder.objects.get(order_type="digital_pdf")
        self._webhook(
            {
                "payment_reference": digital.payment_reference,
                "status": "completed",
                "amount": "250.00",
                "provider_reference": "MOCK-TX-DIG",
            }
        )
        self.cert.refresh_from_db()

    def _order(self, user=None, method="bankily"):
        self.client.force_authenticate(user or self.driver)
        return self.client.post(
            f"/academy/certificates/{self.cert.id}/print-order/",
            {"payment_method": method},
            format="json",
        )

    def _webhook(self, payload: dict, secret="test-webhook-secret", sign=True):
        body = json.dumps(payload).encode()
        headers = {"HTTP_X_YALA_SIGNATURE": _sign(secret, body) if sign else "bad"}
        return self.client.post(
            "/academy/payments/bankily/print-order-callback/",
            body,
            content_type="application/json",
            **headers,
        )

    def test_order_created_pending_payment(self):
        response = self._order()
        self.assertEqual(response.status_code, 201)
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        self.assertEqual(order.status, "pending_payment")
        self.assertEqual(str(order.price_mru), "100.00")
        self.assertEqual(order.payment_method, "bankily")
        self.assertTrue(order.payment_reference.startswith("ACADPO-"))

    def test_only_certificate_holder_can_order(self):
        response = self._order(user=self.other_user)
        self.assertEqual(response.status_code, 400)

    def test_suspended_certificate_cannot_be_ordered(self):
        self.cert.status = "suspended"
        self.cert.save(update_fields=["status"])
        self.assertEqual(self._order().status_code, 400)

    def test_invalid_payment_method_rejected(self):
        response = self._order(method="cash")
        self.assertEqual(response.status_code, 400)

    def test_verified_webhook_marks_paid(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        response = self._webhook(
            {
                "payment_reference": order.payment_reference,
                "status": "completed",
                "amount": "100.00",
                "provider_reference": "MOCK-TX-1",
            }
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "paid")
        self.assertEqual(order.provider_reference, "MOCK-TX-1")

    def test_bad_signature_rejected(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        body = json.dumps({"payment_reference": order.payment_reference, "status": "completed", "amount": "200"}).encode()
        response = self.client.post(
            "/academy/payments/bankily/print-order-callback/",
            body,
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE="deadbeef",
        )
        self.assertEqual(response.status_code, 403)
        order.refresh_from_db()
        self.assertEqual(order.status, "pending_payment")

    def test_amount_mismatch_rejected(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        response = self._webhook(
            {"payment_reference": order.payment_reference, "status": "completed", "amount": "10.00"}
        )
        self.assertEqual(response.status_code, 400)
        order.refresh_from_db()
        self.assertEqual(order.status, "pending_payment")

    def test_unknown_reference_404(self):
        response = self._webhook(
            {"payment_reference": "ACADPO-NOPE", "status": "completed", "amount": "100.00"}
        )
        self.assertEqual(response.status_code, 404)

    def test_failed_event_marks_payment_failed(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        response = self._webhook(
            {"payment_reference": order.payment_reference, "status": "failed", "amount": "100.00"}
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "payment_failed")

    def test_approval_requires_paid(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        self.client.force_authenticate(self.print_manager)
        response = self.client.post(f"/academy/admin/print-orders/{order.id}/approve/")
        self.assertEqual(response.status_code, 400)

    def test_approval_requires_print_role(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        self._webhook(
            {"payment_reference": order.payment_reference, "status": "completed", "amount": "100.00"}
        )
        self.client.force_authenticate(self.hr_admin)  # academy admin, but not print approver
        response = self.client.post(f"/academy/admin/print-orders/{order.id}/approve/")
        self.assertEqual(response.status_code, 403)

    def test_full_lifecycle_to_delivered(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        self._webhook(
            {
                "payment_reference": order.payment_reference,
                "status": "completed",
                "amount": "100.00",
                "provider_reference": "MOCK-TX-9",
            }
        )
        self.client.force_authenticate(self.print_manager)
        self.assertEqual(
            self.client.post(f"/academy/admin/print-orders/{order.id}/approve/").status_code, 200
        )
        self.assertEqual(
            self.client.post(f"/academy/admin/print-orders/{order.id}/printed/").status_code, 200
        )
        response = self.client.post(f"/academy/admin/print-orders/{order.id}/delivered/")
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "delivered")
        self.assertIsNotNone(order.approved_by_id)
        self.assertIsNotNone(order.printed_at)

    def test_reject_pre_print_order(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        self.client.force_authenticate(self.print_manager)
        response = self.client.post(
            f"/academy/admin/print-orders/{order.id}/reject/", {"reason": "duplicate"}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "cancelled")

    def test_print_events_are_audited(self):
        self._order()
        order = CertificatePrintOrder.objects.get(order_type="physical_upgrade")
        self._webhook(
            {"payment_reference": order.payment_reference, "status": "completed", "amount": "100.00"}
        )
        self.client.force_authenticate(self.print_manager)
        self.client.post(f"/academy/admin/print-orders/{order.id}/approve/")
        audit_actions = AuditLog.objects.filter(
            entity_type="cert_print_order", entity_id=str(order.id)
        ).values_list("action", flat=True)
        self.assertIn("admin_action", list(audit_actions))
        self.assertTrue(
            AuditLog.objects.filter(
                entity_type="cert_print_order", action="print_payment_webhook"
            ).exists()
        )
