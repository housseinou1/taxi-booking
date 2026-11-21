"""Academy admin configuration."""

from django.contrib import admin
from django.utils.html import format_html
from django.urls import reverse

from .models import (
    Course,
    CourseModule,
    Question,
    Enrollment,
    ModuleProgress,
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    AcademyStudent,
    CVDocument,
)


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "catalog_code",
        "category",
        "audience",
        "passing_score",
        "status",
        "launch_wave",
        "created_at",
    )
    list_filter = ("status", "category", "audience", "launch_wave", "created_at")
    search_fields = ("title", "catalog_code", "description")
    readonly_fields = ("created_at", "updated_at")
    date_hierarchy = "created_at"
    ordering = ("-created_at",)
    fieldsets = (
        ("Course Information", {
            "fields": ("title", "description", "catalog_code", "status")
        }),
        ("Category & Audience", {
            "fields": ("category", "audience")
        }),
        ("Exam Settings", {
            "fields": ("passing_score", "exam_duration_minutes", "randomize_questions")
        }),
        ("Certificate Settings", {
            "fields": ("certificate_template", "validity_months")
        }),
        ("Localization", {
            "fields": ("title_i18n", "description_i18n", "credential_notice_i18n")
        }),
        ("Approval", {
            "fields": ("launch_wave", "created_by", "created_at", "updated_at")
        }),
    )

    def save_model(self, request, obj, form, change):
        if not change:
            obj.created_by = request.user
        super().save_model(request, obj, form, change)


@admin.register(CourseModule)
class CourseModuleAdmin(admin.ModelAdmin):
    list_display = ("course", "title", "content_type", "duration_minutes", "order")
    list_filter = ("content_type", "course")
    search_fields = ("title", "content")
    readonly_fields = ("created_at",)
    ordering = ("course", "order", "id")
    fieldsets = (
        ("Module Information", {
            "fields": ("course", "title", "content_type", "order")
        }),
        ("Content", {
            "fields": ("content", "file", "url")
        }),
        ("Localization", {
            "fields": ("title_i18n", "content_i18n")
        }),
        ("Settings", {
            "fields": ("duration_minutes", "is_interactive", "created_at")
        }),
    )


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("course", "text", "question_type", "points", "order")
    list_filter = ("question_type", "course")
    search_fields = ("text",)
    readonly_fields = ()
    ordering = ("course", "order")
    fieldsets = (
        ("Question Information", {
            "fields": ("course", "text", "question_type", "order", "points")
        }),
        ("Answer", {
            "fields": ("correct_answer",)
        }),
        ("Choices (for MCQ)", {
            "fields": ("options",)
        }),
        ("Localization", {
            "fields": ("text_i18n", "options_i18n")
        }),
    )


@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ("user", "course", "status", "progress_pct", "due_date", "completed_at")
    list_filter = ("status", "due_date")
    search_fields = ("user__email", "course__title")
    readonly_fields = ("assigned_at", "updated_at")
    date_hierarchy = None
    ordering = ("-updated_at",)
    fieldsets = (
        ("Enrollment Information", {
            "fields": ("user", "course", "status", "progress_pct")
        }),
        ("Assignment", {
            "fields": ("assigned_by", "assigned_at")
        }),
        ("Timeline", {
            "fields": ("due_date", "completed_at", "updated_at")
        }),
        ("Settings", {
            "fields": ("preferred_language",)
        }),
    )


@admin.register(ModuleProgress)
class ModuleProgressAdmin(admin.ModelAdmin):
    list_display = ("enrollment", "module", "completed", "completed_at")
    list_filter = ("completed",)
    search_fields = ("enrollment__user__email", "module__title")
    readonly_fields = ("completed_at",)
    ordering = ("enrollment", "module")
    fieldsets = (
        ("Progress Information", {
            "fields": ("enrollment", "module", "completed")
        }),
        ("Timeline", {
            "fields": ("completed_at",)
        }),
    )


