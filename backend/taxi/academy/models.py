"""Phase 39 — YALA Academy training and certification models."""

from __future__ import annotations

import secrets
import uuid
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models
from django.utils.functional import cached_property
from django.utils import timezone

# Phase 3 — certificate identification numbers: YALA-ACA-{year}-{8 chars}.
# Alphabet excludes ambiguous glyphs (0/O, 1/I/L) for print readability.
_CERT_NUMBER_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def generate_certificate_number() -> str:
    """Cryptographically secure, server-generated certificate number.

    Learners never choose or modify this value; uniqueness is enforced by the
    unique constraint on Certificate.certificate_number.
    """
    suffix = "".join(secrets.choice(_CERT_NUMBER_ALPHABET) for _ in range(8))
    return f"YALA-ACA-{timezone.localdate().year}-{suffix}"


def generate_student_number() -> str:
    """Cryptographically secure, server-generated student ID (YALA-STU-…)."""
    suffix = "".join(secrets.choice(_CERT_NUMBER_ALPHABET) for _ in range(8))
    return f"YALA-STU-{timezone.localdate().year}-{suffix}"


def _default_approved_languages() -> list:
    return ["en"]


class Course(models.Model):
    AUDIENCE_CHOICES = [
        ("rider", "Rider"),
        ("driver", "Driver"),
        ("courier", "Courier"),
        ("merchant", "Merchant"),
        ("support", "Customer Support"),
        ("operations", "Operations"),
        ("finance", "Finance"),
        ("supervisor", "Supervisor"),
        ("collector", "Collector"),
        ("landlord", "Landlord"),
        ("maintenance", "Maintenance Staff"),
        ("executive", "Executive"),
        ("all", "All Users"),
    ]
    STATUS_CHOICES = [
        ("draft", "Draft"),
        ("published", "Published"),
        ("archived", "Archived"),
    ]

    CATEGORY_CHOICES = [
        ("driver", "Driver Excellence & Professional Transportation"),
        ("courier", "Courier & Delivery Professional Training"),
        ("rider", "Rider Safety & Smart Transportation"),
        ("personal", "Personal Development & Career Success"),
        ("business", "Business, Finance & Digital Skills"),
        ("society", "Society, Culture & Community Responsibility"),
        # Phase 3.5 expansion — 80-course catalog (11 categories).
        ("sociology", "Sociology & Social Sciences"),
        ("leadership", "Leadership & Public Administration"),
        ("diplomacy", "Diplomacy & International Relations"),
        ("human_rights", "Human Rights & Humanitarian Studies"),
        ("healthcare", "Healthcare & Professional Caregiving"),
    ]

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    # Phase 3 — official catalog identity (stable code like "D1", launch wave,
    # category) and per-language content. `catalog_code` is the public course id.
    catalog_code = models.CharField(max_length=8, unique=True, null=True, blank=True)
    category = models.CharField(max_length=20, choices=CATEGORY_CHOICES, blank=True, default="", db_index=True)
    launch_wave = models.PositiveIntegerField(
        default=0,
        help_text="0 = not part of a launch wave; 1 = initial launch (12 courses).",
    )
    title_i18n = models.JSONField(default=dict, blank=True, help_text='Localized titles: {"ar": …, "fr": …, "en": …}')
    description_i18n = models.JSONField(default=dict, blank=True)
    # Regulatory notice shown on catalog/certificate views for courses whose
    # completion certificate is NOT a professional qualification (healthcare).
    credential_notice_i18n = models.JSONField(
        default=dict,
        blank=True,
        help_text='Localized credential disclaimers: {"ar": …, "fr": …, "en": …}',
    )
    # Languages whose learning materials were reviewed and approved for this
    # course. A course is never presented as "available in X" unless X is
    # listed here — untranslated content is not silently substituted.
    approved_languages = models.JSONField(
        default=_default_approved_languages,
        blank=True,
        help_text='Approved teaching languages, subset of ["ar","fr","en"].',
    )
    audience = models.CharField(max_length=20, choices=AUDIENCE_CHOICES)
    passing_score = models.PositiveIntegerField(
        default=80,
        help_text="Passing percentage. Certification requires at least 80%.",
    )
    exam_duration_minutes = models.PositiveIntegerField(
        default=0,
        help_text="Timed exam duration in minutes. 0 = untimed.",
    )
    randomize_questions = models.BooleanField(default=True)
    certificate_template = models.TextField(blank=True, default="")
    validity_months = models.PositiveIntegerField(default=12)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default="draft", db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_courses",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                check=models.Q(passing_score__gte=80),
                name="academy_course_passing_score_min_80",
            ),
        ]

    def __str__(self):
        return f"{self.title} ({self.get_audience_display()})"


