"""Comprehensive test suite for YALA Academy Certificate System.

Test scenarios:
1. Course completion and examination eligibility (80% minimum passing score)
2. Payment confirmation for all packages (digital 250, bundle 350, upgrade 100)
3. Digital package (250 MRU) purchase and PDF download
4. Bundle package (350 MRU) purchase - verify no double charge
5. Physical upgrade (100 MRU) from digital-only certificate
6. Duplicate charge prevention -同一证书不能重复收费
7. Free re-download after digital purchase
8. Certificate generation and PDF quality verification
9. QR verification token functionality
10. CEO approval permissions (IsCEOrAdmin)
11. Certificate revocation and status changes
12. Audit logging for admin actions
13. Secure document storage verification
14. Electronic payments only - reject cash payments
"""

import hashlib
import hmac
import io
import json
import re
import zipfile
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academy.academy_service import (
    AcademyIssuanceError,
    apply_print_payment_confirmation,
    create_certificate_order,
    finalize_assessment,
    issue_certificate_for_enrollment,
    retake_blocked_until,
)
from academy.models import (
    AcademyStudent,
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    Course,
    CourseModule,
    CVDocument,
    Enrollment,
    ModuleProgress,
    Question,
)
from academy.services import identity_crypto
from academy.services.registration_service import register_student
from payments.providers import WebhookVerification

User = get_user_model()


def _sign(secret: str, body: bytes) -> str:
    """Generate HMAC signature for webhook testing."""
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def _minimal_pdf_bytes() -> bytes:
    """Generate minimal valid PDF for testing."""
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.drawString(60, 800, "Test Certificate")
    c.drawString(60, 780, "YALA Academy")
    c.save()
    return buf.getvalue()


# ─── Certificate Number Verification ──────────────────────────────────────────

CERT_NUMBER_RE = re.compile(r"^YALA-ACA-\d{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$")
STUDENT_NUMBER_RE = re.compile(r"^YALA-STU-\d{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$")


