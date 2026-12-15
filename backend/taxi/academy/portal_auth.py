"""Public Academy portal — student registration (session auth)."""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.shortcuts import redirect, render
from django.views.decorators.http import require_POST

from academy.services import registration_service

from .portal_common import PHONE_RE, PORTAL_TEXT, portal_context, rate_limited, safe_academy_next, tr

User = get_user_model()


def portal_register(request):
    if request.user.is_authenticated and registration_service.is_registered(request.user):
        return redirect("academy:portal-dashboard")
    completing = request.user.is_authenticated
    if request.method == "POST" and completing:
        if rate_limited(request, "register"):
            messages.error(request, tr(request, "err_rate_register"))
            return render(
                request,
                "academy/portal/register.html",
                portal_context(request, completing=True),
                status=429,
            )
        try:
            student, _created = registration_service.register_student(
                request.user,
                first_name=request.POST.get("first_name", ""),
                last_name=request.POST.get("last_name", ""),
                date_of_birth=request.POST.get("date_of_birth", ""),
                id_type=request.POST.get("id_type", ""),
                national_id=request.POST.get("national_id", ""),
            )
        except registration_service.RegistrationError as exc:
            messages.error(request, str(exc))
            return render(
                request,
                "academy/portal/register.html",
                portal_context(request, completing=True),
                status=400,
            )
        _remember_language(request, student)
        messages.success(
            request,
            f"{student.first_name} · {student.student_number}",
        )
        return redirect("academy:portal-dashboard")
    if completing and request.method != "POST":
        return render(
            request,
            "academy/portal/register.html",
            portal_context(request, completing=True),
        )
    if request.method == "POST":
        if rate_limited(request, "register"):
            messages.error(request, tr(request, "err_rate_register"))
            return render(
                request, "academy/portal/register.html", portal_context(request), status=429
            )

        data = request.POST
        email = (data.get("email") or "").strip().lower()
        phone = (data.get("phone_number") or "").strip()
        password = data.get("password") or ""
        password2 = data.get("password_confirm") or ""
        first_name = (data.get("first_name") or "").strip()
        last_name = (data.get("last_name") or "").strip()
        dob = (data.get("date_of_birth") or "").strip()
        id_type = (data.get("id_type") or "").strip()
        national_id = (data.get("national_id") or "").strip()
        errors = []

        if not email or "@" not in email:
            errors.append(tr(request, "err_email"))
        if not PHONE_RE.match(phone):
            errors.append(tr(request, "err_phone"))
        if password != password2:
            errors.append(tr(request, "err_password_match"))
        try:
            validate_password(password)
        except ValidationError as exc:
            errors.extend(exc.messages)
        if User.objects.filter(email__iexact=email).exists():
            errors.append(tr(request, "err_email_exists"))
        if phone and User.objects.filter(phone_number=phone).exists():
            errors.append(tr(request, "err_phone_exists"))

        if errors:
            for error in errors:
                messages.error(request, error)
            return render(
                request, "academy/portal/register.html", portal_context(request), status=400
            )

        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    email=email,
                    password=password,
                    first_name=first_name,
                    last_name=last_name,
                    phone_number=phone,
                    user_type="student",
                    is_active=True,
                )
                student, _created = registration_service.register_student(
                    user,
                    first_name=first_name,
                    last_name=last_name,
                    date_of_birth=dob,
                    id_type=id_type,
                    national_id=national_id,
                )
        except registration_service.RegistrationError as exc:
            messages.error(request, str(exc))
            return render(
                request, "academy/portal/register.html", portal_context(request), status=400
            )
        except IntegrityError:
            messages.error(request, tr(request, "err_integrity"))
            return render(
                request, "academy/portal/register.html", portal_context(request), status=400
            )

        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        _remember_language(request, student)
        messages.success(
            request,
            f"Welcome, {student.first_name}. Your student number is {student.student_number}.",
        )
        return redirect("academy:portal-dashboard")

    return render(request, "academy/portal/register.html", portal_context(request, completing=False))


def _authenticate_identifier(identifier: str, password: str):
    identifier = (identifier or "").strip()
    candidates = [identifier.lower()]
    if identifier and "@" not in identifier:
        for user in User.objects.filter(phone_number=identifier)[:2]:
            candidates.append(user.email)
    for candidate in candidates:
        user = authenticate(request=None, username=candidate, password=password)
        if user is not None:
            return user
    return None


def _remember_language(request, student):
    lang = request.session.get("academy_lang") or "en"
    if lang not in {"en", "fr", "ar"}:
        lang = "en"
    if student.preferred_language != lang:
        student.preferred_language = lang
        student.save(update_fields=["preferred_language"])


def _destination(request, user):
    if not registration_service.is_registered(user):
        return redirect("academy:portal-register")
    nxt = safe_academy_next(request.GET.get("next") or request.POST.get("next") or "")
    if nxt:
        return redirect(nxt)
    return redirect("academy:portal-dashboard")


def portal_login(request):
    if request.user.is_authenticated:
        return _destination(request, request.user)
    next_url = safe_academy_next(request.GET.get("next") or request.POST.get("next") or "")
    if request.method == "POST":
        if rate_limited(request, "login"):
            messages.error(request, tr(request, "err_rate_login"))
            return render(
                request,
                "academy/portal/login.html",
                portal_context(request, next=next_url),
                status=429,
            )
        user = _authenticate_identifier(
            request.POST.get("identifier", ""), request.POST.get("password", "")
        )
        if user is None:
            messages.error(request, tr(request, "err_bad_login"))
            return render(
                request,
                "academy/portal/login.html",
                portal_context(request, next=next_url),
                status=401,
            )
        if not user.is_active:
            messages.error(request, tr(request, "err_inactive"))
            return render(
                request,
                "academy/portal/login.html",
                portal_context(request, next=next_url),
                status=403,
            )
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return _destination(request, user)
    return render(request, "academy/portal/login.html", portal_context(request, next=next_url))


@require_POST
def portal_logout(request):
    lang = request.session.get("academy_lang", "en")
    if lang not in PORTAL_TEXT:
        lang = "en"
    text = PORTAL_TEXT[lang]["sign_out_ok"]
    logout(request)
    messages.success(request, text)
    return redirect("academy:portal-home")