class CourseModule(models.Model):
    CONTENT_TYPE_CHOICES = [
        ("video", "Video"),
        ("pdf", "PDF"),
        ("slides", "Slides"),
        ("text", "Text"),
        ("quiz", "Quiz"),
    ]

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="modules")
    title = models.CharField(max_length=200)
    content_type = models.CharField(max_length=15, choices=CONTENT_TYPE_CHOICES)
    content = models.TextField(blank=True, default="")
    file = models.FileField(upload_to="academy/modules/", null=True, blank=True)
    url = models.URLField(blank=True, default="")
    duration_minutes = models.PositiveIntegerField(default=0)
    order = models.PositiveIntegerField(default=0)
    # Phase 3 — localized content + interactive (decision-making) flag.
    title_i18n = models.JSONField(default=dict, blank=True)
    content_i18n = models.JSONField(default=dict, blank=True)
    is_interactive = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["course", "order", "id"]

    def __str__(self):
        return f"{self.course.title} — {self.title}"


class Question(models.Model):
    QUESTION_TYPE_CHOICES = [
        ("mc", "Multiple Choice"),
        ("tf", "True/False"),
        ("scenario", "Scenario-based"),
    ]

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="questions")
    # Phase 3 — a question may belong to a specific module (per-module quiz)
    # or to the course's final assessment pool (module=None).
    module = models.ForeignKey(
        CourseModule,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="questions",
    )
    question_type = models.CharField(max_length=15, choices=QUESTION_TYPE_CHOICES)
    text = models.TextField()
    text_i18n = models.JSONField(default=dict, blank=True)
    options_i18n = models.JSONField(default=dict, blank=True)
    explanation_i18n = models.JSONField(default=dict, blank=True)
    feedback_i18n = models.JSONField(default=dict, blank=True)
    options = models.JSONField(default=list, blank=True)
    correct_answer = models.CharField(max_length=255)
    points = models.PositiveIntegerField(default=1)
    explanation = models.TextField(blank=True, default="")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.course.title} — Q{self.id}"


class Enrollment(models.Model):
    STATUS_CHOICES = [
        ("not_started", "Not Started"),
        ("in_progress", "In Progress"),
        ("completed", "Completed"),
        ("failed", "Failed"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="academy_enrollments",
    )
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="enrollments")
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default="not_started", db_index=True)
    progress_pct = models.PositiveIntegerField(default=0)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_enrollments",
    )
    assigned_at = models.DateTimeField(auto_now_add=True)
    due_date = models.DateField(null=True, blank=True)
    preferred_language = models.CharField(max_length=7, default="ar")
    completed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [["user", "course"]]
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.user} — {self.course.title}"

    def update_progress(self):
        total_modules = self.course.modules.count()
        if total_modules == 0:
            self.progress_pct = 0
        else:
            completed = self.module_progress.filter(completed=True).count()
            self.progress_pct = min(100, round(completed / total_modules * 100))
        if self.progress_pct > 0 and self.status == "not_started":
            self.status = "in_progress"
        self.save(update_fields=["progress_pct", "status"])


class ModuleProgress(models.Model):
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="module_progress")
    module = models.ForeignKey(CourseModule, on_delete=models.CASCADE, related_name="user_progress")
    completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = [["enrollment", "module"]]