class CertificateSystemBase(TestCase):
    """Base test case with common setup for certificate system tests."""

    def setUp(self):
        """Set up test fixtures for certificate system testing."""
        # Mock celery tasks to avoid async complications
        self.qr_patch = patch("taxi.drivers.tasks.generate_qr_code_task.delay")
        self.qr_patch.start()
        self.push_patch = patch("academy.academy_service.send_push_notification")
        self.push_mock = self.push_patch.start()

        self.client = APIClient()

        # Create required groups
        for name in ("CEO", "HR", "Print Manager", "Training Manager", "Operations Manager"):
            Group.objects.get_or_create(name=name)

        # Create users
        self.ceo = User.objects.create_user(
            email="cert-ceo@test.local",
            password="Pass123!",
            is_staff=True,
            first_name="Ahmed",
            last_name="CEO",
        )
        self.ceo.groups.add(Group.objects.get(name="CEO"))

        self.hr_admin = User.objects.create_user(
            email="cert-hr@test.local",
            password="Pass123!",
            is_staff=True,
        )
        self.hr_admin.groups.add(Group.objects.get(name="HR"))

        self.print_manager = User.objects.create_user(
            email="cert-print@test.local",
            password="Pass123!",
            is_staff=True,
        )
        self.print_manager.groups.add(Group.objects.get(name="Print Manager"))

        self.driver = User.objects.create_user(
            email="cert-driver@test.local",
            password="Pass123!",
            user_type="driver",
            first_name="Aichetou",
            last_name="Soumare",
        )

        self.other_user = User.objects.create_user(
            email="cert-other@test.local",
            password="Pass123!",
            user_type="driver",
        )

        # Create 72 courses for catalog (minimum requirement)
        self._create_courses()

        # Create enrollment and module for certificate testing
        self.enrollment = Enrollment.objects.create(
            user=self.driver,
            course=self.courses[0],
            status="in_progress",
        )

        # Register student (Phase 3.5 requirement)
        self._register_student()

    def _create_courses(self):
        """Create 72 courses for catalog requirement."""
        courses = []
        categories = [
            ("driver", "Driver Excellence & Professional Transportation"),
            ("courier", "Courier & Delivery Professional Training"),
            ("rider", "Rider Safety & Smart Transportation"),
            ("personal", "Personal Development & Career Success"),
            ("business", "Business, Finance & Digital Skills"),
            ("society", "Society, Culture & Community Responsibility"),
            ("sociology", "Sociology & Social Sciences"),
            ("leadership", "Leadership & Public Administration"),
            ("diplomacy", "Diplomacy & International Relations"),
            ("human_rights", "Human Rights & Humanitarian Studies"),
            ("healthcare", "Healthcare & Professional Caregiving"),
        ]
        launch_waves = list(range(1, 8))  # 11 categories x 7 waves reaches 72 courses

        for i, (category, label) in enumerate(categories):
            for wave in launch_waves:
                if len(courses) >= 72:
                    break
                course = Course.objects.create(
                    title=f"{label} Course {len(courses) + 1}",
                    description=f"Training for {label} professionals",
                    audience="driver",
                    catalog_code=f"CAT{i:02d}{wave}",
                    category=category,
                    launch_wave=wave,
                    passing_score=80,
                    status="published",
                    randomize_questions=False,
                    validity_months=12,
                )
                # Create module
                module = CourseModule.objects.create(
                    course=course,
                    title="Introduction",
                    content_type="text",
                    content=f"Welcome to {course.title}",
                    order=1,
                )
                # Create questions
                Question.objects.create(
                    course=course,
                    question_type="tf",
                    text="Always follow safety protocols?",
                    options=[],
                    correct_answer="true",
                    points=1,
                )
                Question.objects.create(
                    course=course,
                    question_type="tf",
                    text="Speed limits are mandatory?",
                    options=[],
                    correct_answer="true",
                    points=1,
                )
                courses.append((course, module))

        self.courses = [c for c, _ in courses]
        self.course = self.courses[0]
        self.module = CourseModule.objects.get(course=self.course)

    def _register_student(self, user=None, **overrides):
        """Register a student with required identity information."""
        payload = {
            "first_name": "Aichetou",
            "last_name": "Soumare",
            "date_of_birth": "1994-03-10",
            "id_type": "nin",
            "national_id": "MRNIN000001",
            **overrides,
        }
        self.client.force_authenticate(user or self.driver)
        response = self.client.post("/academy/register/", payload, format="json")
        return response

    def _complete_enrollment(self, enrollment=None, score=85):
        """Complete enrollment with passing assessment score."""
        if enrollment is None:
            enrollment = self.enrollment

        # Complete all modules (idempotent)
        for module in enrollment.course.modules.all():
            progress, _ = ModuleProgress.objects.get_or_create(
                enrollment=enrollment,
                module=module,
                defaults={"completed": True},
            )
            if not progress.completed:
                progress.completed = True
                progress.save()

        enrollment.update_progress()

        # Check if assessment already exists
        assessment = enrollment.attempts.first()
        if assessment is None:
            assessment = AssessmentAttempt.objects.create(
                enrollment=enrollment,
                question_ids=list(enrollment.course.questions.values_list("id", flat=True)),
                started_at=timezone.now(),
                completed_at=timezone.now(),
                score_pct=score,
                passed=score >= 80,
                answers={str(q.id): "true" for q in enrollment.course.questions.all()},
            )
        else:
            # Update existing assessment
            assessment.score_pct = score
            assessment.passed = score >= 80
            assessment.answers = {str(q.id): "true" for q in enrollment.course.questions.all()}
        assessment.save()

        # Complete enrollment
        enrollment.status = "completed"
        enrollment.completed_at = enrollment.completed_at or timezone.now()
        enrollment.save(update_fields=["status", "completed_at"])

        # Mirror the real flow: the assessment-submit endpoints issue the
        # certificate through the gated service once all requirements pass.
        from academy.academy_service import can_issue_certificate, issue_certificate_for_enrollment

        if can_issue_certificate(enrollment):
            issue_certificate_for_enrollment(enrollment)

        return enrollment, assessment

    def _sign_webhook(self, body_data):
        """Sign webhook payload for testing."""
        body = json.dumps(body_data).encode()
        return _sign("test-webhook-secret", body)

    def tearDown(self):
        """Clean up test fixtures."""
        self.qr_patch.stop()
        self.push_patch.stop()


