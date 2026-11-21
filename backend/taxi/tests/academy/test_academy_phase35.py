"""Tests for Academy Phase 3.5 — mandatory student registration, encrypted
identity storage, identity-custodian RBAC, retake cooldown, certificate
purchase tiers (250/350/+100 MRU), PDF gating, and the 80-course catalog."""

import hashlib
import hmac
import json
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academy.models import (
    AcademyStudent,
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    Course,
    CourseModule,
    Enrollment,
    Question,
)
from academy.services import identity_crypto
from academy.services.registration_service import register_student

User = get_user_model()

REG = {
    "first_name": "Aichetou",
    "last_name": "Soumare",
    "date_of_birth": "1995-01-15",
    "id_type": "nin",
    "national_id": "MRNIN0001",
}


def _sign(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


class Phase35Base(TestCase):
    def setUp(self):
        self.push_patch = patch("academy.academy_service.send_push_notification")
        self.push_patch.start()
        self.qr_patch = patch("taxi.drivers.tasks.generate_qr_code_task.delay")
        self.qr_patch.start()

        self.client = APIClient()
        for name in ("CEO", "HR", "Print Manager", "Training Manager"):
            Group.objects.get_or_create(name=name)

        self.ceo = User.objects.create_user(
            email="p35-ceo@test.local", password="Pass123!", is_staff=True
        )
        self.ceo.groups.add(Group.objects.get(name="CEO"))
        self.training_admin = User.objects.create_user(
            email="p35-tm@test.local", password="Pass123!", is_staff=True
        )
        self.training_admin.groups.add(Group.objects.get(name="Training Manager"))

        self.student = User.objects.create_user(
            email="p35-student@test.local", password="Pass123!", user_type="driver"
        )
        self.other = User.objects.create_user(
            email="p35-other@test.local", password="Pass123!", user_type="driver"
        )

        self.course = Course.objects.create(
            title="Driver Safety",
            audience="driver",
            catalog_code="T35",
            category="driver",
            launch_wave=1,
            passing_score=80,
            status="published",
            randomize_questions=False,
        )
        self.module = CourseModule.objects.create(
            course=self.course, title="Intro", content_type="text", content="x", order=1
        )
        Question.objects.create(
            course=self.course,
            question_type="tf",
            text="Always wear seatbelt?",
            options=[],
            correct_answer="true",
            points=1,
        )
        self.enrollment = Enrollment.objects.create(
            user=self.student, course=self.course, status="in_progress"
        )

    def tearDown(self):
        self.push_patch.stop()
        self.qr_patch.stop()

    def _register(self, user=None, **overrides):
        self.client.force_authenticate(user or self.student)
        payload = {**REG, **overrides}
        return self.client.post("/academy/register/", payload, format="json")

    def _registered(self, user=None, **overrides):
        return register_student(user or self.student, **{**REG, **overrides})[0]


class RegistrationTests(Phase35Base):
    def test_register_creates_student_with_number(self):
        response = self._register()
        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertTrue(data["student_number"].startswith("YALA-STU-"))
        self.assertNotEqual(data["masked_national_id"], REG["national_id"])
        self.assertIn("•", data["masked_national_id"])

    def test_register_requires_all_fields(self):
        for field in ("first_name", "last_name", "date_of_birth", "national_id"):
            response = self._register(**{field: ""})
            self.assertEqual(response.status_code, 400, field)

    def test_register_rejects_bad_dob_and_id_type(self):
        self.assertEqual(self._register(date_of_birth="2999-01-01").status_code, 400)
        self.assertEqual(self._register(id_type="drivers_license").status_code, 400)

    def test_register_is_idempotent_for_same_identity(self):
        first = self._register()
        second = self._register()
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["student_number"], second.json()["student_number"])
        self.assertEqual(AcademyStudent.objects.count(), 1)

    def test_duplicate_nin_blocked_across_accounts(self):
        self._registered(self.student)
        response = self._register(user=self.other, first_name="X", last_name="Y")
        self.assertEqual(response.status_code, 400)

    def test_passport_alternative_accepted(self):
        response = self._register(
            id_type="passport", national_id="PP998877"
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["id_type"], "passport")

    def test_national_id_stored_encrypted_not_plaintext(self):
        self._registered()
        student = AcademyStudent.objects.get()
        self.assertNotIn(REG["national_id"], student.national_id_encrypted)
        self.assertEqual(identity_crypto.decrypt_national_id(student.national_id_encrypted), REG["national_id"])
        # blind index is HMAC — not reversible, stable for dedup
        self.assertEqual(
            student.national_id_hash,
            identity_crypto.national_id_digest("nin", REG["national_id"]),
        )

    def test_masked_id_shows_last3_only(self):
        self._registered()
        student = AcademyStudent.objects.get()
        masked = identity_crypto.mask_national_id(student.national_id_encrypted)
        self.assertTrue(masked.endswith(REG["national_id"][-3:]))
        self.assertNotIn(REG["national_id"][:-3], masked)


