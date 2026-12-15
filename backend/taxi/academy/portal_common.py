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


def safe_academy_next(value: str) -> str:
    """Accept only a same-site Academy path. Reject scheme and protocol-relative URLs."""
    value = (value or "").strip()
    if not value.startswith("/academy/") or value.startswith("//") or "\\" in value:
        return ""
    if "://" in value:
        return ""
    return value


def student_required(view):
    @wraps(view)
    def _wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            nxt = safe_academy_next(request.path)
            login_url = reverse("academy:portal-login")
            if nxt:
                return redirect(f"{login_url}?next={nxt}")
            return redirect(login_url)
        if not registration_service.is_registered(request.user):
            # Land on the registration form. Do not store a message: a redirect
            # back to a protected page would append another copy on every hop.
            return redirect("academy:portal-register")
        return view(request, *args, **kwargs)

    return _wrapped


def academy_language(request) -> str:
    requested = (request.GET.get("lang") or "").lower()
    if requested in {"en", "fr", "ar"}:
        request.session["academy_lang"] = requested
        return requested
    stored = request.session.get("academy_lang")
    if stored in {"en", "fr", "ar"}:
        return stored
    if request.user.is_authenticated:
        student = student_for(request)
        if student and student.preferred_language in {"en", "fr", "ar"}:
            return student.preferred_language
    return "en"


def distinct_flashes(request):
    """Consume queued messages and keep one copy of each identical text."""
    seen = set()
    flashes = []
    for message in messages.get_messages(request):
        text = str(message)
        if text in seen:
            continue
        seen.add(text)
        flashes.append({"text": text, "tags": message.tags or "info"})
    return flashes


def portal_context(request, **extra):
    student = student_for(request)
    lang = academy_language(request)
    on_register = getattr(getattr(request, "resolver_match", None), "url_name", "") == "portal-register"
    flashes = distinct_flashes(request)
    if request.user.is_authenticated and student is None:
        notices = {PORTAL_TEXT[code]["notice"] for code in PORTAL_TEXT}
        flashes = [item for item in flashes if item["text"] not in notices]
    ctx = {
        "student": student,
        "is_student": student is not None,
        "registration_incomplete": request.user.is_authenticated and student is None,
        "show_registration_notice": (
            request.user.is_authenticated and student is None and not on_register
        ),
        "cv_price": CV_PRICE_MRU,
        "lang": lang,
        "text_dir": "rtl" if lang == "ar" else "ltr",
        "t": PORTAL_TEXT[lang],
        "flashes": flashes,
    }
    ctx.update(extra)
    return ctx


def option_value(option):
    if isinstance(option, dict):
        return str(
            option.get("id", option.get("value", option.get("label", "")))
        )
    return str(option)