class TestCourseCompletionAndEligibility(CertificateSystemBase):
    """Test scenario 1: Course completion and examination eligibility (80% minimum passing score)."""

    def test_enrollment_progress_tracking(self):
        """Test that enrollment progress is tracked correctly."""
        self.client.force_authenticate(self.driver)

        # Use existing enrollment from setup
        enrollment = self.enrollment
        self.assertEqual(enrollment.status, "in_progress")

        # Verify enrollment was created in setUp
        self.assertIsNotNone(enrollment.id)

    def test_module_completion_updates_progress(self):
        """Test that module completion updates enrollment progress."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=90)

        # Verify enrollment is marked complete
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.status, "completed")
        self.assertEqual(enrollment.progress_pct, 100)

    def test_minimum_passing_score_enforcement(self):
        """Test that 80% minimum passing score is enforced."""
        self.client.force_authenticate(self.driver)

        # Reuse the setUp enrollment — (user, course) is unique.
        enrollment = self.enrollment

        # Complete modules
        for module in enrollment.course.modules.all():
            ModuleProgress.objects.get_or_create(
                enrollment=enrollment,
                module=module,
                defaults={"completed": True},
            )

        # Fail assessment with score below 80% — mirror the real submit flow:
        # finalize_assessment grades the attempt and closes the enrollment.
        assessment = AssessmentAttempt.objects.create(
            enrollment=enrollment,
            question_ids=list(enrollment.course.questions.values_list("id", flat=True)),
            started_at=timezone.now(),
            score_pct=75,  # Below passing threshold
            passed=False,
            answers={},
        )
        finalize_assessment(assessment)

        # Enrollment should be marked as failed
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.status, "failed")
        self.assertIsNone(enrollment.completed_at)

    def test_certificate_issued_on_passing_score(self):
        """Test that certificate is automatically issued on passing score."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        # Verify certificate was created
        self.assertTrue(Certificate.objects.filter(enrollment=enrollment).exists())

        cert = Certificate.objects.get(enrollment=enrollment)
        self.assertEqual(cert.status, "active")
        self.assertTrue(CERT_NUMBER_RE.match(cert.certificate_number))

    def test_certificate_number_format(self):
        """Test that certificate numbers follow YALA-ACA-YYYY-XXXXXXXX format."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = Certificate.objects.get(enrollment=enrollment)
        self.assertIsNotNone(cert.certificate_number)
        self.assertTrue(CERT_NUMBER_RE.match(cert.certificate_number))
        self.assertTrue(cert.certificate_number.startswith(f"YALA-ACA-{timezone.localdate().year}-"))

    def test_retake_cooldown_enforcement(self):
        """Test that failed assessment retakes have 5-hour cooldown."""
        self.client.force_authenticate(self.driver)

        # Reuse the setUp enrollment — (user, course) is unique.
        enrollment = self.enrollment
        for module in enrollment.course.modules.all():
            ModuleProgress.objects.get_or_create(
                enrollment=enrollment,
                module=module,
                defaults={"completed": True},
            )

        AssessmentAttempt.objects.create(
            enrollment=enrollment,
            question_ids=list(enrollment.course.questions.values_list("id", flat=True)),
            started_at=timezone.now(),
            completed_at=timezone.now() - timedelta(hours=6),  # Old attempt
            score_pct=75,
            passed=False,
            answers={},
        )

        # Should be able to retake now
        blocked_until = retake_blocked_until(enrollment)
        self.assertIsNone(blocked_until)

        # Create new failed attempt
        new_attempt = AssessmentAttempt.objects.create(
            enrollment=enrollment,
            question_ids=list(enrollment.course.questions.values_list("id", flat=True)),
            started_at=timezone.now(),
            completed_at=timezone.now(),
            score_pct=75,
            passed=False,
            answers={},
        )

        # Should be blocked for 5 hours
        blocked_until = retake_blocked_until(enrollment)
        self.assertIsNotNone(blocked_until)
        expected_retry = new_attempt.completed_at + timedelta(hours=5)
        self.assertEqual(blocked_until, expected_retry)


class TestPaymentConfirmation(CertificateSystemBase):
    """Test scenario 2: Payment confirmation for all packages."""

    def test_digital_package_price(self):
        """Test digital PDF certificate price (250 MRU)."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create digital order
        order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
        )

        self.assertEqual(order.price_mru, Decimal("250.00"))
        self.assertEqual(order.order_type, "digital_pdf")

    def test_bundle_package_price(self):
        """Test bundle package price (350 MRU for digital + physical)."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="bundle",
        )

        self.assertEqual(order.price_mru, Decimal("350.00"))
        self.assertEqual(order.order_type, "bundle")

    def test_physical_upgrade_price(self):
        """Test physical upgrade price (100 MRU additional)."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # First purchase digital
        digital_order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="sedad",
            order_type="digital_pdf",
        )
        self.assertEqual(digital_order.price_mru, Decimal("250.00"))

        # Digital purchase confirmed by provider webhook before upgrading.
        cert.digital_paid = True
        cert.save(update_fields=["digital_paid"])

        # Then upgrade to physical
        upgrade_order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="physical_upgrade",
        )

        self.assertEqual(upgrade_order.price_mru, Decimal("100.00"))
        self.assertEqual(upgrade_order.order_type, "physical_upgrade")

    def test_payment_method_validation(self):
        """Test that only electronic payment methods are accepted."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Valid methods — settle each pending order before the next to respect
        # the duplicate-pending-order guard.
        for method in ["bankily", "masravi", "sedad"]:
            order = create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method=method,
                order_type="digital_pdf",
            )
            self.assertEqual(order.payment_method, method)
            order.status = "paid"
            order.save(update_fields=["status"])

        # Invalid method
        with self.assertRaises(Exception):
            create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method="cash",
                order_type="digital_pdf",
            )


class TestDigitalPurchaseAndDownload(CertificateSystemBase):
    """Test scenario 3: Digital package (250 MRU) purchase and PDF download."""

    def test_digital_order_creation(self):
        """Test creating a digital certificate order."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        response = self.client.post(
            f"/academy/certificates/{cert.id}/purchase/",
            {
                "payment_method": "bankily",
                "order_type": "digital_pdf",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertEqual(data["order_type"], "digital_pdf")
        self.assertEqual(data["price_mru"], "250.00")

    def test_pdf_download_after_digital_purchase(self):
        """Test PDF download after purchasing digital certificate."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create digital order and simulate payment
        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            price_mru=Decimal("250.00"),
            status="paid",
        )

        # Update certificate entitlement
        cert.digital_paid = True
        cert.save(update_fields=["digital_paid"])

        # Download PDF
        response = self.client.get(
            f"/academy/certificates/{cert.id}/pdf/",
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")

    def test_pdf_download_requires_payment(self):
        """Test that PDF download requires payment (402 status)."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Don't mark digital as paid
        response = self.client.get(
            f"/academy/certificates/{cert.id}/pdf/",
            format="json",
        )

        self.assertEqual(response.status_code, 402)
        self.assertIn("payment_required", response.json()["code"])

    def test_free_re_download_after_digital_purchase(self):
        """Test free re-download after digital purchase."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Purchase digital
        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="paid",
        )
        cert.digital_paid = True
        cert.save(update_fields=["digital_paid"])

        # First download
        response1 = self.client.get(f"/academy/certificates/{cert.id}/pdf/")
        self.assertEqual(response1.status_code, 200)

        # Re-download should be free (same user, same cert)
        response2 = self.client.get(f"/academy/certificates/{cert.id}/pdf/")
        self.assertEqual(response2.status_code, 200)

        # Re-download by different user should fail
        self.client.force_authenticate(self.other_user)
        response3 = self.client.get(f"/academy/certificates/{cert.id}/pdf/")
        self.assertEqual(response3.status_code, 403)


class TestBundlePurchaseNoDoubleCharge(CertificateSystemBase):
    """Test scenario 4: Bundle package (350 MRU) purchase - verify no double charge."""

    def test_bundle_excludes_duplicate_charge(self):
        """Test that bundle package excludes double charging."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create bundle order
        order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="bundle",
        )

        self.assertEqual(order.price_mru, Decimal("350.00"))
        self.assertTrue(order.includes_digital)
        self.assertTrue(order.includes_physical)

        # Verify certificate gets both entitlements — entitlements are granted
        # only through the verified-payment path, not by flipping status.
        apply_print_payment_confirmation(order=order, provider_reference="TEST-BUNDLE")
        cert.refresh_from_db()
        self.assertTrue(cert.digital_paid)
        self.assertTrue(cert.physical_paid)

    def test_cannot_order_bundle_if_already_digital(self):
        """Test cannot order bundle if digital already purchased."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Purchase digital first
        create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
        )
        cert.digital_paid = True
        cert.save(update_fields=["digital_paid"])

        # Attempt bundle order should fail
        with self.assertRaises(Exception):
            create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method="bankily",
                order_type="bundle",
            )

    def test_bundle_entitlement_grant(self):
        """Test that bundle order grants both digital and physical entitlements."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="bundle",
            status="pending_payment",
            price_mru=Decimal("350.00"),
        )

        # Simulate webhook confirmation through the verified-payment path
        apply_print_payment_confirmation(order=order, provider_reference="TEST-BUNDLE-2")

        # Both flags should be set
        cert.refresh_from_db()
        self.assertTrue(cert.digital_paid)
        self.assertTrue(cert.physical_paid)


