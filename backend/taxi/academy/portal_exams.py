"""Public Academy portal — final examinations (start, render, submit)."""

from __future__ import annotations

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from academy import academy_service
from academy.models import AssessmentAttempt, Enrollment

from .portal_common import (
    option_label,
    option_value,
    portal_context,
    ready_courses,
    student_required,
)


@student_required
@require_POST
def portal_start_exam(request, course_id):
    course = get_object_or_404(ready_courses(), pk=course_id)
    enrollment = Enrollment.objects.filter(user=request.user, course=course).first()
    if enrollment is None:
        messages.error(request, "Enrol in the course before taking its examination.")
        return redirect("academy:portal-course", course_id=course.id)
    if not academy_service.all_modules_completed(enrollment):
        messages.error(request, "Complete every lesson before starting the final examination.")
        return redirect("academy:portal-course", course_id=course.id)
    try:
        attempt = academy_service.start_assessment_for_enrollment(enrollment)
    except academy_service.RetakeCooldownError as exc:
        messages.error(request, str(exc))
        return redirect("academy:portal-course", course_id=course.id)
    return redirect("academy:portal-exam", attempt_id=attempt.id)


@student_required
def portal_exam(request, attempt_id):
    attempt = get_object_or_404(
        AssessmentAttempt.objects.select_related("enrollment__course"),
        pk=attempt_id,
        enrollment__user=request.user,
    )
    if attempt.completed_at:
        messages.info(request, "This examination has already been submitted.")
        return redirect("academy:portal-course", course_id=attempt.enrollment.course_id)
    questions = [
        {
            "q": q,
            "options": [(option_value(o), option_label(o)) for o in (q.options or [])],
        }
        for q in academy_service.questions_for_attempt(attempt)
    ]
    return render(
        request,
        "academy/portal/exam.html",
        portal_context(request, attempt=attempt, questions=questions),
    )


@student_required
@require_POST
def portal_submit_exam(request, attempt_id):
    attempt = get_object_or_404(
        AssessmentAttempt.objects.select_related("enrollment__course"),
        pk=attempt_id,
        enrollment__user=request.user,
    )
    if attempt.completed_at:
        messages.info(request, "This examination has already been submitted.")
        return redirect("academy:portal-course", course_id=attempt.enrollment.course_id)
    answers = {}
    for key, value in request.POST.items():
        if key.startswith("q_"):
            answers[key[2:]] = value
    attempt.answers = answers
    attempt.save(update_fields=["answers"])
    expired = attempt.is_expired()
    academy_service.finalize_assessment(attempt)
    if expired:
        messages.warning(request, "The examination time expired.")
    elif attempt.passed:
        messages.success(
            request,
            f"You passed with {attempt.score_pct}%. Your certificate is available once "
            "every lesson is complete.",
        )
    else:
        messages.error(
            request,
            f"Not passed ({attempt.score_pct}%). The pass mark is "
            f"{attempt.enrollment.course.passing_score}%.",
        )
    return redirect("academy:portal-course", course_id=attempt.enrollment.course_id)