PORTAL_TEXT = {
    "en": {
        "nav_courses": "Courses",
        "nav_dashboard": "Dashboard",
        "nav_certificates": "Certificates",
        "nav_cv": "Professional CV",
        "nav_login": "Student login",
        "nav_register": "Register",
        "nav_complete": "Complete registration",
        "nav_signout": "Sign out",
        "lang_label": "Language",
        "notice": "Complete your student registration to continue.",
        "notice_button": "Complete registration",
        "home_title": "YALA Academy",
        "company": "YALA Technologies – Mauritania",
        "home_lead": "Professional courses, examinations, verifiable certificates and a professional CV service from YALA Technologies – Mauritania.",
        "objectives_title": "Educational objectives",
        "objectives": "Students complete the published lessons, pass the course examination, and receive a certificate only after those requirements are met.",
        "courses_title": "Available courses",
        "programs_title": "Training programs",
        "programs": "Each published course is a training program with lessons, a final examination and a certificate requirement.",
        "register_title": "Student registration",
        "login_title": "Student login",
        "exams_title": "Examinations and assessments",
        "exams": "The final examination opens after every lesson is complete. The server calculates the score and stores one submission.",
        "certs_title": "Professional certificates",
        "certs": "A certificate is issued only after the approved pass mark and completed lessons. Each certificate has a unique number and a public verification page.",
        "cv_title": "Professional CV",
        "cv": "Preview is free. The final PDF stays locked until a verified payment of the approved price.",
        "support_title": "Student assistance",
        "support": "For help with registration, courses or documents, contact YALA Technologies at support@yalataxi.live or +222 22 11 43 73.",
        "dashboard": "Go to my dashboard",
        "browse": "Browse courses",
        "create": "Create student account",
        "lessons": "lessons",
        "questions": "questions",
        "pass_mark": "Pass mark",
        "price_title": "Approved prices",
        "price_note": "Amounts are in MRU. Paid documents unlock only after a verified payment. Live electronic payment is not active, so no charge is taken.",
        "digital": "Digital certificate PDF",
        "bundle": "PDF and physical certificate",
        "upgrade": "Physical certificate upgrade",
        "featured": "Published courses",
        "catalogue_wait": "No course is published yet.",
        "complete_title": "Complete your student registration",
        "complete_lead": "This YALA account is not yet an Academy student. Add your identity details to continue. A new login is not created.",
        "new_lead": "All fields are required. Your identification number is encrypted and is never shown on certificates.",
        "first_name": "First name",
        "last_name": "Last name",
        "dob": "Date of birth",
        "id_type": "Identification type",
        "nin": "Mauritanian National ID",
        "passport": "Passport",
        "national_id": "Identification number",
        "email": "Email address",
        "phone": "Phone number",
        "password": "Password",
        "confirm": "Confirm password",
        "submit": "Create account",
        "complete_submit": "Save registration",
        "already": "Already registered?",
        "sign_in": "Sign in",
        "login_lead": "Use the email or phone number on your YALA account. Academy access is separate from Rider, Driver and Delivery roles.",
        "identifier": "Email or phone",
        "new_student": "New student?",
        "hello": "Hello",
        "student_number": "Student number",
        "profile": "Student profile",
        "registered_courses": "Registered courses",
        "available": "Available courses",
        "progress": "Learning progress",
        "completed": "Completed courses",
        "results": "Examination results",
        "payments": "Payments",
        "settings": "Account",
        "no_courses": "You are not enrolled yet.",
        "no_certs": "No certificate has been issued.",
        "no_results": "No completed examination is on record.",
        "no_payments": "No Academy payment is on record.",
        "no_cv": "No CV has been uploaded.",
        "open": "Open",
        "status": "Status",
        "course": "Course",
        "score": "Score",
        "amount": "Amount",
        "footer": "YALA Academy — YALA Technologies – Mauritania",
        "footer_note": "Certificate verification is public. Identification numbers stay encrypted and are not shown.",
        "courses_lead": "Only courses with lessons and a final examination are listed.",
        "enrolled": "Enrolled",
        "view": "View course",
        "sign_out_ok": "You have been signed out.",
        "enrol": "Enrol in this course",
        "mark_complete": "Mark complete",
        "completed_pill": "Completed",
        "open_material": "Open material",
        "exam_final": "Final examination",
        "submit_exam": "Submit examination",
        "my_certs": "My certificates",
        "certs_lead": "A certificate is issued only after the passing examination and every lesson. Digital delivery requires a verified payment.",
        "paid": "Paid",
        "locked": "Locked",
        "not_purchased": "Not purchased",
        "download_pdf": "Download digital PDF",
        "create_order": "Create payment order",
        "cv_h1": "Professional CV",
        "cv_lead": "Upload a CV (PDF or DOCX, max 5 MB). Preview is free. The final PDF unlocks after a verified payment.",
        "upload": "Upload CV",
        "my_cvs": "My CVs",
        "preview": "Free preview",
        "download": "Download PDF",
        "pay": "Pay",
        "err_rate_register": "Too many registration attempts. Try again later.",
        "err_rate_login": "Too many login attempts. Please wait 15 minutes.",
        "err_email": "A valid email address is required.",
        "err_phone": "A valid phone number is required.",
        "err_password_match": "The two passwords do not match.",
        "err_email_exists": "An account already exists for this email address.",
        "err_phone_exists": "An account already exists for this phone number.",
        "err_integrity": "Registration could not be completed. Please try again.",
        "err_bad_login": "Invalid email/phone or password.",
        "err_inactive": "This account is not active.",
        "start_exam": "Start final examination",
        "resume_exam": "Resume examination",
        "unlock_exam": "Complete every lesson to unlock the final examination.",
        "cert_ready": "You passed and completed every lesson.",
        "pay_note": "Live electronic payment is not active. No money is taken, and a pending order does not unlock a paid document.",
        "my_orders": "My orders",
        "reference": "Reference",
        "document": "Document",
    },
    "fr": {
        "nav_courses": "Cours",
        "nav_dashboard": "Tableau de bord",
        "nav_certificates": "Certificats",
        "nav_cv": "CV professionnel",
        "nav_login": "Connexion étudiant",
        "nav_register": "Inscription",
        "nav_complete": "Terminer l'inscription",
        "nav_signout": "Déconnexion",
        "lang_label": "Langue",
        "notice": "Terminez votre inscription d'étudiant pour continuer.",
        "notice_button": "Terminer l'inscription",
        "home_title": "YALA Academy",
        "company": "YALA Technologies – Mauritanie",
        "home_lead": "Cours professionnels, examens, certificats vérifiables et service de CV de YALA Technologies – Mauritanie.",
        "objectives_title": "Objectifs pédagogiques",
        "objectives": "L'étudiant termine les leçons publiées, réussit l'examen du cours, puis reçoit un certificat lorsque ces conditions sont remplies.",
        "courses_title": "Cours disponibles",
        "programs_title": "Programmes de formation",
        "programs": "Chaque cours publié est un programme avec des leçons, un examen final et une condition de certificat.",
        "register_title": "Inscription des étudiants",
        "login_title": "Connexion étudiant",
        "exams_title": "Examens et évaluations",
        "exams": "L'examen final s'ouvre après toutes les leçons. Le serveur calcule la note et n'accepte qu'une soumission.",
        "certs_title": "Certificats professionnels",
        "certs": "Un certificat n'est délivré qu'après la note requise et les leçons terminées. Chaque certificat a un numéro unique et une page de vérification.",
        "cv_title": "CV professionnel",
        "cv": "L'aperçu est gratuit. Le PDF final reste verrouillé jusqu'au paiement vérifié du tarif approuvé.",
        "support_title": "Aide aux étudiants",
        "support": "Pour l'inscription, les cours ou les documents, contactez YALA Technologies : support@yalataxi.live ou +222 22 11 43 73.",
        "dashboard": "Ouvrir mon tableau de bord",
        "browse": "Voir les cours",
        "create": "Créer un compte étudiant",
        "lessons": "leçons",
        "questions": "questions",
        "pass_mark": "Note de passage",
        "price_title": "Tarifs approuvés",
        "price_note": "Les montants sont en MRU. Les documents payants s'ouvrent après un paiement vérifié. Le paiement électronique réel n'est pas actif : aucun débit n'est effectué.",
        "digital": "PDF du certificat numérique",
        "bundle": "PDF et certificat physique",
        "upgrade": "Ajout du certificat physique",
        "featured": "Cours publiés",
        "catalogue_wait": "Aucun cours n'est publié pour le moment.",
        "complete_title": "Terminez votre inscription d'étudiant",
        "complete_lead": "Ce compte YALA n'est pas encore un compte étudiant de l'Académie. Ajoutez votre identité pour continuer. Aucun nouveau compte n'est créé.",
        "new_lead": "Tous les champs sont obligatoires. Le numéro d'identité est chiffré et n'apparaît pas sur les certificats.",
        "first_name": "Prénom",
        "last_name": "Nom",
        "dob": "Date de naissance",
        "id_type": "Type de pièce",
        "nin": "Carte nationale mauritanienne",
        "passport": "Passeport",
        "national_id": "Numéro d'identification",
        "email": "Adresse e-mail",
        "phone": "Numéro de téléphone",
        "password": "Mot de passe",
        "confirm": "Confirmer le mot de passe",
        "submit": "Créer le compte",
        "complete_submit": "Enregistrer l'inscription",
        "already": "Déjà inscrit ?",
        "sign_in": "Se connecter",
        "login_lead": "Utilisez l'e-mail ou le téléphone de votre compte YALA. L'accès à l'Académie est distinct de Rider, Driver et Delivery.",
        "identifier": "E-mail ou téléphone",
        "new_student": "Nouvel étudiant ?",
        "hello": "Bonjour",
        "student_number": "Numéro d'étudiant",
        "profile": "Profil étudiant",
        "registered_courses": "Cours inscrits",
        "available": "Cours disponibles",
        "progress": "Progression",
        "completed": "Cours terminés",
        "results": "Résultats d'examen",
        "payments": "Paiements",
        "settings": "Compte",
        "no_courses": "Vous n'êtes inscrit à aucun cours.",
        "no_certs": "Aucun certificat n'a été délivré.",
        "no_results": "Aucun examen terminé n'est enregistré.",
        "no_payments": "Aucun paiement de l'Académie n'est enregistré.",
        "no_cv": "Aucun CV n'a été téléversé.",
        "open": "Ouvrir",
        "status": "Statut",
        "course": "Cours",
        "score": "Note",
        "amount": "Montant",
        "footer": "YALA Academy — YALA Technologies – Mauritanie",
        "footer_note": "La vérification des certificats est publique. Les numéros d'identité restent chiffrés et ne sont pas affichés.",
        "courses_lead": "Seuls les cours avec des leçons et un examen final sont affichés.",
        "enrolled": "Inscrit",
        "view": "Voir le cours",
        "sign_out_ok": "Vous êtes déconnecté.",
        "enrol": "S'inscrire à ce cours",
        "mark_complete": "Marquer comme terminé",
        "completed_pill": "Terminé",
        "open_material": "Ouvrir le document",
        "exam_final": "Examen final",
        "submit_exam": "Envoyer l'examen",
        "my_certs": "Mes certificats",
        "certs_lead": "Un certificat n'est délivré qu'après la réussite de l'examen et de toutes les leçons. Le PDF numérique exige un paiement vérifié.",
        "paid": "Payé",
        "locked": "Verrouillé",
        "not_purchased": "Non acheté",
        "download_pdf": "Télécharger le PDF",
        "create_order": "Créer l'ordre de paiement",
        "cv_h1": "CV professionnel",
        "cv_lead": "Téléversez un CV (PDF ou DOCX, 5 Mo max). L'aperçu est gratuit. Le PDF final s'ouvre après un paiement vérifié.",
        "upload": "Téléverser le CV",
        "my_cvs": "Mes CV",
        "preview": "Aperçu gratuit",
        "download": "Télécharger le PDF",
        "pay": "Payer",
        "err_rate_register": "Trop de tentatives d'inscription. Réessayez plus tard.",
        "err_rate_login": "Trop de tentatives de connexion. Attendez 15 minutes.",
        "err_email": "Une adresse e-mail valide est requise.",
        "err_phone": "Un numéro de téléphone valide est requis.",
        "err_password_match": "Les deux mots de passe ne correspondent pas.",
        "err_email_exists": "Un compte existe déjà pour cette adresse e-mail.",
        "err_phone_exists": "Un compte existe déjà pour ce numéro de téléphone.",
        "err_integrity": "L'inscription n'a pas pu être terminée. Réessayez.",
        "err_bad_login": "E-mail, téléphone ou mot de passe incorrect.",
        "err_inactive": "Ce compte n'est pas actif.",
        "start_exam": "Commencer l'examen final",
        "resume_exam": "Reprendre l'examen",
        "unlock_exam": "Terminez toutes les leçons pour ouvrir l'examen final.",
        "cert_ready": "Vous avez réussi et terminé toutes les leçons.",
        "pay_note": "Le paiement électronique réel n'est pas actif. Aucun montant n'est débité, et un ordre en attente n'ouvre pas un document payant.",
        "my_orders": "Mes commandes",
        "reference": "Référence",
        "document": "Document",
    },
    "ar": {
        "nav_courses": "المقررات",
        "nav_dashboard": "لوحة الطالب",
        "nav_certificates": "الشهادات",
        "nav_cv": "السيرة المهنية",
        "nav_login": "دخول الطالب",
        "nav_register": "التسجيل",
        "nav_complete": "إكمال التسجيل",
        "nav_signout": "تسجيل الخروج",
        "lang_label": "اللغة",
        "notice": "أكمل تسجيل الطالب للمتابعة.",
        "notice_button": "إكمال التسجيل",
        "home_title": "أكاديمية يالا",
        "company": "يالا تكنولوجيز – موريتانيا",
        "home_lead": "مقررات مهنية وامتحانات وشهادات قابلة للتحقق وخدمة سيرة ذاتية من يالا تكنولوجيز – موريتانيا.",
        "objectives_title": "الأهداف التعليمية",
        "objectives": "يكمل الطالب الدروس المنشورة وينجح في امتحان المقرر، ثم تُصدر الشهادة بعد استيفاء هذه الشروط.",
        "courses_title": "المقررات المتاحة",
        "programs_title": "البرامج التدريبية",
        "programs": "كل مقرر منشور برنامج تدريبي يضم دروساً وامتحاناً نهائياً وشرط شهادة.",
        "register_title": "تسجيل الطلاب",
        "login_title": "دخول الطالب",
        "exams_title": "الامتحانات والتقييم",
        "exams": "يُفتح الامتحان النهائي بعد إكمال كل الدروس. يحسب الخادم الدرجة ويقبل تسليماً واحداً.",
        "certs_title": "الشهادات المهنية",
        "certs": "لا تُصدر الشهادة إلا بعد درجة النجاح المعتمدة وإكمال الدروس. لكل شهادة رقم فريد وصفحة تحقق.",
        "cv_title": "السيرة المهنية",
        "cv": "المعاينة مجانية. يبقى ملف PDF النهائي مقفلاً حتى يُؤكد دفع السعر المعتمد.",
        "support_title": "مساعدة الطلاب",
        "support": "للمساعدة في التسجيل أو المقررات أو الوثائق، تواصل مع يالا تكنولوجيز عبر support@yalataxi.live أو ‎+222 22 11 43 73.",
        "dashboard": "فتح لوحتي",
        "browse": "تصفح المقررات",
        "create": "إنشاء حساب طالب",
        "lessons": "دروس",
        "questions": "أسئلة",
        "pass_mark": "درجة النجاح",
        "price_title": "الأسعار المعتمدة",
        "price_note": "المبالغ بالأوقية. تُفتح الوثائق المدفوعة بعد دفع مؤكد. الدفع الإلكتروني الفعلي غير مفعّل، لذلك لا يُخصم أي مبلغ.",
        "digital": "PDF الشهادة الرقمية",
        "bundle": "PDF والشهادة الورقية",
        "upgrade": "إضافة الشهادة الورقية",
        "featured": "المقررات المنشورة",
        "catalogue_wait": "لا يوجد مقرر منشور حالياً.",
        "complete_title": "أكمل تسجيل الطالب",
        "complete_lead": "حساب يالا هذا ليس بعد حساب طالب في الأكاديمية. أضف بيانات الهوية للمتابعة. لن يُنشأ حساب جديد.",
        "new_lead": "كل الحقول مطلوبة. يُشفَّر رقم الهوية ولا يظهر على الشهادات.",
        "first_name": "الاسم",
        "last_name": "اسم العائلة",
        "dob": "تاريخ الميلاد",
        "id_type": "نوع الوثيقة",
        "nin": "البطاقة الوطنية الموريتانية",
        "passport": "جواز السفر",
        "national_id": "رقم الهوية",
        "email": "البريد الإلكتروني",
        "phone": "رقم الهاتف",
        "password": "كلمة المرور",
        "confirm": "تأكيد كلمة المرور",
        "submit": "إنشاء الحساب",
        "complete_submit": "حفظ التسجيل",
        "already": "مسجّل مسبقاً؟",
        "sign_in": "دخول",
        "login_lead": "استخدم بريد حساب يالا أو هاتفه. الدخول إلى الأكاديمية منفصل عن رايدر ودرايفر والتوصيل.",
        "identifier": "البريد أو الهاتف",
        "new_student": "طالب جديد؟",
        "hello": "مرحباً",
        "student_number": "رقم الطالب",
        "profile": "ملف الطالب",
        "registered_courses": "المقررات المسجّلة",
        "available": "المقررات المتاحة",
        "progress": "التقدم",
        "completed": "المقررات المكتملة",
        "results": "نتائج الامتحان",
        "payments": "المدفوعات",
        "settings": "الحساب",
        "no_courses": "لست مسجلاً في أي مقرر.",
        "no_certs": "لم تُصدر أي شهادة.",
        "no_results": "لا يوجد امتحان مكتمل في السجل.",
        "no_payments": "لا توجد مدفوعات للأكاديمية في السجل.",
        "no_cv": "لم تُرفع أي سيرة.",
        "open": "فتح",
        "status": "الحالة",
        "course": "المقرر",
        "score": "الدرجة",
        "amount": "المبلغ",
        "footer": "أكاديمية يالا — يالا تكنولوجيز – موريتانيا",
        "footer_note": "التحقق من الشهادات عام. تبقى أرقام الهوية مشفّرة ولا تُعرض.",
        "courses_lead": "تُعرض فقط المقررات التي لها دروس وامتحان نهائي.",
        "enrolled": "مسجّل",
        "view": "عرض المقرر",
        "sign_out_ok": "تم تسجيل الخروج.",
        "enrol": "التسجيل في هذا المقرر",
        "mark_complete": "تعليم كمكتمل",
        "completed_pill": "مكتمل",
        "open_material": "فتح المادة",
        "exam_final": "الامتحان النهائي",
        "submit_exam": "تسليم الامتحان",
        "my_certs": "شهاداتي",
        "certs_lead": "تُصدر الشهادة فقط بعد النجاح في الامتحان وإكمال كل الدروس. يتطلب ملف PDF دفعاً مؤكداً.",
        "paid": "مدفوع",
        "locked": "مقفل",
        "not_purchased": "غير مشترى",
        "download_pdf": "تنزيل PDF",
        "create_order": "إنشاء أمر دفع",
        "cv_h1": "السيرة المهنية",
        "cv_lead": "ارفع سيرة (PDF أو DOCX، بحد 5 ميغابايت). المعاينة مجانية. يُفتح PDF النهائي بعد دفع مؤكد.",
        "upload": "رفع السيرة",
        "my_cvs": "سيري الذاتية",
        "preview": "معاينة مجانية",
        "download": "تنزيل PDF",
        "pay": "دفع",
        "err_rate_register": "محاولات تسجيل كثيرة. أعد المحاولة لاحقاً.",
        "err_rate_login": "محاولات دخول كثيرة. انتظر 15 دقيقة.",
        "err_email": "البريد الإلكتروني الصحيح مطلوب.",
        "err_phone": "رقم هاتف صحيح مطلوب.",
        "err_password_match": "كلمتا المرور غير متطابقتين.",
        "err_email_exists": "يوجد حساب بهذا البريد.",
        "err_phone_exists": "يوجد حساب بهذا الهاتف.",
        "err_integrity": "تعذر إكمال التسجيل. أعد المحاولة.",
        "err_bad_login": "البريد أو الهاتف أو كلمة المرور غير صحيحة.",
        "err_inactive": "هذا الحساب غير نشط.",
        "start_exam": "بدء الامتحان النهائي",
        "resume_exam": "متابعة الامتحان",
        "unlock_exam": "أكمل كل الدروس لفتح الامتحان النهائي.",
        "cert_ready": "لقد نجحت وأكملت كل الدروس.",
        "pay_note": "الدفع الإلكتروني الفعلي غير مفعّل. لا يُخصم أي مبلغ، وأمر الدفع المعلّق لا يفتح وثيقة مدفوعة.",
        "my_orders": "طلباتي",
        "reference": "المرجع",
        "document": "الوثيقة",
    },
}


def tr(request, key: str) -> str:
    lang = academy_language(request)
    bucket = PORTAL_TEXT.get(lang) or PORTAL_TEXT["en"]
    return bucket.get(key) or PORTAL_TEXT["en"].get(key, key)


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