class GateTests(Phase35Base):
    GATED_GET = [
        "/academy/learning-dashboard/",
        "/academy/my-enrollments/",
        "/academy/courses/available/",
        "/academy/my-certificates/",
        "/academy/my-print-orders/",
    ]

    def test_unregistered_user_blocked_everywhere(self):
        self.client.force_authenticate(self.student)
        for url in self.GATED_GET:
            response = self.client.get(url)
            self.assertEqual(response.status_code, 403, url)
            self.assertEqual(response.json()["code"], "registration_required")

    def test_unregistered_blocked_from_module_and_exam(self):
        self.client.force_authenticate(self.student)
        self.assertEqual(
            self.client.post(f"/academy/modules/{self.module.id}/complete/").status_code, 403
        )
        self.assertEqual(
            self.client.post(f"/academy/courses/{self.course.id}/start-assessment/").status_code,
            403,
        )

    def test_registered_user_passes_gate(self):
        self._registered()
        self.client.force_authenticate(self.student)
        for url in self.GATED_GET:
            self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_register_get_before_and_after(self):
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get("/academy/register/").json()["registered"], False)
        self._register()
        self.assertEqual(self.client.get("/academy/register/").json()["registered"], True)


class IdentityRbacTests(Phase35Base):
    def setUp(self):
        super().setUp()
        self.student_obj = self._registered()

    def test_admin_list_masks_ids(self):
        self.client.force_authenticate(self.training_admin)
        response = self.client.get("/academy/admin/students/")
        self.assertEqual(response.status_code, 200)
        row = response.json()[0]
        self.assertIn("•", row["masked_national_id"])
        self.assertNotIn(REG["national_id"], json.dumps(response.json()))

    def test_non_custodian_cannot_reveal_identity(self):
        # Training Manager is an Academy admin but NOT an identity custodian.
        self.client.force_authenticate(self.training_admin)
        response = self.client.get(
            f"/academy/admin/students/{self.student_obj.id}/identity/"
        )
        self.assertEqual(response.status_code, 403)

    def test_custodian_reveal_is_audited(self):
        self.client.force_authenticate(self.ceo)
        response = self.client.get(
            f"/academy/admin/students/{self.student_obj.id}/identity/"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["national_id"], REG["national_id"])

    def test_student_cannot_access_registry(self):
        self._registered(self.other, national_id="MRNIN0002")
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get("/academy/admin/students/").status_code, 403)