class AssessmentAttempt(models.Model):
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="attempts")
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    question_ids = models.JSONField(default=list, blank=True)
    score_pct = models.PositiveIntegerField(null=True, blank=True)
    passed = models.BooleanField(default=False)
    answers = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-started_at"]

    def is_expired(self) -> bool:
        return bool(self.expires_at and timezone.now() > self.expires_at and not self.completed_at)

    def grade(self):
        if not self.answers:
            return
        questions = self.enrollment.course.questions.all()
        if self.question_ids:
            questions = questions.filter(id__in=self.question_ids)
        total_points = 0
        earned = 0
        for q in questions:
            total_points += q.points
            ans = self.answers.get(str(q.id), "")
            if str(ans).strip().lower() == str(q.correct_answer).strip().lower():
                earned += q.points
        self.score_pct = round(earned / max(total_points, 1) * 100)
        self.passed = self.score_pct >= self.enrollment.course.passing_score


class Certificate(models.Model):
    STATUS_CHOICES = [
        ("active", "Active"),
        ("expired", "Expired"),
        ("suspended", "Suspended"),
        ("revoked", "Revoked"),
    ]

    enrollment = models.OneToOneField(
        Enrollment,
        on_delete=models.CASCADE,
        related_name="certificate",
    )
    certificate_number = models.CharField(max_length=64, unique=True, db_index=True)
    # Phase 3 — public verification token used by the QR/verification endpoint.
    # Never expose the sequential row id or the audit-internal number for lookup.
    verification_token = models.CharField(max_length=64, unique=True, db_index=True, blank=True, default="")
    # Frozen snapshots so later name/title edits never rewrite an issued cert.
    learner_name = models.CharField(max_length=200, blank=True, default="")
    course_title = models.CharField(max_length=200, blank=True, default="")
    final_score_pct = models.PositiveIntegerField(null=True, blank=True)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="issued_certificates",
        help_text="Admin user for manual issuance; null = automatic issuance.",
    )
    reprint_count = models.PositiveIntegerField(default=0)
    # Phase 3.5 — paid entitlements. digital_paid unlocks the PDF download;
    # physical_paid unlocks the print-approval workflow. Set ONLY by the
    # verified payment webhook — never by learner requests.
    digital_paid = models.BooleanField(default=False)
    physical_paid = models.BooleanField(default=False)
    issue_date = models.DateField(auto_now_add=True)
    expiration_date = models.DateField()
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default="active", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.certificate_number

    def save(self, *args, **kwargs):
        if not self.certificate_number:
            self.certificate_number = generate_certificate_number()
        if not self.verification_token:
            self.verification_token = secrets.token_hex(24)
        if not self.learner_name:
            self.learner_name = self.enrollment.user.get_full_name() or str(self.enrollment.user)
        if not self.course_title:
            self.course_title = self.enrollment.course.title
        if self.final_score_pct is None:
            passed = (
                self.enrollment.attempts.filter(passed=True)
                .order_by("-score_pct")
                .values_list("score_pct", flat=True)
                .first()
            )
            if passed is not None:
                self.final_score_pct = passed
        if not self.expiration_date:
            months = self.enrollment.course.validity_months or 12
            self.expiration_date = timezone.localdate() + timedelta(days=30 * months)
        super().save(*args, **kwargs)


