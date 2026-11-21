"""Phase 39 — YALA Academy views."""

import io

from django.contrib.auth import get_user_model
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from decimal import Decimal, InvalidOperation

from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from operations.report_export import export_csv
from notifications.services import send_push_notification
from security.services.audit_service import log_from_request
from security.models import AuditLog

from .academy_service import (
    AcademyIssuanceError,
    PrintOrderError,
    apply_print_payment_confirmation,
    apply_print_payment_failure,
    approve_print_order as approve_print_order_service,
    assign_course_to_user,
    audiences_for_user,
    build_academy_dashboard,
    build_department_progress_report,
    build_learning_dashboard,
    bulk_assign_by_audience,
    create_certificate_order,
    create_print_order,
    finalize_assessment,
    RetakeCooldownError,
    retake_blocked_until,
    issue_certificate_for_enrollment,
    mark_order_delivered as mark_order_delivered_service,
    mark_order_printed as mark_order_printed_service,
    questions_for_attempt,
    reinstate_certificate as reinstate_certificate_service,
    reject_print_order as reject_print_order_service,
    revoke_certificate as revoke_certificate_service,
    start_assessment_for_enrollment,
    _maybe_complete_enrollment,
)
from . import academy_service
from academy.services import certificate_pdf as certificate_pdf_service
from .models import (
    AcademyStudent,
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    Course,
    CVDocument,
    CVPayment,
    CourseModule,
    Enrollment,
    ModuleProgress,
    Question,
)
from .permissions import (
    IsAcademyAdmin,
    IsAcademyPrintApprover,
    IsCEOrAdmin,
    IsIdentityCustodian,
)
from .serializers import (
    AcademyStudentSerializer,
    AssessmentAttemptSerializer,
    AssessmentStartSerializer,
    CertificateSerializer,
    CourseListSerializer,
    CourseModuleSerializer,
    CourseSerializer,
    EnrollmentSerializer,
    PrintOrderSerializer,
    QuestionAdminSerializer,
    QuestionSerializer,
)

User = get_user_model()

# ── Phase 3.5 — mandatory student registration gate ───────────────────────────

from functools import wraps

from academy.services import certificate_pdf as certificate_pdf_service
from academy.services import registration_service
from academy.services.registration_service import RegistrationError

REGISTRATION_REQUIRED_BODY = {
    "detail": "Student registration is required before accessing Academy courses.",
    "code": "registration_required",
}


def require_academy_registration(view_func):
    """403 + ``registration_required`` until the learner's identity record exists."""

    @wraps(view_func)
    def _wrapped(request, *args, **kwargs):
        if not registration_service.is_registered(request.user):
            return Response(REGISTRATION_REQUIRED_BODY, status=status.HTTP_403_FORBIDDEN)
        return view_func(request, *args, **kwargs)

    return _wrapped


def _audit_admin(request, *, entity_type, entity_id, summary, details=None):
    log_from_request(
        request,
        action="admin_action",
        entity_type=entity_type,
        entity_id=str(entity_id),
        summary=summary,
        details=details or {},
    )