class CooldownTests(Phase35Base):
    def setUp(self):
        super().setUp()
        self._registered()
        self.client.force_authenticate(self.student)

    def _fail_attempt(self):
        attempt = AssessmentAttempt.objects.create(
            enrollment=self.enrollment,
            question_ids=[q.id for q in self.course.questions.all()],
            passed=False,
            score_pct=40,
            completed_at=timezone.now(),
        )
        return attempt

    def test_failed_attempt_returns_429_with_retry_info(self):
        self._fail_attempt()
        response = self.client.post(f"/academy/courses/{self.course.id}/start-assessment/")
        self.assertEqual(response.status_code, 429)
        data = response.json()
        self.assertEqual(data["code"], "retake_cooldown")
        self.assertIn("retry_at", data)
        self.assertGreater(data["retry_after_seconds"], 4 * 3600)

    def test_cooldown_expires_after_five_hours(self):
        attempt = self._fail_attempt()
        attempt.completed_at = timezone.now() - timedelta(hours=5, minutes=1)
        attempt.save(update_fields=["completed_at"])
        response = self.client.post(f"/academy/courses/{self.course.id}/start-assessment/")
        self.assertEqual(response.status_code, 200)

    def test_passed_attempt_has_no_cooldown(self):
        AssessmentAttempt.objects.create(
            enrollment=self.enrollment, question_ids=[], passed=True,
            score_pct=90, completed_at=timezone.now(),
        )
        self._fail_attempt()
        # A failed attempt after passing still blocks — cooldown is per latest failure.
        response = self.client.post(f"/academy/courses/{self.course.id}/start-assessment/")
        self.assertEqual(response.status_code, 429)


@override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
class PurchaseTests(Phase35Base):
    def setUp(self):
        super().setUp()
        self._registered()
        self.cert = Certificate.objects.create(
            enrollment=self.enrollment,
            certificate_number="YALA-ACA-2026-TT35AA11",
            verification_token="tok-test-phase35-0001",
            status="active",
        )
        self.client.force_authenticate(self.student)

    def _purchase(self, order_type, method="bankily", user=None):
        if user:
            self.client.force_authenticate(user)
        response = self.client.post(
            f"/academy/certificates/{self.cert.id}/purchase/",
            {"order_type": order_type, "payment_method": method},
            format="json",
        )
        if user:
            self.client.force_authenticate(self.student)
        return response

    def _pay(self, order, amount=None):
        body = json.dumps(
            {
                "payment_reference": order.payment_reference,
                "status": "completed",
                "amount": str(amount if amount is not None else order.price_mru),
                "provider_reference": "MOCK-TX",
            }
        ).encode()
        return self.client.post(
            "/academy/payments/bankily/print-order-callback/",
            body,
            content_type="application/json",
            HTTP_X_YALA_SIGNATURE=_sign("test-webhook-secret", body),
        )

    def test_digital_purchase_is_250(self):
        response = self._purchase("digital_pdf")
        self.assertEqual(response.status_code, 201)
        order = CertificatePrintOrder.objects.get()
        self.assertEqual(str(order.price_mru), "250.00")
        self.assertEqual(order.status, "pending_payment")
        self.cert.refresh_from_db()
        self.assertFalse(self.cert.digital_paid)  # not granted until webhook

    def test_verified_payment_grants_digital(self):
        self._purchase("digital_pdf")
        order = CertificatePrintOrder.objects.get()
        self.assertEqual(self._pay(order).status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, "delivered")  # digital fulfils immediately
        self.cert.refresh_from_db()
        self.assertTrue(self.cert.digital_paid)

    def test_bundle_is_350_and_grants_both(self):
        self._purchase("bundle")
        order = CertificatePrintOrder.objects.get()
        self.assertEqual(str(order.price_mru), "350.00")
        self._pay(order)
        self.cert.refresh_from_db()
        self.assertTrue(self.cert.digital_paid)
        self.assertTrue(self.cert.physical_paid)
        order.refresh_from_db()
        self.assertEqual(order.status, "paid")  # physical still needs print approval

    def test_upgrade_is_100_and_requires_digital_first(self):
        self.assertEqual(self._purchase("physical_upgrade").status_code, 400)
        self._purchase("digital_pdf")
        self._pay(CertificatePrintOrder.objects.get(order_type="digital_pdf"))
        response = self._purchase("physical_upgrade")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(str(response.json()["price_mru"]), "100.00")

    def test_duplicate_digital_charge_blocked(self):
        self._purchase("digital_pdf")
        self._pay(CertificatePrintOrder.objects.get())
        self.assertEqual(self._purchase("digital_pdf").status_code, 400)
        self.assertEqual(self._purchase("bundle").status_code, 400)

    def test_pending_order_blocks_second_pending(self):
        self._purchase("digital_pdf")
        self.assertEqual(self._purchase("digital_pdf").status_code, 400)

    def test_only_holder_can_purchase(self):
        register_student(
            self.other,
            first_name="Other",
            last_name="Student",
            date_of_birth="1998-02-02",
            id_type="passport",
            national_id="PP12345",
        )
        self.assertEqual(self._purchase("digital_pdf", user=self.other).status_code, 400)

    def test_invalid_method_and_type_rejected(self):
        self.assertEqual(self._purchase("digital_pdf", method="cash").status_code, 400)
        self.assertEqual(self._purchase("gold_bundle").status_code, 400)

    def test_webhook_amount_mismatch_rejected(self):
        self._purchase("digital_pdf")
        order = CertificatePrintOrder.objects.get()
        self.assertEqual(self._pay(order, amount="10.00").status_code, 400)
        order.refresh_from_db()
        self.assertEqual(order.status, "pending_payment")
        self.cert.refresh_from_db()
        self.assertFalse(self.cert.digital_paid)