class CertificatePrintOrder(models.Model):
    """Phase 3/3.5 — certificate purchase order.

    Order types (Phase-3.5 pricing):
      - ``digital_pdf``       — 250 MRU, digital certificate only.
      - ``bundle``            — 350 MRU, digital + physical together.
      - ``physical_upgrade``  — 100 MRU, adds physical to a paid digital cert.
      - ``legacy``            — pre-3.5 physical orders (200 MRU, physical).
    """

    STATUS_CHOICES = [
        ("pending_payment", "Pending Payment"),
        ("payment_failed", "Payment Failed"),
        ("paid", "Paid — Awaiting Print Approval"),
        ("approved_for_print", "Approved for Print"),
        ("printed", "Printed"),
        ("delivered", "Delivered"),
        ("cancelled", "Cancelled"),
    ]
    PAYMENT_METHODS = [
        ("bankily", "Bankily"),
        ("masravi", "Masrvi"),
        ("sedad", "Sedad"),
    ]
    ORDER_TYPE_CHOICES = [
        ("digital_pdf", "Digital PDF Certificate"),
        ("bundle", "Digital PDF + Physical Certificate"),
        ("physical_upgrade", "Physical Certificate Upgrade"),
        ("legacy", "Legacy Physical Order"),
    ]
    PRICE_MRU = Decimal("200.00")  # legacy
    PRICE_DIGITAL_MRU = Decimal("250.00")
    PRICE_BUNDLE_MRU = Decimal("350.00")
    PRICE_UPGRADE_MRU = Decimal("100.00")
    PRICE_BY_TYPE = {
        "digital_pdf": PRICE_DIGITAL_MRU,
        "bundle": PRICE_BUNDLE_MRU,
        "physical_upgrade": PRICE_UPGRADE_MRU,
        "legacy": PRICE_MRU,
    }
    # Which entitlements a paid order of each type unlocks.
    ENTITLES_DIGITAL = {"digital_pdf", "bundle"}
    ENTITLES_PHYSICAL = {"bundle", "physical_upgrade", "legacy"}

    order_type = models.CharField(
        max_length=20,
        choices=ORDER_TYPE_CHOICES,
        default="legacy",
        db_index=True,
    )

    certificate = models.ForeignKey(
        Certificate,
        on_delete=models.CASCADE,
        related_name="print_orders",
    )
    ordered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="certificate_print_orders",
    )
    price_mru = models.DecimalField(max_digits=8, decimal_places=2, default=PRICE_MRU)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending_payment", db_index=True)
    payment_method = models.CharField(max_length=20, choices=PAYMENT_METHODS)
    payment_reference = models.CharField(
        max_length=40,
        unique=True,
        blank=True,
        help_text="Our internal payment intent reference sent to the provider.",
    )
    provider_reference = models.CharField(
        max_length=120,
        blank=True,
        default="",
        help_text="Provider transaction reference — set only by verified callback.",
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_print_orders",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    printed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="printed_certificate_orders",
    )
    printed_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    cancelled_reason = models.TextField(blank=True, default="")
    # Receipt — issued automatically when the verified webhook confirms payment.
    # null until issuance: unique() must not reject every second unpaid order
    # for sharing the same "" placeholder.
    receipt_number = models.CharField(max_length=40, unique=True, null=True, blank=True)
    receipt_issued_at = models.DateTimeField(null=True, blank=True)
    # Delivery fee — kept strictly separate from the certificate price. It may
    # only be charged after the customer explicitly confirms the quoted amount.
    delivery_fee_mru = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    delivery_fee_confirmed = models.BooleanField(default=False)
    delivery_fee_confirmed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def includes_physical(self) -> bool:
        return self.order_type in self.ENTITLES_PHYSICAL

    @property
    def includes_digital(self) -> bool:
        return self.order_type in self.ENTITLES_DIGITAL

    def save(self, *args, **kwargs):
        if not self.payment_reference:
            self.payment_reference = f"ACADPO-{secrets.token_hex(8).upper()}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"PrintOrder #{self.id} — cert {self.certificate_id} — {self.status}"

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["certificate", "status"], name="acad_po_cert_status_idx"),
        ]


class AcademyStudent(models.Model):
    """Phase 3.5 — mandatory learner registration/identity record.

    One per user account. The national identification number is stored ONLY
    as Fernet ciphertext plus an HMAC digest for duplicate detection — it is
    never rendered publicly, never placed on certificates, and is readable
    solely through the restricted admin identity endpoint.
    """

    ID_TYPE_CHOICES = [
        ("nin", "Mauritanian National ID"),
        ("passport", "Passport"),
    ]

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="academy_student",
    )
    student_number = models.CharField(max_length=32, unique=True, db_index=True)
    first_name = models.CharField(max_length=120)
    last_name = models.CharField(max_length=120)
    date_of_birth = models.DateField()
    id_type = models.CharField(max_length=12, choices=ID_TYPE_CHOICES)
    national_id_encrypted = models.TextField()
    national_id_hash = models.CharField(max_length=64, unique=True, db_index=True)
    preferred_language = models.CharField(
        max_length=2,
        choices=[("ar", "العربية"), ("fr", "Français"), ("en", "English")],
        default="ar",
        help_text="Student's selected learning language — changeable at any time.",
    )
    registered_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-registered_at"]

    def __str__(self):
        return self.student_number

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()


