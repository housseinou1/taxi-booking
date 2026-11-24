"""Publish only Academy courses that are genuinely ready to teach.

A course is "ready" when it is not archived, has at least one module, every
module carries learning material (text, URL or file) and there is at least one
examination question. This prevents publishing metadata-only catalogue entries.

Usage:
    python manage.py publish_academy_ready_courses            # dry run (default)
    python manage.py publish_academy_ready_courses --apply    # publish ready courses
"""

from django.core.management.base import BaseCommand
from django.db.models import Count

from academy.models import Course


class Command(BaseCommand):
    help = "Publish Academy courses that have complete learning material and exam questions."

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Persist the publication (default is a read-only dry run).",
        )

    def handle(self, *args, **options):
        apply_changes = bool(options["apply"])
        published = 0
        skipped = []
        courses = (
            Course.objects.exclude(status="archived")
            .annotate(module_count=Count("modules", distinct=True), question_count=Count("questions", distinct=True))
            .order_by("catalog_code", "id")
        )
        for course in courses:
            modules = list(course.modules.all())
            missing_material = [
                module.title
                for module in modules
                if not (
                    (module.content or "").strip()
                    or (module.url or "").strip()
                    or (getattr(module.file, "name", "") or "").strip()
                )
            ]
            ready = (
                course.module_count > 0
                and course.question_count > 0
                and not missing_material
                and course.passing_score >= 80
            )
            if not ready:
                reasons = []
                if course.module_count == 0:
                    reasons.append("no lessons")
                if course.question_count == 0:
                    reasons.append("no questions")
                if missing_material:
                    reasons.append(f"{len(missing_material)} lesson(s) without material")
                skipped.append(f"{course.catalog_code or course.id} — {course.title}: {', '.join(reasons)}")
                continue
            if course.status != "published":
                if apply_changes:
                    course.status = "published"
                    course.save(update_fields=["status"])
                published += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"{'PUBLISHED' if apply_changes else 'WOULD PUBLISH'} "
                        f"{course.catalog_code or course.id} — {course.title} "
                        f"({course.module_count} lessons, {course.question_count} questions)"
                    )
                )

        if skipped:
            self.stdout.write("")
            self.stdout.write("Skipped (not ready):")
            for row in skipped:
                self.stdout.write(f"  - {row}")

        self.stdout.write("")
        self.stdout.write(
            self.style.WARNING(
                f"{'Published' if apply_changes else 'Would publish'} {published} course(s); "
                f"{len(skipped)} not ready."
            )
        )
        if not apply_changes:
            self.stdout.write("Dry run only — re-run with --apply to persist.")
