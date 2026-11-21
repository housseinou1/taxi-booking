"""Phase 39 — YALA Academy serializers."""

from rest_framework import serializers

from .models import (
    AcademyStudent,
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    Course,
    CourseModule,
    Enrollment,
    ModuleProgress,
    Question,
)

SUPPORTED_LANGUAGES = ("ar", "fr", "en")


def _request_lang(context) -> str:
    """Requested language: ?lang= param → student's saved preference → 'ar' default."""
    request = (context or {}).get("request")
    if request is None:
        return "ar"
    lang = str(request.query_params.get("lang") or "").strip().lower()
    if lang in SUPPORTED_LANGUAGES:
        return lang
    student = getattr(getattr(request, "user", None), "academy_student", None)
    preferred = getattr(student, "preferred_language", "")
    return preferred if preferred in SUPPORTED_LANGUAGES else "ar"


def localize(i18n_map, base_value, lang: str):
    """Fallback chain: requested → ar → fr → en → base field."""
    if isinstance(i18n_map, dict) and i18n_map:
        for candidate in (lang, "ar", "fr", "en"):
            value = i18n_map.get(candidate)
            if value:
                return value
    return base_value


class LocalizedMixin:
    """Adds `title`/`text`-style localized output using request `?lang=`."""

    def _lang(self) -> str:
        return _request_lang(self.context)


class CourseModuleSerializer(serializers.ModelSerializer):
    title_display = serializers.SerializerMethodField()
    content_display = serializers.SerializerMethodField()

    class Meta:
        model = CourseModule
        fields = [
            "id",
            "course",
            "title",
            "title_display",
            "content_type",
            "content",
            "content_display",
            "file",
            "url",
            "duration_minutes",
            "order",
            "is_interactive",
            "title_i18n",
            "content_i18n",
        ]
        read_only_fields = ["id"]

    def get_title_display(self, obj):
        return localize(obj.title_i18n, obj.title, _request_lang(self.context))

    def get_content_display(self, obj):
        return localize(obj.content_i18n, obj.content, _request_lang(self.context))


class QuestionSerializer(serializers.ModelSerializer):
    text_display = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = [
            "id",
            "course",
            "module",
            "question_type",
            "text",
            "text_display",
            "options",
            "options_i18n",
            "points",
            "explanation",
            "explanation_i18n",
            "feedback_i18n",
            "text_i18n",
            "order",
        ]

    def get_text_display(self, obj):
        return localize(obj.text_i18n, obj.text, _request_lang(self.context))


class QuestionAdminSerializer(QuestionSerializer):
    class Meta(QuestionSerializer.Meta):
        fields = QuestionSerializer.Meta.fields + ["correct_answer"]


class LanguageAvailabilityMixin:
    """Per-course language approval — honest availability, no silent fallback.

    Methods only: DRF does not collect Field declarations from non-serializer
    mixins, so each serializer declares the three SerializerMethodFields.
    """

    def get_requested_language(self, obj):
        return _request_lang(self.context)

    def get_available_languages(self, obj):
        approved = obj.approved_languages or []
        return [code for code in SUPPORTED_LANGUAGES if code in approved]

    def get_language_available(self, obj):
        return _request_lang(self.context) in (obj.approved_languages or [])