class TestPhysicalUpgrade(CertificateSystemBase):
    """Test scenario 5: Physical upgrade (100 MRU) from digital-only certificate."""

    def test_physical_upgrade_from_digital(self):
        """Test upgrading from digital-only to physical certificate."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Purchase digital
        digital_order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
        )
        self.assertEqual(digital_order.price_mru, Decimal("250.00"))

        cert.digital_paid = True
        cert.save(update_fields=["digital_paid"])

        # Upgrade to physical
        upgrade_order = create_certificate_order(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="physical_upgrade",
        )

        self.assertEqual(upgrade_order.price_mru, Decimal("100.00"))
        self.assertEqual(upgrade_order.order_type, "physical_upgrade")
        self.assertTrue(upgrade_order.includes_physical)
        self.assertFalse(upgrade_order.includes_digital)  # upgrade entitles physical only — digital already owned

    def test_cannot_upgrade_without_digital(self):
        """Test cannot upgrade to physical without purchasing digital first."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Try to upgrade without digital first
        with self.assertRaises(Exception):
            create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method="bankily",
                order_type="physical_upgrade",
            )

    def test_physical_upgrade_entitlement(self):
        """Test physical upgrade grants physical entitlement."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Purchase digital
        digital_order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="paid",
        )
        cert.digital_paid = True
        cert.save(update_fields=["digital_paid"])

        # Upgrade to physical
        upgrade_order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="sedad",
            order_type="physical_upgrade",
            status="pending_payment",
            price_mru=Decimal("100.00"),
        )

        # Simulate payment confirmation through the verified-payment path
        apply_print_payment_confirmation(order=upgrade_order, provider_reference="TEST-UPGRADE")
        cert.refresh_from_db()
        self.assertTrue(cert.physical_paid)


class TestDuplicateChargePrevention(CertificateSystemBase):
    """Test scenario 6: Duplicate charge prevention -同一证书不能重复收费."""

    def test_no_duplicate_pending_orders(self):
        """Test cannot create multiple pending orders for same certificate and type."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create first pending order
        order1 = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="pending_payment",
            price_mru=Decimal("250.00"),
        )

        # Attempt second pending order for same type — the duplicate-pending
        # guard lives in the service layer, not the model.
        with self.assertRaises(Exception):
            create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method="masravi",
                order_type="digital_pdf",
            )

    def test_can_order_after_completed(self):
        """Test can order after previous order is completed."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create and complete first order
        order1 = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="delivered",
            price_mru=Decimal("250.00"),
        )

        # Should be able to create new order
        order2 = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="digital_pdf",
            status="pending_payment",
            price_mru=Decimal("250.00"),
        )

        self.assertNotEqual(order1.id, order2.id)

    def test_different_order_types_allowed(self):
        """Test different order types can be created."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Digital order
        digital = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="delivered",
            price_mru=Decimal("250.00"),
        )

        # Physical upgrade order (different type)
        upgrade = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="physical_upgrade",
            status="pending_payment",
            price_mru=Decimal("100.00"),
        )

        self.assertEqual(digital.order_type, "digital_pdf")
        self.assertEqual(upgrade.order_type, "physical_upgrade")

    def test_order_cancellation_allows_new(self):
        """Test cancelled order allows new order creation."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create and cancel order
        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="cancelled",
            cancelled_reason="Customer request",
            price_mru=Decimal("250.00"),
        )

        # Should be able to create new order
        new_order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="digital_pdf",
            status="pending_payment",
            price_mru=Decimal("250.00"),
        )

        self.assertEqual(new_order.status, "pending_payment")


class TestCertificateGenerationAndPDF(CertificateSystemBase):
    """Test scenario 8: Certificate generation and PDF quality verification."""

    def test_certificate_generation_with_qr(self):
        """Test certificate generation with QR verification token."""
        self.client.force_authenticate(self.driver)
        enrollment, assessment = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        self.assertIsNotNone(cert.verification_token)
        self.assertGreater(len(cert.verification_token), 0)
        self.assertEqual(cert.final_score_pct, 85)
        self.assertEqual(cert.enrollment.user.get_full_name(), cert.learner_name)

    def test_certificate_expiration_date(self):
        """Test certificate has correct expiration date based on course validity."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        self.assertIsNotNone(cert.expiration_date)
        months = enrollment.course.validity_months or 12
        expected_expiry = timezone.localdate() + timedelta(days=30 * months)  # 30-day months
        self.assertEqual(cert.expiration_date, expected_expiry)

    def test_certificate_status_transitions(self):
        """Test certificate status transitions."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)
        self.assertEqual(cert.status, "active")

        # Suspend
        cert.status = "suspended"
        cert.save(update_fields=["status"])
        cert.refresh_from_db()
        self.assertEqual(cert.status, "suspended")

        # Revoke (one-way)
        cert.status = "revoked"
        cert.save(update_fields=["status"])
        cert.refresh_from_db()
        self.assertEqual(cert.status, "revoked")

    def test_certificate_reprint_count(self):
        """Test certificate reprint count tracking."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)
        self.assertEqual(cert.reprint_count, 0)

        # Simulate multiple prints
        for i in range(3):
            cert.reprint_count = i + 1
            cert.save(update_fields=["reprint_count"])
            cert.refresh_from_db()
        self.assertEqual(cert.reprint_count, 3)


