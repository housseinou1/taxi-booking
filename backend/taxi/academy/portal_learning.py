"""Public Academy portal — dashboard, catalogue, lessons and enrolment."""

from __future__ import annotations

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from academy import academy_service
from academy.models import (
    AssessmentAttempt,
    Certificate,
    CertificatePrintOrder,
    CourseModule,
    CVDocument,
    Enrollment,
    ModuleProgress,
)

from .portal_common import portal_context, ready_courses, student_required


@student_required
def portal_dashboard(request):
    enrollments = (
        Enrollment.objects.filter(user=request.user)
        .select_related("course")
        .prefetch_related("course__modules")
        .order_by("-updated_at")
    )
    certificates = Certificate.objects.filter(enrollment__user=request.user).select_related(
        "enrollment__course"
    )
    cvs = CVDocument.objects.filter(user=request.user).order_by("-created_at")[:5]
    results = AssessmentAttempt.objects.filter(
        enrollment__user=request.user, completed_at__isnull=False
    ).select_related("enrollment__course")[:12]
    orders = CertificatePrintOrder.objects.filter(ordered_by=request.user).order_by("-id")[:12]
    completed = enrollments.filter(status="completed")
    return render(
        request,
        "academy/portal/dashboard.html",
        portal_context(
            request,
            enrollments=enrollments,
            completed_enrollments=completed,
            certificates=certificates,
            cvs=cvs,
            results=results,
            orders=orders,
            ready_count=ready_courses().count(),
            enrolled_count=enrollments.count(),
            completed_count=completed.count(),
            certificate_count=certificates.count(),
        ),
    )


def portal_courses(request):
    courses = list(ready_courses())
    enrolled_ids = set()
    if request.user.is_authenticated:
        enrolled_ids = set(
            Enrollment.objects.filter(user=request.user).values_list("course_id", flat=True)
        )
    return render(
        request,
        "academy/portal/courses.html",
        portal_context(request, courses=courses, enrolled_ids=enrolled_ids),
    )


@student_required
def portal_course(request, course_id):
    course = get_object_or_404(ready_courses(), pk=course_id)
    enrollment = Enrollment.objects.filter(user=request.user, course=course).first()
    completed_ids = set()
    attempt = None
    certificate = None
    if enrollment:
        completed_ids = set(
            enrollment.module_progress.filter(completed=True).values_list("module_id", flat=True)
        )
        attempt = (
            enrollment.attempts.filter(completed_at__isnull=True)
            .order_by("-started_at")
            .first()
        )
        certificate = getattr(enrollment, "certificate", None)
    return render(
        request,
        "academy/portal/course.html",
        portal_context(
            request,
            course=course,
            enrollment=enrollment,
            modules=course.modules.order_by("order", "id"),
            completed_ids=completed_ids,
            attempt=attempt,
            certificate=certificate,
            all_done=bool(enrollment) and academy_service.all_modules_completed(enrollment),
            passed=bool(enrollment) and academy_service.has_passing_attempt(enrollment),
        ),
    )


@student_required
@require_POST
def portal_enroll(request, course_id):
    course = get_object_or_404(ready_courses(), pk=course_id)
    enrollment, created = Enrollment.objects.get_or_create(
        user=request.user, course=course, defaults={"status": "in_progress"}
    )
    messages.success(
        request,
        "You are enrolled. Complete every lesson, then pass the final assessment."
        if created
        else "You are already enrolled in this course.",
    )
    return redirect("academy:portal-course", course_id=enrollment.course_id)


@student_required
@require_POST
def portal_complete_module(request, module_id):
    module = get_object_or_404(CourseModule, pk=module_id)
    enrollment, _ = Enrollment.objects.get_or_create(
        user=request.user, course=module.course, defaults={"status": "in_progress"}
    )
    progress, _ = ModuleProgress.objects.get_or_create(enrollment=enrollment, module=module)
    progress.completed = True
    progress.completed_at = timezone.now()
    progress.save()
    enrollment.update_progress()
    academy_service._maybe_complete_enrollment(enrollment)
    messages.success(request, f"Lesson completed: {module.title}")
    return redirect("academy:portal-course", course_id=module.course_id)