@admin.register(AssessmentAttempt)
class AssessmentAttemptAdmin(admin.ModelAdmin):
    list_display = ("enrollment", "started_at", "completed_at", "score_pct", "passed", "is_expired_display")
    list_filter = ("passed", "started_at", "completed_at")
    search_fields = ("enrollment__user__email",)
    readonly_fields = ("started_at", "completed_at", "expires_at", "question_ids", "score_pct", "passed", "answers")
    date_hierarchy = "started_at"
    ordering = ("-started_at",)
    fieldsets = (
        ("Attempt Information", {
            "fields": ("enrollment", "started_at", "completed_at", "expires_at")
        }),
        ("Results", {
            "fields": ("score_pct", "passed", "question_ids", "answers")
        }),
    )

    def is_expired_display(self, obj):
        return "Yes" if obj.is_expired() else "No"
    is_expired_display.boolean = True
    is_expired_display.short_description = "Expired"


@admin.register(Certificate)
class CertificateAdmin(admin.ModelAdmin):
    list_display = (
        "certificate_number",
        "learner_name",
        "course_title",
        "status",
        "digital_paid",
        "physical_paid",
        "issue_date",
        "expiration_date",
    )
    list_filter = ("status", "digital_paid", "physical_paid", "issue_date")
    search_fields = ("certificate_number", "learner_name", "course_title")
    readonly_fields = (
        "certificate_number",
        "verification_token",
        "learner_name",
        "course_title",
        "final_score_pct",
        "issue_date",
        "expiration_date",
        "created_at",
        "updated_at",
    )
    date_hierarchy = "issue_date"
    ordering = ("-created_at",)
    fieldsets = (
        ("Certificate Information", {
            "fields": ("certificate_number", "verification_token", "status")
        }),
        ("Learner Information", {
            "fields": ("enrollment", "learner_name", "course_title", "final_score_pct")
        }),
        ("Dates", {
            "fields": ("issue_date", "expiration_date")
        }),
        ("Payment Status", {
            "fields": ("digital_paid", "physical_paid", "reprint_count")
        }),
        ("Issuance", {
            "fields": ("issued_by",)
        }),
        ("Timestamps", {
            "fields": ("created_at", "updated_at")
        }),
    )
    actions = ["activate_certificates", "suspend_certificates", "revoke_certificates"]

    def activate_certificates(self, request, queryset):
        updated = queryset.update(status="active")
        self.message_user(request, f"{updated} certificate(s) activated.")
    activate_certificates.short_description = "Activate selected certificates"

    def suspend_certificates(self, request, queryset):
        updated = queryset.update(status="suspended")
        self.message_user(request, f"{updated} certificate(s) suspended.")
    suspend_certificates.short_description = "Suspend selected certificates"

    def revoke_certificates(self, request, queryset):
        updated = queryset.update(status="revoked")
        self.message_user(request, f"{updated} certificate(s) revoked.")
    revoke_certificates.short_description = "Revoke selected certificates"