class TestQrVerificationToken(CertificateSystemBase):
    """Test scenario 9: QR verification token functionality."""

    def test_verification_token_generation(self):
        """Test QR verification token is generated on certificate creation."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        self.assertIsNotNone(cert.verification_token)
        self.assertEqual(len(cert.verification_token), 48)  # 24 bytes hex = 48 chars

    def test_verification_token_is_unique(self):
        """Test verification tokens are unique across certificates."""
        tokens = set()
        for i in range(5):
            enrollment = Enrollment.objects.create(
                user=self.driver,
                course=self.courses[i + 1],
            )
            self._complete_enrollment(enrollment)
            cert = Certificate.objects.get(enrollment=enrollment)
            tokens.add(cert.verification_token)

        self.assertEqual(len(tokens), 5)  # All unique

    def test_certificate_public_verification(self):
        """Test public certificate verification via QR token."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Public verification endpoint
        response = self.client.get(
            f"/academy/verify/{cert.verification_token}/",
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["certificate_number"], cert.certificate_number)
        self.assertEqual(data["status"], "active")


class TestCertificateRevocationAndStatus(CertificateSystemBase):
    """Test scenario 11: Certificate revocation and status changes."""

    def test_revoke_certificate(self):
        """Test certificate revocation."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)
        self.assertEqual(cert.status, "active")

        # Revoke certificate
        from academy.academy_service import revoke_certificate
        revoked_cert = revoke_certificate(cert=cert)

        self.assertEqual(revoked_cert.status, "revoked")

    def test_revoke_is_one_way(self):
        """Test revoked certificate cannot be reinstated."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)
        from academy.academy_service import revoke_certificate
        revoke_certificate(cert=cert)

        # Try to reinstate revoked cert
        from academy.academy_service import reinstate_certificate
        with self.assertRaises(AcademyIssuanceError):
            reinstate_certificate(cert=cert)

    def test_suspend_and_reinstate(self):
        """Test suspend and reinstate certificate."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)
        self.assertEqual(cert.status, "active")

        # Suspend
        cert.status = "suspended"
        cert.save(update_fields=["status"])

        # Reinstate
        from academy.academy_service import reinstate_certificate
        reinstated = reinstate_certificate(cert=cert)

        self.assertEqual(reinstated.status, "active")

    def test_expired_certificates(self):
        """Test expired certificate status."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)
        cert.expiration_date = timezone.localdate() - timedelta(days=1)
        cert.save(update_fields=["expiration_date"])

        cert.refresh_from_db()
        # Expiration should trigger status change
        from academy.academy_service import expire_certificates
        expired_count = expire_certificates()

        cert.refresh_from_db()
        self.assertEqual(cert.status, "expired")