# ─── CV & Resume Builder (CEO-approved, 300 MRU per CV) ───────────────────────


class ProtectedCVStorage(FileSystemStorage):
    """Original CVs live under PROTECTED_MEDIA_ROOT, never public /media/.

    The stored name is a server-generated id. ``url()`` always refuses so a
    serializer cannot accidentally publish a link.
    """

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self._base_url = None

    @cached_property
    def base_location(self):
        root = Path(settings.PROTECTED_MEDIA_ROOT) / "academy_cv"
        root.mkdir(parents=True, exist_ok=True)
        return str(root)

    def _clear_cached_properties(self, setting, **kwargs):
        super()._clear_cached_properties(setting, **kwargs)
        if setting == "PROTECTED_MEDIA_ROOT":
            self.__dict__.pop("base_location", None)
            self.__dict__.pop("location", None)

    def url(self, name):
        raise ValueError("CV uploads are not publicly accessible.")

    def deconstruct(self):
        # Location is resolved from settings at runtime so migrations stay portable.
        return ("academy.models.ProtectedCVStorage", [], {})


def cv_upload_path(instance, filename):
    ext = Path(filename).suffix.lower()
    if ext not in {".pdf", ".docx"}:
        ext = ""
    return f"{instance.user_id}/{uuid.uuid4().hex}{ext}"


class CVDocument(models.Model):
    """A user-uploaded CV awaiting or holding a paid PDF generation entitlement.

    The uploaded file lives under a user-scoped path and is only ever served
    through owner-checked endpoints — never via a public media URL.
    """

    FORMAT_CHOICES = [("pdf", "PDF"), ("docx", "DOCX")]
    STATUS_CHOICES = [("uploaded", "Uploaded"), ("paid", "Paid")]
    TEMPLATE_CHOICES = [
        ("classic", "Classic"),
        ("modern", "Modern"),
        ("executive", "Executive"),
    ]
    LANGUAGE_CHOICES = [("en", "English"), ("fr", "Français"), ("ar", "العربية")]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="cv_documents"
    )
    cv_number = models.CharField(max_length=30, unique=True, editable=False)
    original_file = models.FileField(upload_to=cv_upload_path, storage=ProtectedCVStorage())
    original_filename = models.CharField(max_length=255)
    file_format = models.CharField(max_length=4, choices=FORMAT_CHOICES)
    extracted_data = models.JSONField(default=dict)
    template = models.CharField(max_length=10, choices=TEMPLATE_CHOICES, default="classic")
    language = models.CharField(max_length=2, choices=LANGUAGE_CHOICES, default="en")
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default="uploaded")
    paid_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        if not self.cv_number:
            self.cv_number = f"YALA-CV-{uuid.uuid4().hex[:10].upper()}"
        super().save(*args, **kwargs)

    def __str__(self):
        return self.cv_number


class CVPayment(models.Model):
    """One payment entitlement per CV — re-downloads of a paid CV are free.
    Status only ever reaches `paid` through the signature-verified webhook."""

    STATUS_CHOICES = [
        ("pending_payment", "Pending payment"),
        ("paid", "Paid"),
        ("failed", "Failed"),
    ]

    cv = models.ForeignKey(CVDocument, on_delete=models.CASCADE, related_name="payments")
    ordered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="cv_payments"
    )
    price_mru = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("300.00"))
    provider = models.CharField(max_length=20)
    payment_reference = models.CharField(max_length=40, unique=True, editable=False)
    provider_reference = models.CharField(max_length=120, blank=True, default="")
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default="pending_payment", db_index=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["cv"],
                condition=models.Q(status="pending_payment"),
                name="uniq_pending_cv_payment",
            )
        ]

    def save(self, *args, **kwargs):
        if not self.payment_reference:
            self.payment_reference = f"CVP-{uuid.uuid4().hex[:14].upper()}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.payment_reference} ({self.price_mru} MRU — {self.status})"