@admin.register(CertificatePrintOrder)
class CertificatePrintOrderAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "certificate_number",
        "order_type",
        "order_type_display",
        "price_mru",
        "status",
        "payment_method",
        "ordered_by",
        "created_at",
    )
    list_filter = ("order_type", "status", "payment_method", "created_at")
    search_fields = ("certificate__certificate_number", "ordered_by__email")
    readonly_fields = (
        "payment_reference",
        "provider_reference",
        "receipt_number",
        "receipt_issued_at",
        "approved_by",
        "approved_at",
        "printed_by",
        "printed_at",
        "delivered_at",
        "created_at",
        "updated_at",
    )
    date_hierarchy = "created_at"
    ordering = ("-created_at",)
    fieldsets = (
        ("Order Information", {
            "fields": ("certificate", "order_type", "price_mru", "status")
        }),
        ("Payment", {
            "fields": ("payment_method", "payment_reference", "provider_reference")
        }),
        ("Delivery", {
            "fields": ("delivery_fee_mru", "delivery_fee_confirmed", "delivery_fee_confirmed_at")
        }),
        ("Timestamps", {
            "fields": ("receipt_number", "receipt_issued_at", "created_at", "updated_at")
        }),
        ("Authorization", {
            "fields": ("approved_by", "approved_at", "printed_by", "printed_at", "delivered_at")
        }),
    )
    actions = ["mark_as_paid", "mark_as_approved", "mark_as_printed", "mark_as_delivered"]

    def certificate_number(self, obj):
        return obj.certificate.certificate_number
    certificate_number.short_description = "Certificate"

    def ordered_by(self, obj):
        return obj.ordered_by.email
    ordered_by.short_description = "Ordered By"

    def order_type_display(self, obj):
        return obj.get_order_type_display()
    order_type_display.short_description = "Type"

    def mark_as_paid(self, request, queryset):
        from django.utils import timezone
        updated = 0
        for order in queryset.filter(status="pending_payment"):
            order.status = "paid"
            order.approved_by = request.user
            order.approved_at = timezone.now()
            order.save()
            updated += 1
        self.message_user(request, f"{updated} order(s) marked as paid.")
    mark_as_paid.short_description = "Mark selected orders as paid"

    def mark_as_approved(self, request, queryset):
        from django.utils import timezone
        updated = queryset.filter(status="paid").update(
            status="approved_for_print",
            approved_by=request.user,
            approved_at=timezone.now(),
        )
        self.message_user(request, f"{updated} order(s) approved for print.")
    mark_as_approved.short_description = "Approve selected orders for print"

    def mark_as_printed(self, request, queryset):
        from django.utils import timezone
        updated = queryset.filter(status="approved_for_print").update(
            status="printed",
            printed_by=request.user,
            printed_at=timezone.now(),
        )
        self.message_user(request, f"{updated} order(s) marked as printed.")
    mark_as_printed.short_description = "Mark selected orders as printed"

    def mark_as_delivered(self, request, queryset):
        from django.utils import timezone
        updated = queryset.filter(status="printed").update(
            status="delivered",
            delivered_at=timezone.now(),
        )
        self.message_user(request, f"{updated} order(s) marked as delivered.")
    mark_as_delivered.short_description = "Mark selected orders as delivered"


@admin.register(AcademyStudent)
class AcademyStudentAdmin(admin.ModelAdmin):
    list_display = ("student_number", "user", "full_name", "id_type", "registered_at")
    list_filter = ("id_type", "registered_at")
    search_fields = ("student_number", "user__email", "full_name")
    readonly_fields = ("student_number", "registered_at", "updated_at")
    date_hierarchy = "registered_at"
    ordering = ("-registered_at",)
    fieldsets = (
        ("Student Information", {
            "fields": ("student_number", "user")
        }),
        ("Identity", {
            "fields": ("id_type", "national_id_encrypted", "national_id_hash", "preferred_language")
        }),
        ("Timestamps", {
            "fields": ("registered_at", "updated_at")
        }),
    )


@admin.register(CVDocument)
class CVDocumentAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "status",
        "template",
        "language",
        "original_file_name",
        "created_at",
    )
    list_filter = ("status", "template", "language", "created_at")
    search_fields = ("user__email",)
    readonly_fields = ("original_file", "status", "created_at", "updated_at")
    date_hierarchy = "created_at"
    ordering = ("-created_at",)
    fieldsets = (
        ("CV Information", {
            "fields": ("user", "original_file", "status")
        }),
        ("Settings", {
            "fields": ("template", "language")
        }),
        ("Timestamps", {
            "fields": ("created_at", "updated_at")
        }),
    )

    def original_file_name(self, obj):
        return obj.original_file.name.split("/")[-1] if obj.original_file else "-"
    original_file_name.short_description = "File Name"