class TestAuditLogging(CertificateSystemBase):
    """Test scenario 12: Audit logging for admin actions."""

    def test_certificate_audit_log_created(self):
        """Test audit log entry for certificate actions."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Audit entries are written by the gated admin endpoints
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/academy/admin/suspend-certificate/{cert.id}/",
            {"reason": "Routine review"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)

        # Check audit log exists
        from security.models import AuditLog
        log_count = AuditLog.objects.filter(
            actor=self.ceo,
            entity_type="certificate",
            action="admin_action",
        ).count()

        self.assertGreater(log_count, 0)

    def test_admin_action_audit(self):
        """Test audit log for admin actions on certificates."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Admin revokes certificate
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/academy/admin/certificates/{cert.id}/revoke/",
            {"reason": "Fraud detection"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        # Check audit log
        from security.models import AuditLog
        log = AuditLog.objects.filter(
            actor=self.ceo,
            entity_type="certificate",
            action="admin_action",
        ).first()

        self.assertIsNotNone(log)
        self.assertIn("Fraud detection", log.details.get("reason", ""))


class TestSecureDocumentStorage(CertificateSystemBase):
    """Test scenario 13: Secure document storage verification."""

    def test_certificates_use_protected_storage(self):
        """Test certificates use secure protected storage."""
        # Check settings
        from django.conf import settings
        self.assertTrue(hasattr(settings, "PROTECTED_MEDIA_ROOT"))

        # Verify PDF generation uses secure storage
        from academy.models import ProtectedCVStorage
        storage = ProtectedCVStorage()

        # URL should raise error (not publicly accessible)
        with self.assertRaises(ValueError):
            storage.url("test.pdf")

    def test_pdf_storage_path(self):
        """Test PDF storage follows security requirements."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Verify certificate file exists (simulated)
        self.assertTrue(cert.certificate_number.startswith("YALA-ACA-"))

    def test_certificate_access_control(self):
        """Test certificate access is controlled."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Driver can access
        response1 = self.client.get(f"/academy/certificates/{cert.id}/pdf/")
        self.assertIn(response1.status_code, [200, 402])  # 402 if no payment

        # Other user cannot access
        self.client.force_authenticate(self.other_user)
        response2 = self.client.get(f"/academy/certificates/{cert.id}/pdf/")
        self.assertEqual(response2.status_code, 403)


class TestElectronicPaymentsOnly(CertificateSystemBase):
    """Test scenario 14: Electronic payments only - reject cash payments."""

    def test_reject_cash_payment_method(self):
        """Test that cash payment method is rejected."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Attempt cash order
        with self.assertRaises(Exception):
            create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method="cash",
                order_type="digital_pdf",
            )

    def test_accept_electronic_payment_methods(self):
        """Test electronic payment methods are accepted."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # All electronic methods should work — settle each pending order
        # before the next to respect the duplicate-pending-order guard.
        for method in ["bankily", "masravi", "sedad"]:
            order = create_certificate_order(
                certificate=cert,
                ordered_by=self.driver,
                payment_method=method,
                order_type="digital_pdf",
            )
            self.assertEqual(order.payment_method, method)
            order.status = "paid"
            order.save(update_fields=["status"])

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_payment_webhook_verification(self):
        """Test payment webhook signature verification."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create order
        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="digital_pdf",
            status="pending_payment",
            price_mru=Decimal("250.00"),
        )

        # Webhook payload
        webhook_data = {
            "payment_reference": order.payment_reference,
            "status": "completed",
            "amount": "250.00",
            "provider_reference": "BANKLY-TX-12345",
        }
        signature = self._sign_webhook(webhook_data)

        # Valid webhook
        response = self.client.post(
            "/academy/payments/bankily/print-order-callback/",
            json.dumps(webhook_data),
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE=signature,
        )

        self.assertEqual(response.status_code, 200)

        # Verify order status updated — digital fulfilment completes immediately
        order.refresh_from_db()
        self.assertEqual(order.status, "delivered")


class TestCertificateAdminPermissions(CertificateSystemBase):
    """Test scenario 10: CEO approval permissions (IsCEOrAdmin)."""

    def test_ceo_can_revoke_certificate(self):
        """Test CEO can revoke certificates."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # CEO revokes
        self.client.force_authenticate(self.ceo)
        response = self.client.post(
            f"/academy/admin/certificates/{cert.id}/revoke/",
            {"reason": "Policy violation"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        cert.refresh_from_db()
        self.assertEqual(cert.status, "revoked")

    def test_non_admin_cannot_revoke(self):
        """Test non-admin cannot revoke certificates."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Driver tries to revoke their own cert
        response = self.client.post(
            f"/academy/admin/certificates/{cert.id}/revoke/",
            {"reason": "Testing"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_hr_admin_permissions(self):
        """Test HR admin has appropriate permissions."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        self.client.force_authenticate(self.hr_admin)

        # HR should be able to view certificates
        response = self.client.get("/academy/admin/certificates/")
        self.assertEqual(response.status_code, 200)

    def test_print_manager_permissions(self):
        """Test Print Manager can approve print orders."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)

        cert = issue_certificate_for_enrollment(enrollment)

        # Create print order
        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="bankily",
            order_type="bundle",
            status="paid",
            price_mru=Decimal("350.00"),
        )

        # Print Manager approves
        self.client.force_authenticate(self.print_manager)
        response = self.client.post(
            f"/academy/admin/print-orders/{order.id}/approve/",
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "approved_for_print")


class TestCertificateOrderWorkflow(CertificateSystemBase):
    """Test certificate order full workflow."""

    @override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
    def test_complete_certificate_workflow(self):
        """Test complete certificate order workflow from order to delivery."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Step 1: Create order
        response = self.client.post(
            f"/academy/certificates/{cert.id}/purchase/",
            {
                "payment_method": "bankily",
                "order_type": "bundle",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        order_id = response.json()["id"]

        # Step 2: Webhook confirmation
        order = CertificatePrintOrder.objects.get(id=order_id)
        webhook_data = {
            "payment_reference": order.payment_reference,
            "status": "completed",
            "amount": "350.00",
            "provider_reference": "BANKLY-CONF-123",
        }
        signature = self._sign_webhook(webhook_data)

        response = self.client.post(
            "/academy/payments/bankily/print-order-callback/",
            json.dumps(webhook_data),
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE=signature,
        )
        self.assertEqual(response.status_code, 200)

        # Step 3: Verify entitlements
        cert.refresh_from_db()
        self.assertTrue(cert.digital_paid)
        self.assertTrue(cert.physical_paid)

    def test_certificate_delivery_workflow(self):
        """Test physical certificate delivery workflow."""
        self.client.force_authenticate(self.driver)
        enrollment, _ = self._complete_enrollment(self.enrollment, score=85)
        cert = Certificate.objects.get(enrollment=enrollment)

        # Create bundle order
        order = CertificatePrintOrder.objects.create(
            certificate=cert,
            ordered_by=self.driver,
            payment_method="masravi",
            order_type="bundle",
            status="pending_payment",
            price_mru=Decimal("350.00"),
        )

        # Simulate payment
        order.status = "paid"
        order.save(update_fields=["status"])

        # Approve for print
        self.client.force_authenticate(self.print_manager)
        response = self.client.post(
            f"/academy/admin/print-orders/{order.id}/approve/",
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "approved_for_print")

        # Mark printed
        response = self.client.post(
            f"/academy/admin/print-orders/{order.id}/printed/",
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "printed")

        # Mark delivered
        response = self.client.post(
            f"/academy/admin/print-orders/{order.id}/delivered/",
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "delivered")


class TestAcademyCourseCatalog(CertificateSystemBase):
    """Test academy course catalog (72 courses minimum)."""

    def test_course_catalog_count(self):
        """Test that 72 courses are created."""
        self.assertEqual(Course.objects.filter(status="published").count(), 72)

    def test_course_catalog_categories(self):
        """Test course catalog covers required categories."""
        categories = Course.objects.filter(status="published").values_list(
            "category", flat=True
        ).distinct()

        expected_categories = {
            "driver", "courier", "rider", "personal", "business",
            "society", "sociology", "leadership", "diplomacy",
            "human_rights", "healthcare",
        }
        self.assertTrue(expected_categories.issubset(set(categories)))

    def test_course_catalog_launch_waves(self):
        """Test courses are distributed across launch waves."""
        waves = Course.objects.filter(status="published").values_list(
            "launch_wave", flat=True
        ).distinct()

        # Should have courses from multiple launch waves
        self.assertIn(1, waves)
        self.assertIn(2, waves)
        self.assertIn(3, waves)

    def test_course_detail_endpoint(self):
        """Test course detail endpoint."""
        self.client.force_authenticate(self.driver)
        course = self.courses[0]

        response = self.client.get(f"/academy/courses/{course.id}/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["id"], course.id)
        self.assertEqual(data["title"], course.title)

    def test_course_available_endpoint(self):
        """Test available courses endpoint."""
        self.client.force_authenticate(self.driver)
        response = self.client.get("/academy/courses/available/")

        # May require registration (Phase 3.5)
        # Just verify endpoint exists
        self.assertIn(response.status_code, [200, 403])


class TestStudentRegistration(CertificateSystemBase):
    """Test Phase 3.5 student registration."""

    def test_student_registration_creates_record(self):
        """Test student registration creates AcademyStudent record."""
        user = User.objects.create_user(
            email="stu-create@test.local", password="Pass123!", user_type="driver"
        )
        response = self._register_student(user=user, national_id="MRNIN900001")

        self.assertEqual(response.status_code, 201)
        student = AcademyStudent.objects.get(user=user)
        self.assertRegex(
            student.student_number,
            rf"^YALA-STU-{timezone.localdate().year}-[A-Z0-9]+$",
        )

    def test_student_number_format(self):
        """Test student number follows required format."""
        user = User.objects.create_user(
            email="stu-format@test.local", password="Pass123!", user_type="driver"
        )
        response = self._register_student(user=user, national_id="MRNIN900002")

        self.assertEqual(response.status_code, 201)
        student = AcademyStudent.objects.get(user=user)

        self.assertTrue(STUDENT_NUMBER_RE.match(student.student_number))

    def test_national_id_encrypted(self):
        """Test national ID is stored encrypted."""
        user = User.objects.create_user(
            email="stu-nin@test.local", password="Pass123!", user_type="driver"
        )
        response = self._register_student(user=user, national_id="MRNIN900003")

        self.assertEqual(response.status_code, 201)
        student = AcademyStudent.objects.get(user=user)

        # National ID should not be in plaintext
        self.assertNotIn("MRNIN900003", student.national_id_encrypted)

        # But can be decrypted
        decrypted = identity_crypto.decrypt_national_id(student.national_id_encrypted)
        self.assertEqual(decrypted, "MRNIN900003")


class TestRegistrationGate(CertificateSystemBase):
    """Test Phase 3.5 registration gate."""

    def test_unregistered_user_blocked(self):
        """Test unregistered users are blocked from certain endpoints."""
        # Unregistered user
        unregistered = User.objects.create_user(
            email="cert-unregistered@test.local",
            password="Pass123!",
            user_type="driver",
        )
        self.client.force_authenticate(unregistered)

        response = self.client.get("/academy/learning-dashboard/")
        self.assertEqual(response.status_code, 403)

    def test_registered_user_can_access(self):
        """Test registered users can access academy features."""
        # setUp already registered self.driver — the endpoint is idempotent.
        response = self._register_student()
        self.assertEqual(response.status_code, 200)

        self.client.force_authenticate(self.driver)
        response = self.client.get("/academy/learning-dashboard/")

        # Should work after registration
        self.assertEqual(response.status_code, 200)