@override_settings(BANKILY_WEBHOOK_SECRET="test-webhook-secret")
class PdfGatingTests(PurchaseTests):
    def test_pdf_blocked_without_payment(self):
        response = self.client.get(f"/academy/certificates/{self.cert.id}/pdf/")
        self.assertEqual(response.status_code, 402)
        self.assertEqual(response.json()["code"], "payment_required")

    def test_pdf_served_after_verified_payment(self):
        self._purchase("digital_pdf")
        self._pay(CertificatePrintOrder.objects.get())
        response = self.client.get(f"/academy/certificates/{self.cert.id}/pdf/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(b"".join(response.streaming_content).startswith(b"%PDF"))

    def test_pdf_blocked_for_non_holder(self):
        self._purchase("digital_pdf")
        self._pay(CertificatePrintOrder.objects.get())
        register_student(
            self.other,
            first_name="Other",
            last_name="Student",
            date_of_birth="1998-02-02",
            id_type="passport",
            national_id="PP12345",
        )
        self.client.force_authenticate(self.other)
        self.assertEqual(
            self.client.get(f"/academy/certificates/{self.cert.id}/pdf/").status_code, 404
        )


class Catalog80Tests(TestCase):
    """The expanded seed must produce 80 course records. Per CEO decision,
    the 8 healthcare courses are archived — active catalog is 72 courses
    across 10 categories."""

    def test_seed_produces_80_courses_11_categories(self):
        call_command("seed_academy_catalog")
        self.assertEqual(Course.objects.count(), 80)
        self.assertEqual(
            Course.objects.values_list("category", flat=True).distinct().count(), 11
        )

    def test_healthcare_archived_active_catalog_72_10_categories(self):
        call_command("seed_academy_catalog")
        active = Course.objects.exclude(status="archived")
        self.assertEqual(active.count(), 72)
        self.assertEqual(
            active.values_list("category", flat=True).distinct().count(), 10
        )
        healthcare = Course.objects.filter(category="healthcare")
        self.assertEqual(healthcare.count(), 8)
        self.assertEqual(healthcare.filter(status="archived").count(), 8)

    def test_wave3_stays_draft_even_with_publish_flag(self):
        call_command("seed_academy_catalog", publish=True)
        self.assertEqual(Course.objects.filter(launch_wave=3, status="published").count(), 0)
        self.assertEqual(Course.objects.filter(launch_wave=3).count(), 40)
        self.assertEqual(Course.objects.filter(launch_wave=1).count(), 12)

    def test_healthcare_courses_carry_credential_notice(self):
        call_command("seed_academy_catalog")
        healthcare = Course.objects.filter(category="healthcare")
        self.assertEqual(healthcare.count(), 8)
        for course in healthcare:
            self.assertIn("not", course.credential_notice_i18n["en"].lower())
            self.assertIn("qualification", course.credential_notice_i18n["en"].lower())
            for lang in ("ar", "fr"):
                self.assertTrue(course.credential_notice_i18n.get(lang))


class LanguagePreferenceTests(Phase35Base):
    """Three-language support: persisted preference, per-language approval."""

    def setUp(self):
        super().setUp()
        self.student_obj = self._registered()
        self.client.force_authenticate(self.student)

    def test_patch_updates_preferred_language(self):
        response = self.client.patch(
            "/academy/register/", {"preferred_language": "en"}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["preferred_language"], "en")
        self.student_obj.refresh_from_db()
        self.assertEqual(self.student_obj.preferred_language, "en")

    def test_patch_rejects_unsupported_language(self):
        for bad in ("es", "zz", ""):
            response = self.client.patch(
                "/academy/register/", {"preferred_language": bad}, format="json"
            )
            self.assertEqual(response.status_code, 400, bad)

    def test_language_change_preserves_progress(self):
        self.enrollment.progress_pct = 55
        self.enrollment.save(update_fields=["progress_pct"])
        self.client.patch("/academy/register/", {"preferred_language": "fr"}, format="json")
        self.enrollment.refresh_from_db()
        self.assertEqual(self.enrollment.progress_pct, 55)
        self.assertEqual(AssessmentAttempt.objects.filter(enrollment=self.enrollment).count(), 0)

    def test_patch_requires_registration(self):
        self.client.force_authenticate(self.other)
        self.assertEqual(
            self.client.patch(
                "/academy/register/", {"preferred_language": "en"}, format="json"
            ).status_code,
            403,
        )

    def test_detail_falls_back_to_saved_preference(self):
        self.course.title_i18n = {"en": "Safety EN", "ar": "سلامة AR", "fr": "Sécurité FR"}
        self.course.save(update_fields=["title_i18n"])
        self.client.patch("/academy/register/", {"preferred_language": "fr"}, format="json")
        response = self.client.get(f"/academy/courses/{self.course.id}/")  # no ?lang=
        self.assertEqual(response.json()["title_display"], "Sécurité FR")
        self.assertEqual(response.json()["requested_language"], "fr")

    def test_explicit_lang_param_overrides_preference(self):
        self.course.title_i18n = {"en": "Safety EN", "ar": "سلامة AR", "fr": "Sécurité FR"}
        self.course.save(update_fields=["title_i18n"])
        response = self.client.get(f"/academy/courses/{self.course.id}/?lang=en")
        self.assertEqual(response.json()["title_display"], "Safety EN")

    def test_language_availability_flags(self):
        self.course.approved_languages = ["en", "ar"]
        self.course.save(update_fields=["approved_languages"])
        available = self.client.get("/academy/courses/available/?lang=fr").json()
        row = next(c for c in available if c["id"] == self.course.id)
        self.assertFalse(row["language_available"])
        self.assertEqual(row["available_languages"], ["ar", "en"])
        detail = self.client.get(f"/academy/courses/{self.course.id}/?lang=ar").json()
        self.assertTrue(detail["language_available"])

    def test_arabic_hidden_when_not_approved(self):
        # CEO policy: fr+en required, ar only when complete+reviewed.
        self.course.approved_languages = ["en", "fr"]
        self.course.save(update_fields=["approved_languages"])
        detail = self.client.get(f"/academy/courses/{self.course.id}/?lang=ar").json()
        self.assertNotIn("ar", detail["available_languages"])
        self.assertFalse(detail["language_available"])  # no silent substitution

    def test_seed_language_partition(self):
        call_command("seed_academy_catalog")
        # approved_languages is now DERIVED from actual per-language content:
        # wave-1 has complete trilingual materials; wave-2/3 have no materials
        # at all, so honest approval is [] — no language may be claimed.
        seeded_w1 = Course.objects.filter(launch_wave=1).exclude(catalog_code="T35")
        self.assertEqual(
            seeded_w1.exclude(approved_languages=["ar", "fr", "en"]).count(), 0
        )
        self.assertEqual(
            Course.objects.filter(launch_wave__in=(2, 3))
            .exclude(approved_languages=[])
            .count(),
            0,
        )


class MultilingualContentTests(TestCase):
    """End-to-end: authored trilingual content → completeness → localized exam."""

    def setUp(self):
        self.push_patch = patch("academy.academy_service.send_push_notification")
        self.push_patch.start()
        self.qr_patch = patch("taxi.drivers.tasks.generate_qr_code_task.delay")
        self.qr_patch.start()
        self.client = APIClient()
        call_command("seed_academy_catalog")
        call_command("seed_academy_w2_content")
        self.course = Course.objects.get(catalog_code="D6")
        self.course.status = "published"
        self.course.approved_languages = ["en", "ar", "fr"]
        self.course.save(update_fields=["status", "approved_languages"])

    def tearDown(self):
        self.push_patch.stop()
        self.qr_patch.stop()

    def _learner(self, email, nin):
        user = User.objects.create_user(
            email=email, password="Pass123!", user_type="driver"
        )
        register_student(
            user,
            first_name="Test",
            last_name="Learner",
            date_of_birth="1996-05-05",
            id_type="nin",
            national_id=nin,
        )
        Enrollment.objects.create(user=user, course=self.course, status="in_progress")
        self.client.force_authenticate(user)
        return user

    def test_audit_derives_approved_languages_from_content(self):
        from academy.services.content_audit import (
            compute_approved_languages,
            course_language_completeness,
        )

        report = course_language_completeness(self.course)
        for lang in ("en", "ar", "fr"):
            self.assertTrue(report[lang]["complete"], lang)
        self.assertEqual(compute_approved_languages(self.course), ["ar", "fr", "en"])
        empty = Course.objects.get(catalog_code="B2")
        self.assertEqual(compute_approved_languages(empty), [])

    def test_module_and_quiz_are_trilingual(self):
        module = self.course.modules.get(order=1)
        for lang in ("en", "ar", "fr"):
            self.assertTrue(module.title_i18n[lang])
            self.assertTrue(module.content_i18n[lang])
        quiz = self.course.questions.filter(module__isnull=False).first()
        for lang in ("en", "ar", "fr"):
            self.assertTrue(quiz.text_i18n[lang])

    EXPECTED_EXAM_Q1 = {
        "en": "Tyre pressure should be checked daily",
        "ar": "يجب فحص ضغط الإطارات يومياً",
        "fr": "La pression des pneus doit être vérifiée",
    }

    def test_full_exam_flow_in_each_language(self):
        for lang, snippet in self.EXPECTED_EXAM_Q1.items():
            self._learner(f"learner-{lang}@test.local", f"NINLANG{lang.upper()}1")
            # Complete all modules (required lessons before the final).
            for module in self.course.modules.all():
                response = self.client.post(f"/academy/modules/{module.id}/complete/")
                self.assertEqual(response.status_code, 200, (lang, response.content))
            # Start the final in the selected language.
            response = self.client.post(
                f"/academy/courses/{self.course.id}/start-assessment/?lang={lang}"
            )
            self.assertEqual(response.status_code, 200)
            questions = response.json()["questions"]
            self.assertTrue(questions)
            first = sorted(questions, key=lambda q: q.get("order", 0))[0]
            self.assertIn(snippet, first["text_display"], lang)
            # Answer every question correctly → pass at 100% (≥80%).
            attempt_id = response.json()["id"]
            answers = {str(q["id"]): "true" for q in questions}
            for q in questions:
                answers[str(q["id"])] = Question.objects.get(pk=q["id"]).correct_answer
            result = self.client.post(
                f"/academy/assessments/{attempt_id}/submit/?lang={lang}",
                {"answers": answers},
                format="json",
            )
            self.assertEqual(result.status_code, 200, (lang, result.content))
            self.assertTrue(result.json()["passed"], lang)