class CourseSerializer(LanguageAvailabilityMixin, serializers.ModelSerializer):
    modules = CourseModuleSerializer(many=True, read_only=True)
    questions = QuestionSerializer(many=True, read_only=True)
    title_display = serializers.SerializerMethodField()
    description_display = serializers.SerializerMethodField()
    credential_notice_display = serializers.SerializerMethodField()
    requested_language = serializers.SerializerMethodField()
    available_languages = serializers.SerializerMethodField()
    language_available = serializers.SerializerMethodField()
    category_label = serializers.CharField(source="get_category_display", read_only=True)

    class Meta:
        model = Course
        fields = [
            "id",
            "catalog_code",
            "category",
            "category_label",
            "launch_wave",
            "title",
            "title_display",
            "description",
            "description_display",
            "title_i18n",
            "description_i18n",
            "credential_notice_i18n",
            "credential_notice_display",
            "approved_languages",
            "requested_language",
            "available_languages",
            "language_available",
            "audience",
            "passing_score",
            "exam_duration_minutes",
            "randomize_questions",
            "certificate_template",
            "validity_months",
            "status",
            "modules",
            "questions",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def get_title_display(self, obj):
        return localize(obj.title_i18n, obj.title, _request_lang(self.context))

    def get_description_display(self, obj):
        return localize(obj.description_i18n, obj.description, _request_lang(self.context))

    def get_credential_notice_display(self, obj):
        return localize(obj.credential_notice_i18n, "", _request_lang(self.context))


class CourseListSerializer(LanguageAvailabilityMixin, serializers.ModelSerializer):
    title_display = serializers.SerializerMethodField()
    description_display = serializers.SerializerMethodField()
    credential_notice_display = serializers.SerializerMethodField()
    requested_language = serializers.SerializerMethodField()
    available_languages = serializers.SerializerMethodField()
    language_available = serializers.SerializerMethodField()
    category_label = serializers.CharField(source="get_category_display", read_only=True)

    class Meta:
        model = Course
        fields = [
            "id",
            "catalog_code",
            "category",
            "category_label",
            "launch_wave",
            "title",
            "title_display",
            "description",
            "description_display",
            "credential_notice_display",
            "requested_language",
            "available_languages",
            "language_available",
            "audience",
            "passing_score",
            "exam_duration_minutes",
            "status",
        ]

    def get_title_display(self, obj):
        return localize(obj.title_i18n, obj.title, _request_lang(self.context))

    def get_description_display(self, obj):
        return localize(obj.description_i18n, obj.description, _request_lang(self.context))

    def get_credential_notice_display(self, obj):
        return localize(obj.credential_notice_i18n, "", _request_lang(self.context))


class EnrollmentSerializer(serializers.ModelSerializer):
    course_title = serializers.CharField(source="course.title", read_only=True)
    user_name = serializers.CharField(source="user.get_full_name", read_only=True)

    class Meta:
        model = Enrollment
        fields = [
            "id",
            "user",
            "user_name",
            "course",
            "course_title",
            "status",
            "progress_pct",
            "assigned_by",
            "due_date",
            "preferred_language",
            "completed_at",
            "updated_at",
        ]
        read_only_fields = ["id", "assigned_at", "completed_at", "updated_at"]


class ModuleProgressSerializer(serializers.ModelSerializer):
    class Meta:
        model = ModuleProgress
        fields = ["id", "enrollment", "module", "completed", "completed_at"]
        read_only_fields = ["id"]


class AssessmentAttemptSerializer(serializers.ModelSerializer):
    class Meta:
        model = AssessmentAttempt
        fields = [
            "id",
            "enrollment",
            "started_at",
            "completed_at",
            "expires_at",
            "question_ids",
            "score_pct",
            "passed",
            "answers",
        ]
        read_only_fields = ["id", "started_at", "completed_at", "score_pct", "passed"]


class AssessmentStartSerializer(serializers.ModelSerializer):
    questions = QuestionSerializer(many=True, read_only=True)

    class Meta:
        model = AssessmentAttempt
        fields = ["id", "enrollment", "started_at", "expires_at", "question_ids", "questions"]
        read_only_fields = fields


class CertificateSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="enrollment.user.get_full_name", read_only=True)
    verification_url = serializers.SerializerMethodField()
    signature_url = serializers.SerializerMethodField()

    class Meta:
        model = Certificate
        fields = [
            "id",
            "enrollment",
            "certificate_number",
            "verification_token",
            "verification_url",
            "course_title",
            "learner_name",
            "user_name",
            "final_score_pct",
            "reprint_count",
            "digital_paid",
            "physical_paid",
            "issue_date",
            "expiration_date",
            "status",
            "signature_url",
            "created_at",
        ]
        read_only_fields = ["id", "certificate_number", "issue_date"]

    def get_verification_url(self, obj):
        if not obj.verification_token:
            return ""
        return f"/academy/verify/{obj.verification_token}"

    def get_signature_url(self, obj):
        from .academy_service import ceo_signature_url

        return ceo_signature_url()


class CertificateVerifySerializer(serializers.Serializer):
    """Public verification payload — whitelisted fields only, no PII extras."""

    valid = serializers.BooleanField()
    status = serializers.CharField()
    learner_name = serializers.CharField()
    course_title = serializers.CharField()
    certificate_number = serializers.CharField()
    issue_date = serializers.DateField()
    final_score_pct = serializers.IntegerField(allow_null=True)


class PrintOrderSerializer(serializers.ModelSerializer):
    certificate_number = serializers.CharField(source="certificate.certificate_number", read_only=True)
    learner_name = serializers.CharField(source="certificate.learner_name", read_only=True)
    ordered_by_name = serializers.CharField(source="ordered_by.get_full_name", read_only=True)
    approved_by_name = serializers.CharField(source="approved_by.get_full_name", read_only=True)

    class Meta:
        model = CertificatePrintOrder
        fields = [
            "id",
            "certificate",
            "certificate_number",
            "learner_name",
            "ordered_by",
            "ordered_by_name",
            "price_mru",
            "order_type",
            "status",
            "payment_method",
            "payment_reference",
            "provider_reference",
            "approved_by",
            "approved_by_name",
            "approved_at",
            "printed_at",
            "delivered_at",
            "cancelled_reason",
            "receipt_number",
            "receipt_issued_at",
            "delivery_fee_mru",
            "delivery_fee_confirmed",
            "delivery_fee_confirmed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "price_mru",
            "payment_reference",
            "provider_reference",
            "approved_by",
            "approved_at",
            "printed_at",
            "delivered_at",
            "created_at",
            "updated_at",
        ]


class AcademyStudentSerializer(serializers.ModelSerializer):
    """Learner-facing registration record — national ID masked (last 3 only)."""

    masked_national_id = serializers.SerializerMethodField()
    id_type_label = serializers.CharField(source="get_id_type_display", read_only=True)

    class Meta:
        model = AcademyStudent
        fields = [
            "id",
            "student_number",
            "first_name",
            "last_name",
            "date_of_birth",
            "id_type",
            "id_type_label",
            "masked_national_id",
            "preferred_language",
            "registered_at",
        ]
        read_only_fields = fields

    def get_masked_national_id(self, obj):
        from academy.services import identity_crypto

        return identity_crypto.mask_national_id(obj.national_id_encrypted)
