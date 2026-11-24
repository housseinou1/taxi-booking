"""Shared helpers for the public YALA Academy portal (session auth)."""

from __future__ import annotations

import re
from functools import wraps
from pathlib import Path

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db.models import Count
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.urls import reverse

from academy.models import Certificate, CertificatePrintOrder, Course
from academy.services import registration_service
from academy.services.cv_service import CV_PRICE_MRU

User = get_user_model()

PHONE_RE = re.compile(r"^[0-9+\s-]{7,20}$")
PORTAL_RATE_LIMIT = 8
PORTAL_RATE_WINDOW = 900  # 15 minutes

# Served from the app package, never through the hashed static manifest: the
# portal must render correctly even if collectstatic/nginx static serving lags.
_CSS_PATH = Path(__file__).resolve().parent / "static" / "academy" / "portal.css"


def portal_css(request):
    """Stable, version-independent URL for the portal stylesheet."""
    css = _CSS_PATH.read_text(encoding="utf-8")
    response = HttpResponse(css, content_type="text/css; charset=utf-8")
    response["Cache-Control"] = "public, max-age=300"
    response["X-Content-Type-Options"] = "nosniff"
    return response



def rate_limited(request, scope: str) -> bool:
    ip = (
        request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")[0].strip()
        or request.META.get("REMOTE_ADDR", "")
        or "unknown"
    )
    key = f"academy-portal:{scope}:{ip}"
    cache.add(key, 0, PORTAL_RATE_WINDOW)
    try:
        count = cache.incr(key)
    except ValueError:
        cache.set(key, 1, PORTAL_RATE_WINDOW)
        count = 1
    return count > PORTAL_RATE_LIMIT


def ready_courses():
    """Published courses with real learning material AND exam questions."""
    return (
        Course.objects.filter(status="published")
        .annotate(
            material_count=Count("modules", distinct=True),
            question_count=Count("questions", distinct=True),
        )
        .filter(material_count__gt=0, question_count__gt=0)
        .prefetch_related("modules")
        .order_by("catalog_code", "title")
    )


def student_for(request):
    if not request.user.is_authenticated:
        return None
    return registration_service.student_for(request.user)


def student_required(view):
    @wraps(view)
    def _wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return redirect(f"{reverse('academy:portal-login')}?next={request.path}")
        if not registration_service.is_registered(request.user):
            messages.info(request, "Complete your student registration to continue.")
            return redirect("academy:portal-register")
        return view(request, *args, **kwargs)

    return _wrapped


def portal_context(request, **extra):
    student = student_for(request)
    ctx = {
        "student": student,
        "is_student": student is not None,
        "cv_price": CV_PRICE_MRU,
    }
    ctx.update(extra)
    return ctx


def option_value(option):
    if isinstance(option, dict):
        return str(
            option.get("id", option.get("value", option.get("label", "")))
        )
    return str(option)


def option_label(option):
    if isinstance(option, dict):
        return str(
            option.get("text", option.get("label", option.get("value", "")))
        )
    return str(option)


def portal_home(request):
    courses = list(ready_courses())
    categories = {}
    for course in courses:
        label = course.get_category_display() or "Professional Courses"
        categories.setdefault(label, []).append(course)
    return render(
        request,
        "academy/portal/home.html",
        portal_context(
            request,
            courses=courses[:6],
            categories=categories,
            total_courses=len(courses),
            certificate_prices=CertificatePrintOrder.PRICE_BY_TYPE,
        ),
    )


def portal_verify(request, token):
    cert = (
        Certificate.objects.filter(verification_token=token)
        .select_related("enrollment__course")
        .first()
    )
    return render(
        request,
        "academy/portal/verify.html",
        portal_context(request, cert=cert, valid=bool(cert and cert.status == "active")),
        status=200 if cert else 404,
    )