# ─── Learner views ────────────────────────────────────────────


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def learning_dashboard(request):
    return Response(build_learning_dashboard(request.user))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def my_enrollments(request):
    enrollments = Enrollment.objects.filter(user=request.user).select_related("course")
    return Response(EnrollmentSerializer(enrollments, many=True).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def available_courses(request):
    audiences = audiences_for_user(request.user)
    courses = Course.objects.filter(status="published")
    if audiences:
        # Phase 3 — "all"-audience courses (personal development, business,
        # society categories) are available to every learner.
        courses = courses.filter(audience__in=audiences | {"all"})
    return Response(CourseListSerializer(courses, many=True, context={"request": request}).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def course_detail(request, pk):
    course = get_object_or_404(Course, pk=pk, status="published")
    return Response(CourseSerializer(course, context={"request": request}).data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def complete_module(request, module_id):
    module = get_object_or_404(CourseModule, pk=module_id)
    enrollment, _ = Enrollment.objects.get_or_create(
        user=request.user,
        course=module.course,
        defaults={"status": "in_progress"},
    )
    progress, _ = ModuleProgress.objects.get_or_create(enrollment=enrollment, module=module)
    progress.completed = True
    progress.completed_at = timezone.now()
    progress.save()
    enrollment.update_progress()
    # Phase 3 — completing the last mandatory lesson may now satisfy the
    # certification gate (lessons complete + passing final assessment).
    _maybe_complete_enrollment(enrollment)
    log_from_request(
        request,
        action="module_complete",
        entity_type="enrollment",
        entity_id=str(enrollment.id),
        summary=f"Completed module {module.title}",
        details={"module_id": module.id},
    )
    return Response({"enrollment_id": enrollment.id, "progress_pct": enrollment.progress_pct})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def start_assessment(request, course_id):
    course = get_object_or_404(Course, pk=course_id, status="published")
    enrollment = get_object_or_404(Enrollment, user=request.user, course=course)
    try:
        attempt = start_assessment_for_enrollment(enrollment)
    except RetakeCooldownError as exc:
        retry_at = exc.retry_at
        remaining = max(int((retry_at - timezone.now()).total_seconds()), 0)
        # Server-authoritative: the client countdown is display-only; the next
        # attempt is rejected server-side until retry_at regardless of what
        # the browser sends.
        return Response(
            {
                "detail": str(exc),
                "code": "retake_cooldown",
                "retry_at": retry_at.isoformat(),
                "retry_after_seconds": remaining,
            },
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )
    data = AssessmentStartSerializer(attempt).data
    data["questions"] = QuestionSerializer(
        questions_for_attempt(attempt), many=True, context={"request": request}
    ).data
    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def submit_assessment(request, attempt_id):
    attempt = get_object_or_404(AssessmentAttempt, pk=attempt_id, enrollment__user=request.user)
    if attempt.completed_at:
        return Response({"detail": "Assessment already submitted."}, status=status.HTTP_400_BAD_REQUEST)
    if attempt.is_expired():
        finalize_assessment(attempt)
        return Response(
            {"detail": "Assessment time expired.", "attempt": AssessmentAttemptSerializer(attempt).data},
            status=status.HTTP_400_BAD_REQUEST,
        )
    attempt.answers = request.data.get("answers", {})
    attempt.save(update_fields=["answers"])
    finalize_assessment(attempt)
    log_from_request(
        request,
        action="assessment_submit",
        entity_type="assessment_attempt",
        entity_id=str(attempt.id),
        summary=f"Submitted assessment for {attempt.enrollment.course.title}",
        details={"score_pct": attempt.score_pct, "passed": attempt.passed},
    )
    return Response(AssessmentAttemptSerializer(attempt).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def my_certificates(request):
    certs = Certificate.objects.filter(enrollment__user=request.user).select_related("enrollment__course")
    return Response(CertificateSerializer(certs, many=True, context={"request": request}).data)


# ─── Phase 3 — catalog, verification, print orders ───────────────────────────


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def catalog(request):
    """Category-grouped catalog. `?category=` filters one category; `?lang=`
    localizes titles/descriptions (ar → fr → en fallback in the serializer).
    Only launched courses (launch_wave >= 1) that are published appear."""
    courses = Course.objects.filter(status="published", launch_wave__gte=1)
    category = str(request.query_params.get("category") or "").strip()
    if category:
        courses = courses.filter(category=category)
    groups = {}
    for course in courses.order_by("category", "launch_wave", "catalog_code"):
        groups.setdefault(course.category or "uncategorized", []).append(
            CourseListSerializer(course, context={"request": request}).data
        )
    return Response(
        {
            "categories": [
                {"code": code, "label": dict(Course.CATEGORY_CHOICES).get(code, code), "courses": items}
                for code, items in groups.items()
            ]
        }
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def verify_certificate(request, token=None):
    """PUBLIC certificate verification (QR deep-link or manual entry).

    Accepts either the unguessable verification_token (QR path / ?token=) or
    the printed certificate_number (?number=). Returns whitelisted fields
    only — no account, enrollment, or internal row identifiers. Status maps
    to Valid / Expired / Suspended / Revoked on the client."""
    number = str(request.query_params.get("number") or "").strip()
    if not token:
        token = str(request.query_params.get("token") or "").strip()
    qs = Certificate.objects.select_related("enrollment__user", "enrollment__course")
    cert = None
    if number:
        cert = qs.filter(certificate_number__iexact=number).first()
    elif token:
        cert = qs.filter(verification_token=token).first()
    else:
        return Response(
            {"detail": "Provide a certificate number or verification token."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if cert is None:
        return Response({"valid": False, "status": "not_found"}, status=status.HTTP_404_NOT_FOUND)
    return Response(
        {
            "valid": cert.status == "active" and cert.expiration_date >= timezone.localdate(),
            "status": "expired" if (cert.status == "active" and cert.expiration_date < timezone.localdate()) else cert.status,
            "learner_name": cert.learner_name,
            "course_title": cert.course_title,
            "certificate_number": cert.certificate_number,
            "issue_date": cert.issue_date,
            "expiration_date": cert.expiration_date,
            "final_score_pct": cert.final_score_pct,
        }
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def order_print_certificate(request, cert_id):
    cert = get_object_or_404(Certificate, pk=cert_id)
    try:
        order = create_print_order(
            certificate=cert,
            ordered_by=request.user,
            payment_method=str(request.data.get("payment_method") or "").strip().lower(),
        )
    except PrintOrderError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    log_from_request(
        request,
        action="print_order_create",
        entity_type="cert_print_order",
        entity_id=str(order.id),
        summary=f"Print order #{order.id} for certificate {cert.certificate_number}",
        details={"payment_method": order.payment_method, "price_mru": str(order.price_mru)},
    )
    return Response(PrintOrderSerializer(order, context={"request": request}).data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def my_print_orders(request):
    orders = CertificatePrintOrder.objects.filter(ordered_by=request.user).select_related("certificate")
    return Response(PrintOrderSerializer(orders, many=True, context={"request": request}).data)


# ─── Phase 3.5 — student registration ────────────────────────────────────────


@api_view(["GET", "POST", "PATCH"])
@permission_classes([IsAuthenticated])
def academy_register(request):
    """Mandatory student registration — one identity per account.

    GET returns the learner's own record (masked national ID). POST validates
    and creates it; the unique student number and encrypted ID are
    server-generated — learners never choose identifiers. PATCH updates only
    the student's preferred learning language (en/fr/ar) — progress, results
    and enrollment data are untouched by a language change.
    """
    existing = registration_service.student_for(request.user)

    if request.method == "PATCH":
        if existing is None:
            return Response(
                {"detail": "Student registration is required before accessing Academy courses.",
                 "code": "registration_required"},
                status=status.HTTP_403_FORBIDDEN,
            )
        lang = str(request.data.get("preferred_language") or "").strip().lower()
        if lang not in {"ar", "fr", "en"}:
            return Response(
                {"detail": "preferred_language must be 'ar', 'fr' or 'en'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if existing.preferred_language != lang:
            existing.preferred_language = lang
            existing.save(update_fields=["preferred_language", "updated_at"])
        data = AcademyStudentSerializer(existing).data
        data["registered"] = True
        return Response(data)

    if request.method == "GET":
        if existing is None:
            return Response({"registered": False})
        data = AcademyStudentSerializer(existing).data
        data["registered"] = True
        return Response(data)

    try:
        student, created = registration_service.register_student(
            request.user,
            first_name=request.data.get("first_name"),
            last_name=request.data.get("last_name"),
            date_of_birth=request.data.get("date_of_birth"),
            id_type=request.data.get("id_type"),
            national_id=request.data.get("national_id"),
        )
    except RegistrationError as exc:
        log_from_request(
            request,
            action="admin_action",
            entity_type="academy_student",
            entity_id=str(request.user.id),
            summary="Academy student registration rejected",
            details={"reason": str(exc)},
        )
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    preferred = str(request.data.get("preferred_language") or "").strip().lower()
    if preferred in {"ar", "fr", "en"} and student.preferred_language != preferred:
        student.preferred_language = preferred
        student.save(update_fields=["preferred_language", "updated_at"])

    if created:
        log_from_request(
            request,
            action="admin_action",
            entity_type="academy_student",
            entity_id=student.student_number,
            summary=f"Student {student.student_number} registered",
            details={"id_type": student.id_type},
        )
    data = AcademyStudentSerializer(student).data
    data["registered"] = True
    return Response(data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


# ─── Phase 3.5 — certificate purchase + PDF ──────────────────────────────────


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def purchase_certificate(request, cert_id):
    """Purchase a certificate: digital_pdf 250 / bundle 350 / upgrade +100 MRU."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    try:
        order = create_certificate_order(
            certificate=cert,
            ordered_by=request.user,
            payment_method=str(request.data.get("payment_method") or "").strip().lower(),
            order_type=str(request.data.get("order_type") or "").strip().lower(),
        )
    except PrintOrderError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    log_from_request(
        request,
        action="cert_order_create",
        entity_type="cert_print_order",
        entity_id=str(order.id),
        summary=f"{order.get_order_type_display()} order #{order.id} for {cert.certificate_number}",
        details={
            "order_type": order.order_type,
            "payment_method": order.payment_method,
            "price_mru": str(order.price_mru),
        },
    )
    return Response(PrintOrderSerializer(order, context={"request": request}).data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def certificate_pdf_download(request, cert_id):
    """Digital PDF certificate — requires a verified digital purchase.

    The document is generated server-side per request from the authorized
    template; only the holder with a paid digital entitlement may download.
    """
    cert = get_object_or_404(Certificate, pk=cert_id, enrollment__user=request.user)
    if cert.status != "active":
        return Response({"detail": "Certificate is not active."}, status=status.HTTP_400_BAD_REQUEST)
    if not cert.digital_paid:
        return Response(
            {"detail": "Purchase the digital certificate to download it.", "code": "payment_required"},
            status=status.HTTP_402_PAYMENT_REQUIRED,
        )
    from django.http import FileResponse
    import io

    payload = certificate_pdf_service.build_academy_certificate_pdf(cert)
    log_from_request(
        request,
        action="cert_pdf_download",
        entity_type="cert_print_order",
        entity_id=str(cert.id),
        summary=f"Digital certificate {cert.certificate_number} downloaded",
        details={"certificate_number": cert.certificate_number},
    )
    return FileResponse(
        io.BytesIO(payload),
        as_attachment=True,
        filename=f"{cert.certificate_number}.pdf",
        content_type="application/pdf",
    )


# ─── Phase 3.5 — admin: student registry + restricted identity access ────────


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def academy_students(request):
    """Student registry — masked national IDs; decryption needs the custodian tier."""
    students = AcademyStudent.objects.select_related("user")[:500]
    data = []
    for student in students:
        row = AcademyStudentSerializer(student).data
        row["user_id"] = student.user_id
        row["user_email"] = student.user.email
        data.append(row)
    return Response(data)


@api_view(["GET"])
@permission_classes([IsIdentityCustodian])
def academy_student_identity(request, student_id):
    """Decrypted national ID — CEO/Super Admin/HR only, every access audited."""
    from academy.services import identity_crypto

    student = get_object_or_404(AcademyStudent, pk=student_id)
    log_from_request(
        request,
        action="admin_action",
        entity_type="academy_student",
        entity_id=student.student_number,
        summary=f"National ID revealed for {student.student_number}",
        details={"id_type": student.id_type},
    )
    return Response(
        {
            "student_number": student.student_number,
            "id_type": student.id_type,
            "national_id": identity_crypto.decrypt_national_id(student.national_id_encrypted),
        }
    )


# ─── Admin views ──────────────────────────────────────────────


class CourseListCreateView(generics.ListCreateAPIView):
    queryset = Course.objects.all()
    serializer_class = CourseSerializer
    permission_classes = [IsAcademyAdmin]

    def perform_create(self, serializer):
        course = serializer.save(created_by=self.request.user)
        _audit_admin(
            self.request,
            entity_type="course",
            entity_id=course.id,
            summary=f"Created course {course.title}",
        )


class CourseDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Course.objects.all()
    serializer_class = CourseSerializer
    permission_classes = [IsAcademyAdmin]

    def perform_update(self, serializer):
        course = serializer.save()
        _audit_admin(
            self.request,
            entity_type="course",
            entity_id=course.id,
            summary=f"Updated course {course.title}",
        )

    def perform_destroy(self, instance):
        course_id = instance.id
        title = instance.title
        instance.delete()
        _audit_admin(
            self.request,
            entity_type="course",
            entity_id=course_id,
            summary=f"Deleted course {title}",
        )


class ModuleListCreateView(generics.ListCreateAPIView):
    queryset = CourseModule.objects.all()
    serializer_class = CourseModuleSerializer
    permission_classes = [IsAcademyAdmin]

    def perform_create(self, serializer):
        module = serializer.save()
        _audit_admin(
            self.request,
            entity_type="course_module",
            entity_id=module.id,
            summary=f"Created module {module.title}",
        )


class ModuleDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = CourseModule.objects.all()
    serializer_class = CourseModuleSerializer
    permission_classes = [IsAcademyAdmin]


class QuestionListCreateView(generics.ListCreateAPIView):
    queryset = Question.objects.all()
    permission_classes = [IsAcademyAdmin]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return QuestionAdminSerializer
        return QuestionSerializer

    def perform_create(self, serializer):
        question = serializer.save()
        _audit_admin(
            self.request,
            entity_type="question",
            entity_id=question.id,
            summary=f"Created question for course {question.course_id}",
        )


class QuestionDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Question.objects.all()
    serializer_class = QuestionAdminSerializer
    permission_classes = [IsAcademyAdmin]


class EnrollmentListCreateView(generics.ListCreateAPIView):
    queryset = Enrollment.objects.all()
    serializer_class = EnrollmentSerializer
    permission_classes = [IsAcademyAdmin]

    def perform_create(self, serializer):
        enrollment = serializer.save(assigned_by=self.request.user)
        _audit_admin(
            self.request,
            entity_type="enrollment",
            entity_id=enrollment.id,
            summary=f"Created enrollment for user {enrollment.user_id}",
        )


class EnrollmentDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Enrollment.objects.all()
    serializer_class = EnrollmentSerializer
    permission_classes = [IsAcademyAdmin]


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def assign_course(request):
    user_id = request.data.get("user_id")
    course_id = request.data.get("course_id")
    due_date = request.data.get("due_date")
    user = get_object_or_404(User, pk=user_id)
    course = get_object_or_404(Course, pk=course_id)
    enrollment, created = assign_course_to_user(
        user=user,
        course=course,
        assigned_by=request.user,
        due_date=due_date,
    )
    _audit_admin(
        request,
        entity_type="enrollment",
        entity_id=enrollment.id,
        summary=f"Assigned course {course.title} to {user.email}",
        details={"created": created},
    )
    return Response(EnrollmentSerializer(enrollment).data)


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def bulk_assign_course(request):
    course_id = request.data.get("course_id")
    due_date = request.data.get("due_date")
    course = get_object_or_404(Course, pk=course_id)
    result = bulk_assign_by_audience(course=course, assigned_by=request.user, due_date=due_date)
    _audit_admin(
        request,
        entity_type="course",
        entity_id=course.id,
        summary=f"Bulk assigned course {course.title}",
        details=result,
    )
    return Response(result)


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def issue_certificate(request, enrollment_id):
    """Manual issuance — the same server-side gate as automatic issuance:
    all mandatory lessons completed AND a passing (>=80%) final assessment.
    Never issue solely because a learner or admin asks."""
    enrollment = get_object_or_404(Enrollment, pk=enrollment_id)
    try:
        cert = issue_certificate_for_enrollment(enrollment, issued_by=request.user)
    except AcademyIssuanceError as exc:
        _audit_admin(
            request,
            entity_type="certificate",
            entity_id=enrollment_id,
            summary=f"Blocked certificate issuance for enrollment {enrollment_id}",
            details={"reason": str(exc)},
        )
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    _audit_admin(
        request,
        entity_type="certificate",
        entity_id=cert.id,
        summary=f"Issued certificate for enrollment {enrollment_id}",
        details={"certificate_number": cert.certificate_number},
    )
    return Response(CertificateSerializer(cert, context={"request": request}).data)


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def suspend_certificate(request, cert_id):
    cert = get_object_or_404(Certificate, pk=cert_id)
    cert.status = "suspended"
    cert.save(update_fields=["status", "updated_at"])
    send_push_notification(
        cert.enrollment.user_id,
        "Certification suspended",
        f"Your certificate for {cert.enrollment.course.title} has been suspended.",
    )
    _audit_admin(
        request,
        entity_type="certificate",
        entity_id=cert.id,
        summary=f"Suspended certificate {cert.certificate_number}",
    )
    return Response(CertificateSerializer(cert).data)


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def revoke_certificate(request, cert_id):
    """One-way revocation — permanently invalidates the certificate; public
    verification reports it as revoked."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    previous = cert.status
    revoke_certificate_service(cert=cert)
    _audit_admin(
        request,
        entity_type="certificate",
        entity_id=cert.id,
        summary=f"Revoked certificate {cert.certificate_number}",
        details={"previous_status": previous, "reason": str(request.data.get("reason") or "")},
    )
    return Response(CertificateSerializer(cert, context={"request": request}).data)


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def reinstate_certificate(request, cert_id):
    cert = get_object_or_404(Certificate, pk=cert_id)
    try:
        reinstate_certificate_service(cert=cert)
    except AcademyIssuanceError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    _audit_admin(
        request,
        entity_type="certificate",
        entity_id=cert.id,
        summary=f"Reinstated certificate {cert.certificate_number}",
    )
    return Response(CertificateSerializer(cert, context={"request": request}).data)


# ─── Phase 3 — print-order admin queue ───────────────────────────────────────


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_print_orders(request):
    orders = CertificatePrintOrder.objects.select_related(
        "certificate", "ordered_by", "approved_by"
    )
    order_status = str(request.query_params.get("status") or "").strip()
    if order_status:
        orders = orders.filter(status=order_status)
    return Response(PrintOrderSerializer(orders, many=True, context={"request": request}).data)


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def admin_propose_delivery_fee(request, order_id):
    """Staff quotes a physical-delivery fee — always separate from the
    certificate price and chargeable only after customer confirmation."""
    from .academy_service import propose_delivery_fee

    order = get_object_or_404(CertificatePrintOrder, pk=order_id)
    try:
        order = propose_delivery_fee(
            order=order,
            fee_mru=request.data.get("delivery_fee_mru", 0),
            proposed_by=request.user,
        )
    except PrintOrderError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    _audit_admin(
        request,
        entity_type="cert_print_order",
        entity_id=order.id,
        summary=f"Delivery fee {order.delivery_fee_mru} MRU quoted on order #{order.id}",
        details={"delivery_fee_mru": str(order.delivery_fee_mru)},
    )
    return Response(PrintOrderSerializer(order, context={"request": request}).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def order_receipt(request, order_id):
    """Payment receipt — issued only after verified payment confirmation."""
    order = get_object_or_404(
        CertificatePrintOrder.objects.select_related("certificate"),
        pk=order_id,
        ordered_by=request.user,
    )
    if not order.receipt_number:
        return Response(
            {"detail": "Receipt is available after payment is confirmed."},
            status=status.HTTP_404_NOT_FOUND,
        )
    cert = order.certificate
    return Response({
        "receipt_number": order.receipt_number,
        "issued_at": order.receipt_issued_at,
        "order_id": order.id,
        "order_type": order.order_type,
        "order_type_display": order.get_order_type_display(),
        "certificate_number": cert.certificate_number,
        "course_title": cert.course_title,
        "learner_name": cert.learner_name,
        "amount_mru": str(order.price_mru),
        "delivery_fee_mru": str(order.delivery_fee_mru),
        "delivery_fee_confirmed": order.delivery_fee_confirmed,
        "payment_method": order.get_payment_method_display(),
        "payment_reference": order.payment_reference,
        "provider_reference": order.provider_reference,
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@require_academy_registration
def confirm_order_delivery_fee(request, order_id):
    """Customer confirms the quoted delivery fee — required before any
    delivery charge may be applied."""
    from .academy_service import confirm_delivery_fee

    order = get_object_or_404(
        CertificatePrintOrder, pk=order_id, ordered_by=request.user
    )
    try:
        order = confirm_delivery_fee(order=order, confirmed_by=request.user)
    except PrintOrderError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    log_from_request(
        request,
        action="cert_order_delivery_fee_confirm",
        entity_type="cert_print_order",
        entity_id=str(order.id),
        summary=f"Delivery fee {order.delivery_fee_mru} MRU confirmed on order #{order.id}",
        details={"delivery_fee_mru": str(order.delivery_fee_mru)},
    )
    return Response(PrintOrderSerializer(order, context={"request": request}).data)


def _transition(request, order_id, service_fn, summary_tmpl, **kwargs):
    order = get_object_or_404(CertificatePrintOrder, pk=order_id)
    try:
        order = service_fn(order=order, **kwargs)
    except PrintOrderError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    _audit_admin(
        request,
        entity_type="cert_print_order",
        entity_id=order.id,
        summary=summary_tmpl.format(order=order),
        details={"status": order.status},
    )
    return Response(PrintOrderSerializer(order, context={"request": request}).data)


@api_view(["POST"])
@permission_classes([IsAcademyPrintApprover])
def approve_order(request, order_id):
    return _transition(
        request,
        order_id,
        approve_print_order_service,
        "Approved print order #{order.id} for printing",
        approved_by=request.user,
    )


@api_view(["POST"])
@permission_classes([IsAcademyPrintApprover])
def reject_order(request, order_id):
    return _transition(
        request,
        order_id,
        reject_print_order_service,
        "Rejected print order #{order.id}",
        reason=str(request.data.get("reason") or ""),
    )


@api_view(["POST"])
@permission_classes([IsAcademyPrintApprover])
def mark_order_printed(request, order_id):
    return _transition(
        request,
        order_id,
        mark_order_printed_service,
        "Marked print order #{order.id} as printed",
        printed_by=request.user,
    )


@api_view(["POST"])
@permission_classes([IsAcademyPrintApprover])
def mark_order_delivered(request, order_id):
    return _transition(
        request,
        order_id,
        mark_order_delivered_service,
        "Marked print order #{order.id} as delivered",
    )


# ─── Phase 3 — payment webhook (sandbox providers only) ──────────────────────


@api_view(["POST"])
@permission_classes([AllowAny])
def print_order_payment_webhook(request, provider_code):
    """Signature-verified provider callback — the ONLY path that may move an
    order to `paid`. Reuses payments.provider_security.verify_webhook (HMAC +
    configured secret; fail-closed). In the current sandbox/mock mode the mock
    adapters produce verified events; no live payment activation is implied."""
    from payments.provider_security import WebhookRejected, verify_webhook

    body = request.body
    headers = {key: value for key, value in request.headers.items()}
    try:
        verification = verify_webhook(str(provider_code).lower(), body=body, headers=headers)
    except WebhookRejected as exc:
        return Response({"detail": exc.reason}, status=exc.status_code)
    except KeyError:
        return Response({"detail": "unknown provider"}, status=status.HTTP_404_NOT_FOUND)

    if not verification.verified:
        return Response({"detail": verification.reason or "webhook unverified"}, status=status.HTTP_403_FORBIDDEN)

    event = verification.event or {}
    payment_reference = str(event.get("payment_reference") or event.get("reference") or "")
    event_status = str(event.get("status") or "").lower()
    try:
        amount = Decimal(str(event.get("amount")))
    except (InvalidOperation, TypeError):
        amount = None

    order = CertificatePrintOrder.objects.filter(payment_reference=payment_reference).first()
    if order is None:
        return Response({"detail": "unknown payment_reference"}, status=status.HTTP_404_NOT_FOUND)

    if amount is not None and amount != order.price_mru:
        return Response({"detail": "amount mismatch"}, status=status.HTTP_400_BAD_REQUEST)

    if event_status in {"completed", "succeeded", "success", "paid"}:
        apply_print_payment_confirmation(order=order, provider_reference=str(event.get("provider_reference") or ""))
        outcome = "paid"
    elif event_status in {"failed", "rejected", "cancelled"}:
        apply_print_payment_failure(order=order)
        outcome = "payment_failed"
    else:
        return Response({"detail": f"unsupported event status '{event_status}'"}, status=status.HTTP_400_BAD_REQUEST)

    log_from_request(
        request,
        action="print_payment_webhook",
        entity_type="cert_print_order",
        entity_id=str(order.id),
        summary=f"Print-order payment {outcome} via {verification.provider} ({verification.mode})",
        details={
            "provider": verification.provider,
            "mode": verification.mode,
            "environment": verification.environment,
            "payment_reference": payment_reference,
            "amount": str(amount) if amount is not None else "",
        },
    )
    return Response({"status": outcome, "order_id": order.id})


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def academy_results(request):
    attempts = AssessmentAttempt.objects.select_related("enrollment__user", "enrollment__course")
    return Response(AssessmentAttemptSerializer(attempts, many=True).data)


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_certificates(request):
    certs = Certificate.objects.select_related("enrollment__user", "enrollment__course")
    return Response(CertificateSerializer(certs, many=True).data)


# ─── Reports & CEO dashboard ──────────────────────────────────


@api_view(["GET"])
@permission_classes([IsCEOrAdmin])
def academy_dashboard(request):
    return Response(build_academy_dashboard())


@api_view(["GET"])
@permission_classes([IsCEOrAdmin])
def academy_training_report(request):
    enrollments = Enrollment.objects.select_related("user", "course")
    payload = {
        "total": enrollments.count(),
        "by_status": {
            status_code: Enrollment.objects.filter(status=status_code).count()
            for status_code, _ in Enrollment.STATUS_CHOICES
        },
        "details": EnrollmentSerializer(enrollments, many=True).data,
    }
    export_format = request.query_params.get("export_format")
    if export_format == "csv":
        rows = [
            {
                "user": e.user.email,
                "course": e.course.title,
                "status": e.status,
                "progress_pct": e.progress_pct,
                "due_date": e.due_date,
                "completed_at": e.completed_at,
            }
            for e in enrollments
        ]
        _audit_admin(
            request,
            entity_type="report",
            entity_id="training",
            summary="Exported academy training report (csv)",
        )
        return HttpResponse(export_csv(rows), content_type="text/csv", headers={
            "Content-Disposition": 'attachment; filename="academy-training-report.csv"',
        })
    return Response(payload)


@api_view(["GET"])
@permission_classes([IsCEOrAdmin])
def academy_certification_report(request):
    certs = Certificate.objects.select_related("enrollment__user", "enrollment__course")
    return Response(
        {
            "total": certs.count(),
            "active": certs.filter(status="active").count(),
            "expired": certs.filter(status="expired").count(),
            "suspended": certs.filter(status="suspended").count(),
            "certificates": CertificateSerializer(certs, many=True).data,
        }
    )


@api_view(["GET"])
@permission_classes([IsCEOrAdmin])
def expired_certifications_report(request):
    today = timezone.localdate()
    expired = Certificate.objects.filter(expiration_date__lt=today)
    return Response(
        {
            "count": expired.count(),
            "certificates": CertificateSerializer(expired, many=True).data,
        }
    )


@api_view(["GET"])
@permission_classes([IsCEOrAdmin])
def department_progress_report(request):
    return Response(build_department_progress_report())


# ─── CV & Resume Builder (150 MRU per CV — CEO-approved) ─────────────────────

CV_PROVIDERS = {"bankily", "masravi", "masrvi", "sedad"}
CV_MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def _cv_owned(request, pk) -> CVDocument:
    """Owner-scoped lookup — another user's CV is indistinguishable from absent."""
    return get_object_or_404(CVDocument, pk=pk, user=request.user)


def _cv_price() -> str:
    from academy.services.cv_service import CV_PRICE_MRU

    return f"{CV_PRICE_MRU:.2f}"


def _audit_cv(request, *, action, entity_type, entity_id, summary, details=None):
    log_from_request(
        request,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else "",
        summary=summary,
        details=details or {},
    )


def _cv_provider_key(code: str) -> str:
    key = (code or "").strip().lower()
    return "masravi" if key == "masrvi" else key


def _cv_payload(cv: CVDocument) -> dict:
    return {
        "id": cv.id,
        "cv_number": cv.cv_number,
        "original_filename": cv.original_filename,
        "file_format": cv.file_format,
        "template": cv.template,
        "language": cv.language,
        "status": cv.status,
        "paid": cv.status == "paid",
        "extracted_data": cv.extracted_data,
        "created_at": cv.created_at,
        "price_mru": _cv_price(),
    }


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def cv_upload(request):
    """Upload a PDF/DOCX CV → extract + organize. Free; payment only gates the
    final professional PDF download."""
    from academy.services.cv_extract import MAX_UPLOAD_BYTES, CVExtractError, extract_and_organize

    upload = request.FILES.get("file")
    if upload is None:
        return Response({"detail": "file is required"}, status=status.HTTP_400_BAD_REQUEST)
    ext = upload.name.rsplit(".", 1)[-1].lower() if "." in upload.name else ""
    if ext not in {"pdf", "docx"}:
        return Response({"detail": "only PDF or DOCX accepted"}, status=status.HTTP_400_BAD_REQUEST)
    if upload.size > MAX_UPLOAD_BYTES:
        return Response({"detail": "file exceeds 5 MB limit"}, status=status.HTTP_400_BAD_REQUEST)
    header = upload.read(8)
    upload.seek(0)
    if ext == "pdf" and not header.startswith(b"%PDF"):
        return Response({"detail": "file is not a PDF"}, status=status.HTTP_400_BAD_REQUEST)
    if ext == "docx" and not header.startswith(b"PK"):
        return Response({"detail": "file is not a DOCX"}, status=status.HTTP_400_BAD_REQUEST)

    cv = CVDocument.objects.create(
        user=request.user,
        original_file=upload,
        original_filename=upload.name[:255],
        file_format=ext,
    )
    try:
        with cv.original_file.open("rb") as fh:
            cv.extracted_data = extract_and_organize(fh, ext)
        cv.save(update_fields=["extracted_data"])
    except CVExtractError as exc:
        cv.extracted_data = {"name": "", "emails": [], "phones": [], "sections": {}, "other": []}
        cv.save(update_fields=["extracted_data"])
        detail = str(exc)
    else:
        detail = ""

    _audit_cv(
        request, action="document_generated", entity_type="cv_document", entity_id=cv.id,
        summary=f"CV uploaded ({cv.cv_number})",
        details={"filename": cv.original_filename, "format": ext, "extract_error": bool(detail)},
    )
    payload = _cv_payload(cv)
    if detail:
        payload["extract_warning"] = detail
    return Response(payload, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def cv_list(request):
    cvs = CVDocument.objects.filter(user=request.user)
    return Response({"cvs": [_cv_payload(cv) for cv in cvs], "price_mru": _cv_price()})


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def cv_detail(request, pk):
    cv = _cv_owned(request, pk)
    if request.method == "DELETE":
        cv_number = cv.cv_number
        cv.original_file.delete(save=False)
        cv.delete()
        _audit_cv(
            request, action="admin_action", entity_type="cv_document", entity_id=pk,
            summary=f"CV deleted by owner ({cv_number})", details={},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
    if request.method == "PATCH":
        for field in ("template", "language"):
            value = request.data.get(field)
            if value is not None:
                valid = dict(CVDocument.TEMPLATE_CHOICES if field == "template" else CVDocument.LANGUAGE_CHOICES)
                if value not in valid:
                    return Response({"detail": f"invalid {field}"}, status=status.HTTP_400_BAD_REQUEST)
                setattr(cv, field, value)
        if "extracted_data" in request.data:
            data = request.data["extracted_data"]
            if not isinstance(data, dict):
                return Response({"detail": "extracted_data must be an object"}, status=status.HTTP_400_BAD_REQUEST)
            cv.extracted_data = data
        cv.save()
    return Response(_cv_payload(cv))


def _render_cv(cv: CVDocument, *, watermark: bool):
    from django.http import FileResponse

    from academy.services.cv_pdf import generate_cv_pdf

    pdf = generate_cv_pdf(
        cv.extracted_data, template=cv.template, language=cv.language, watermark=watermark
    )
    filename = f"{cv.cv_number}{'-preview' if watermark else ''}.pdf"
    return FileResponse(io.BytesIO(pdf), as_attachment=True, filename=filename, content_type="application/pdf")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def cv_preview(request, pk):
    """Free watermarked preview — the professional PDF stays locked until payment."""
    cv = _cv_owned(request, pk)
    _audit_cv(
        request, action="document_generated", entity_type="cv_document", entity_id=cv.id,
        summary=f"CV preview generated ({cv.cv_number})",
        details={"template": cv.template, "language": cv.language, "watermark": True},
    )
    return _render_cv(cv, watermark=True)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def cv_pay(request, pk):
    """Create (or re-use) the pending payment for this CV — 150 MRU fixed
    server-side; the client can never set the amount."""
    from academy.services.cv_service import CVPaymentError, create_cv_payment

    cv = _cv_owned(request, pk)
    provider = str(request.data.get("provider") or "").lower()
    if provider not in CV_PROVIDERS:
        return Response({"detail": "provider must be bankily, masravi or sedad"}, status=status.HTTP_400_BAD_REQUEST)
    try:
        payment, created = create_cv_payment(cv=cv, ordered_by=request.user, provider=provider)
    except CVPaymentError as exc:
        return Response({"detail": str(exc), "code": "already_paid"}, status=status.HTTP_400_BAD_REQUEST)
    _audit_cv(
        request, action="payment_change", entity_type="cv_payment", entity_id=payment.id,
        summary=f"CV payment {'created' if created else 're-used'} ({payment.payment_reference})",
        details={"cv": cv.cv_number, "provider": payment.provider, "amount": str(payment.price_mru)},
    )
    return Response(
        {
            "payment_reference": payment.payment_reference,
            "amount": str(payment.price_mru),
            "currency": "MRU",
            "provider": payment.provider,
            "status": payment.status,
            "created": created,
        },
        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
    )


def _refuse_cv_webhook(request, *, payment, summary, detail, code=status.HTTP_400_BAD_REQUEST):
    _audit_cv(
        request, action="payment_change", entity_type="cv_payment",
        entity_id=getattr(payment, "id", "") or "",
        summary=summary,
        details={"reason": detail},
    )
    return Response({"detail": detail}, status=code)


@api_view(["POST"])
@permission_classes([AllowAny])
def cv_payment_webhook(request, provider_code):
    """Signature-verified provider callback — the ONLY path to `paid`.

    Live Bankily/Masravi/Sedad settlement stays off unless CV_PAYMENTS_LIVE is
    set. Mock and sandbox confirmations are accepted only after the signature,
    provider, and 150 MRU amount all match. Omitting the amount does not unlock
    a download.
    """
    from django.conf import settings as django_settings

    from academy.services.cv_service import (
        CVPaymentError,
        apply_cv_payment_confirmation,
        apply_cv_payment_failure,
    )
    from payments.providers import MODE_LIVE, MODE_MOCK, MODE_SANDBOX
    from payments.provider_security import WebhookRejected, verify_webhook

    body = request.body
    headers = {key: value for key, value in request.headers.items()}
    incoming = _cv_provider_key(str(provider_code))
    try:
        verification = verify_webhook(str(provider_code).lower(), body=body, headers=headers)
    except WebhookRejected as exc:
        _audit_cv(
            request, action="payment_change", entity_type="cv_payment", entity_id="",
            summary=f"CV payment webhook rejected ({incoming})",
            details={"reason": exc.reason},
        )
        return Response({"detail": exc.reason}, status=exc.status_code)
    except KeyError:
        return Response({"detail": "unknown provider"}, status=status.HTTP_404_NOT_FOUND)

    event = verification.event or {}
    payment_reference = str(event.get("payment_reference") or event.get("reference") or "")
    event_status = str(event.get("status") or "").lower()
    try:
        amount = Decimal(str(event.get("amount")))
    except (InvalidOperation, TypeError):
        amount = None

    payment = CVPayment.objects.filter(payment_reference=payment_reference).first()
    if payment is None:
        return Response({"detail": "unknown payment_reference"}, status=status.HTTP_404_NOT_FOUND)
    if _cv_provider_key(verification.provider) != _cv_provider_key(payment.provider) or incoming != _cv_provider_key(payment.provider):
        return _refuse_cv_webhook(
            request, payment=payment, summary=f"CV payment provider mismatch ({payment.payment_reference})",
            detail="provider mismatch",
        )
    if amount is None or amount != payment.price_mru:
        return _refuse_cv_webhook(
            request, payment=payment, summary=f"CV payment amount rejected ({payment.payment_reference})",
            detail="amount mismatch" if amount is not None else "amount required",
        )
    staging_mode = verification.mode in {MODE_MOCK, MODE_SANDBOX}
    live_allowed = verification.mode == MODE_LIVE and django_settings.CV_PAYMENTS_LIVE
    if not staging_mode and not live_allowed:
        return _refuse_cv_webhook(
            request, payment=payment,
            summary=f"CV live payment blocked ({payment.payment_reference})",
            detail="live CV payments are not activated",
            code=status.HTTP_403_FORBIDDEN,
        )

    if event_status in {"completed", "succeeded", "success", "paid"}:
        try:
            apply_cv_payment_confirmation(
                payment=payment, provider_reference=str(event.get("provider_reference") or "")
            )
        except CVPaymentError as exc:
            return _refuse_cv_webhook(
                request, payment=payment,
                summary=f"CV payment confirmation reused ({payment.payment_reference})",
                detail=str(exc),
                code=status.HTTP_409_CONFLICT,
            )
        outcome = "paid"
    elif event_status in {"failed", "rejected", "cancelled"}:
        apply_cv_payment_failure(payment=payment)
        outcome = "payment_failed"
    else:
        return Response({"detail": f"unsupported event status '{event_status}'"}, status=status.HTTP_400_BAD_REQUEST)

    _audit_cv(
        request, action="payment_change", entity_type="cv_payment", entity_id=payment.id,
        summary=f"CV payment {outcome} via {verification.provider} ({verification.mode})",
        details={
            "provider": verification.provider,
            "mode": verification.mode,
            "payment_reference": payment_reference,
            "amount": str(amount),
            "cv": payment.cv.cv_number,
        },
    )
    return Response({"status": outcome})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def cv_download(request, pk):
    """Paid-CV download — 402 until the verified webhook flips the entitlement;
    re-downloads of an already-paid CV are always free."""
    cv = _cv_owned(request, pk)
    if cv.status != "paid":
        return Response(
            {"detail": "payment required", "code": "payment_required", "price_mru": _cv_price()},
            status=status.HTTP_402_PAYMENT_REQUIRED,
        )
    _audit_cv(
        request, action="document_generated", entity_type="cv_document", entity_id=cv.id,
        summary=f"CV PDF downloaded ({cv.cv_number})",
        details={"template": cv.template, "language": cv.language, "watermark": False},
    )
    return _render_cv(cv, watermark=False)


# ─── Phase 3.5 — Admin Certificate Management Endpoints ─────────────────────


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_certificate_overview(request):
    """Certificate statistics — active/pending/total counts."""
    total = Certificate.objects.count()
    active = Certificate.objects.filter(status="active").count()
    
    return Response({
        "total": total,
        "active": active,
        "expired": Certificate.objects.filter(status="expired").count(),
        "suspended": Certificate.objects.filter(status="suspended").count(),
        "revoked": Certificate.objects.filter(status="revoked").count(),
    })


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_eligible_students(request):
    """Eligible students — completed courses, passed exams."""
    from academy.academy_service import all_modules_completed, has_passing_attempt
    
    eligible = []
    enrollments = Enrollment.objects.select_related("user", "course").filter(
        course__isnull=False
    )
    
    for enrollment in enrollments:
        if all_modules_completed(enrollment) and has_passing_attempt(enrollment):
            has_certificate = hasattr(enrollment, "certificate")
            eligible.append({
                "enrollment_id": enrollment.id,
                "user": {
                    "id": enrollment.user.id,
                    "email": enrollment.user.email,
                    "full_name": enrollment.user.get_full_name() or enrollment.user.email,
                },
                "course": {
                    "id": enrollment.course.id,
                    "title": enrollment.course.title,
                    "code": enrollment.course.code,
                },
                "progress_pct": enrollment.progress_pct,
                "completed_at": enrollment.completed_at,
                "final_score_pct": enrollment.attempts.filter(passed=True).order_by("-score_pct").first().score_pct if enrollment.attempts.filter(passed=True).exists() else None,
                "has_certificate": has_certificate,
            })
    
    return Response({
        "total": len(eligible),
        "students": eligible,
    })


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_pending_certificates(request):
    """Pending issuance — enrollments that are eligible but don't have certificates yet."""
    from academy.academy_service import all_modules_completed, has_passing_attempt
    
    pending = []
    enrollments = Enrollment.objects.select_related("user", "course").filter(
        course__isnull=False
    )
    
    for enrollment in enrollments:
        if all_modules_completed(enrollment) and has_passing_attempt(enrollment):
            if not hasattr(enrollment, "certificate"):
                pending.append({
                    "enrollment_id": enrollment.id,
                    "user": {
                        "id": enrollment.user.id,
                        "email": enrollment.user.email,
                        "full_name": enrollment.user.get_full_name() or enrollment.user.email,
                    },
                    "course": {
                        "id": enrollment.course.id,
                        "title": enrollment.course.title,
                        "code": enrollment.course.code,
                    },
                    "progress_pct": enrollment.progress_pct,
                    "completed_at": enrollment.completed_at,
                    "final_score_pct": enrollment.attempts.filter(passed=True).order_by("-score_pct").first().score_pct if enrollment.attempts.filter(passed=True).exists() else None,
                })
    
    return Response({
        "total": len(pending),
        "pending_certificates": pending,
    })


@api_view(["POST"])
@permission_classes([IsAcademyAdmin])
def admin_generate_certificate(request):
    """Manual generation for completed enrollments."""
    from academy.academy_service import issue_certificate_for_enrollment, all_modules_completed, has_passing_attempt
    
    enrollment_id = request.data.get("enrollment_id")
    if not enrollment_id:
        return Response(
            {"detail": "enrollment_id is required"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    enrollment = get_object_or_404(Enrollment, pk=enrollment_id)
    
    if not all_modules_completed(enrollment):
        return Response(
            {"detail": "All mandatory lessons must be completed before issuing a certificate."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    if not has_passing_attempt(enrollment):
        return Response(
            {"detail": "A passing final assessment (>= 80%) is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    if hasattr(enrollment, "certificate"):
        return Response(
            {"detail": "Certificate already exists for this enrollment."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    try:
        cert = issue_certificate_for_enrollment(enrollment, issued_by=request.user)
        _audit_admin(
            request,
            entity_type="certificate",
            entity_id=cert.id,
            summary=f"Manually issued certificate for enrollment {enrollment_id}",
            details={"certificate_number": cert.certificate_number},
        )
        return Response(CertificateSerializer(cert, context={"request": request}).data, status=status.HTTP_201_CREATED)
    except AcademyIssuanceError as exc:
        _audit_admin(
            request,
            entity_type="certificate",
            entity_id=enrollment_id,
            summary=f"Failed to manually issue certificate for enrollment {enrollment_id}",
            details={"reason": str(exc)},
        )
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_certificate_preview(request, cert_id):
    """PDF preview for certificate."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    
    try:
        pdf_bytes = certificate_pdf_service.build_academy_certificate_pdf(cert)
        return HttpResponse(
            pdf_bytes,
            content_type="application/pdf",
            headers={
                "Content-Disposition": f'inline; filename="{cert.certificate_number}-preview.pdf"',
            },
        )
    except Exception as exc:
        return Response(
            {"detail": f"Failed to generate PDF preview: {str(exc)}"},
            status=status.HTTP_400_BAD_REQUEST,
        )


@api_view(["POST"])
@permission_classes([IsCEOrAdmin])
def admin_certificate_approve(request, cert_id):
    """Approve issuance (CEO approval) for manual certificate issuance."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    
    previous_status = cert.status
    
    if cert.status == "active":
        return Response(
            {"detail": "Certificate is already active."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    cert.status = "active"
    cert.save(update_fields=["status", "updated_at"])
    
    _audit_admin(
        request,
        entity_type="certificate",
        entity_id=cert.id,
        summary=f"Approved certificate issuance for {cert.certificate_number}",
        details={"previous_status": previous_status, "approved_by": request.user.email},
    )
    
    send_push_notification(
        cert.enrollment.user_id,
        "Certificate approved",
        f"Your certificate for {cert.enrollment.course.title} has been approved.",
    )
    
    return Response(CertificateSerializer(cert, context={"request": request}).data)


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_certificate_download(request, cert_id):
    """Digital download (admin) — bypass payment check for admin access."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    
    if cert.status != "active":
        return Response(
            {"detail": "Certificate is not active and cannot be downloaded."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    try:
        pdf_bytes = certificate_pdf_service.build_academy_certificate_pdf(cert)
        _audit_admin(
            request,
            entity_type="certificate",
            entity_id=cert.id,
            summary=f"Admin downloaded certificate {cert.certificate_number}",
            details={"requested_by": request.user.email},
        )
        return HttpResponse(
            pdf_bytes,
            content_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{cert.certificate_number}.pdf"',
            },
        )
    except Exception as exc:
        return Response(
            {"detail": f"Failed to generate PDF: {str(exc)}"},
            status=status.HTTP_400_BAD_REQUEST,
        )


@api_view(["GET"])
@permission_classes([IsAcademyAdmin])
def admin_certificate_history(request, cert_id):
    """Certificate history/audit log."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    
    audit_entries = AuditLog.objects.filter(
        entity_type="certificate",
        entity_id=str(cert.id),
    ).order_by("-created_at")[:100]
    
    history = []
    for entry in audit_entries:
        history.append({
            "id": entry.id,
            "timestamp": entry.created_at,
            "user": entry.actor.email if entry.actor else "system",
            "action": entry.action,
            "summary": entry.summary,
            "details": entry.details or {},
        })
    
    return Response({
        "certificate_id": cert.id,
        "certificate_number": cert.certificate_number,
        "total_audit_entries": len(history),
        "history": history,
    })


@api_view(["POST"])
@permission_classes([IsCEOrAdmin])
def admin_certificate_revocation(request, cert_id):
    """Revoke certificate."""
    cert = get_object_or_404(Certificate, pk=cert_id)
    
    previous_status = cert.status
    
    reason = str(request.data.get("reason") or "")
    if not reason:
        return Response(
            {"detail": "Revocation reason is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    try:
        revoke_certificate_service(cert=cert)
        _audit_admin(
            request,
            entity_type="certificate",
            entity_id=cert.id,
            summary=f"Revoked certificate {cert.certificate_number}",
            details={"previous_status": previous_status, "reason": reason, "revoked_by": request.user.email},
        )
        
        send_push_notification(
            cert.enrollment.user_id,
            "Certificate revoked",
            f"Your certificate for {cert.enrollment.course.title} has been revoked: {reason}",
        )
        
        return Response(CertificateSerializer(cert, context={"request": request}).data)
    except AcademyIssuanceError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
