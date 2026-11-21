"""Per-language content-completeness audit for Academy courses.

A language counts as *complete* for a course only when every required
material actually has content in that language:

- every module has a non-empty ``title_i18n[lang]`` and ``content_i18n[lang]``;
- every question has non-empty ``text_i18n[lang]`` plus ``options_i18n[lang]``
  when the question has options;
- the course has at least one module and at least one course-level
  (final-exam) question — a course with no materials is complete in no
  language.

``compute_approved_languages`` derives the honest value for
``Course.approved_languages``. Administrators may still widen the stored list
after a human review — this function reports what the *content* supports.
"""

from academy.serializers import SUPPORTED_LANGUAGES


def _filled(mapping: dict, lang: str) -> bool:
    value = (mapping or {}).get(lang)
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, tuple)):
        return all(str(v).strip() for v in value) and bool(value)
    return bool(value)


# Convention: base fields (title/content/text/options) are authored in English.
# For "en" an item is complete when EITHER text_i18n["en"] OR the base field
# is filled; other languages require their explicit i18n entry.
def _filled_lang(mapping: dict, base, lang: str) -> bool:
    if _filled(mapping, lang):
        return True
    if lang == "en":
        if isinstance(base, (list, tuple)):
            return all(str(v).strip() for v in base) and bool(base)
        return bool(str(base or "").strip())
    return False


def course_language_completeness(course) -> dict:
    """Return {lang: {modules, questions, exam, complete}} for a course."""
    modules = list(course.modules.all())
    questions = list(course.questions.all())
    exam_questions = [q for q in questions if q.module_id is None]

    report = {}
    for lang in SUPPORTED_LANGUAGES:
        modules_done = sum(
            1
            for m in modules
            if _filled_lang(m.title_i18n, m.title, lang)
            and _filled_lang(m.content_i18n, m.content, lang)
        )
        questions_done = sum(
            1
            for q in questions
            if _filled_lang(q.text_i18n, q.text, lang)
            and (not q.options or _filled_lang(q.options_i18n, q.options, lang))
        )
        exam_done = sum(
            1
            for q in exam_questions
            if _filled_lang(q.text_i18n, q.text, lang)
            and (not q.options or _filled_lang(q.options_i18n, q.options, lang))
        )
        complete = bool(modules) and bool(exam_questions) and (
            modules_done == len(modules)
            and questions_done == len(questions)
            and exam_done == len(exam_questions)
        )
        report[lang] = {
            "modules_total": len(modules),
            "modules_done": modules_done,
            "questions_total": len(questions),
            "questions_done": questions_done,
            "exam_total": len(exam_questions),
            "exam_done": exam_done,
            "complete": complete,
        }
    return report


def compute_approved_languages(course) -> list:
    """Languages whose materials are actually complete and reviewable."""
    report = course_language_completeness(course)
    return [lang for lang in SUPPORTED_LANGUAGES if report[lang]["complete"]]
