"""Draft published courses whose required FR+EN materials are incomplete.

Per CEO instruction: a course must not be published until French AND English
materials are complete (Arabic optional). Only ``status`` changes — course
records, enrollments, progress and exam history are untouched.

Usage:
    python manage.py academy_publish_cleanup            # dry-run report
    python manage.py academy_publish_cleanup --apply    # draft the offenders
"""

from django.core.management.base import BaseCommand

from academy.models import Course
from academy.services.content_audit import course_language_completeness


class Command(BaseCommand):
    help = "Draft published courses lacking complete FR+EN materials."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        offenders = []
        for course in Course.objects.filter(status="published").prefetch_related(
            "modules", "questions"
        ):
            report = course_language_completeness(course)
            if not (report["en"]["complete"] and report["fr"]["complete"]):
                offenders.append(course)

        for course in offenders:
            self.stdout.write(f"  {course.catalog_code}: {course.title}")

        if not options["apply"]:
            self.stdout.write(
                self.style.WARNING(
                    f"DRY-RUN: {len(offenders)} published course(s) lack complete "
                    "FR+EN materials. Re-run with --apply to move them to draft."
                )
            )
            return

        codes = [c.catalog_code for c in offenders]
        updated = Course.objects.filter(catalog_code__in=codes).update(status="draft")
        self.stdout.write(
            self.style.SUCCESS(
                f"Drafted {updated} course(s); enrollments, progress and exam "
                "history preserved."
            )
        )
