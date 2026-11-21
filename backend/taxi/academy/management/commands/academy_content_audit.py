"""Per-course, per-language content completeness audit.

Usage:
    python manage.py academy_content_audit            # table
    python manage.py academy_content_audit --json     # machine-readable
    python manage.py academy_content_audit --sync     # also write
        computed approved_languages onto each course row
"""

import json

from django.core.management.base import BaseCommand

from academy.models import Course
from academy.services.content_audit import (
    compute_approved_languages,
    course_language_completeness,
)


class Command(BaseCommand):
    help = "Report Academy content completeness per course and language."

    def add_arguments(self, parser):
        parser.add_argument("--json", action="store_true")
        parser.add_argument(
            "--sync",
            action="store_true",
            help="Persist the computed approved_languages on each course.",
        )

    def handle(self, *args, **options):
        rows = []
        archived_count = Course.objects.filter(status="archived").count()
        qs = (
            Course.objects.exclude(status="archived")
            .prefetch_related("modules", "questions")
            .order_by("launch_wave", "catalog_code")
        )
        for course in qs:
            completeness = course_language_completeness(course)
            computed = [
                lang for lang, data in completeness.items() if data["complete"]
            ]
            rows.append(
                {
                    "code": course.catalog_code,
                    "category": course.category,
                    "wave": course.launch_wave,
                    "status": course.status,
                    "stored": course.approved_languages or [],
                    "computed": computed,
                    "completeness": completeness,
                }
            )

        if options["sync"]:
            changed = 0
            for course, row in zip(qs, rows):
                if row["computed"] != (course.approved_languages or []):
                    course.approved_languages = row["computed"]
                    course.save(update_fields=["approved_languages"])
                    changed += 1
            self.stdout.write(f"approved_languages synced on {changed} course(s).")

        if options["json"]:
            self.stdout.write(json.dumps(rows, indent=2, ensure_ascii=False))
            return

        header = f"{'code':<6}{'wave':<5}{'status':<11}{'en':<14}{'ar':<14}{'fr':<14}stored"
        self.stdout.write(header)
        self.stdout.write("-" * len(header))
        for row in rows:
            cells = []
            for lang in ("en", "ar", "fr"):
                data = row["completeness"][lang]
                cells.append(
                    f"{data['modules_done']}/{data['modules_total']}m "
                    f"{data['exam_done']}/{data['exam_total']}q"
                    + (" OK" if data["complete"] else "")
                )
            self.stdout.write(
                f"{(row['code'] or '-'):<6}{row['wave']:<5}{row['status']:<11}"
                + "".join(f"{c:<14}" for c in cells)
                + ",".join(row["stored"])
            )
        done = sum(1 for r in rows if r["computed"])
        self.stdout.write(
            f"\n{done}/{len(rows)} active courses have complete materials in ≥1 language."
        )
        if archived_count:
            self.stdout.write(
                f"{archived_count} archived course(s) excluded from the active catalog."
            )
        # French + English are REQUIRED for published courses; Arabic optional.
        blockers = [
            r for r in rows
            if r["status"] == "published"
            and not (
                r["completeness"]["en"]["complete"]
                and r["completeness"]["fr"]["complete"]
            )
        ]
        if blockers:
            self.stdout.write(
                self.style.WARNING(
                    f"PUBLICATION BLOCKER: {len(blockers)} published course(s) "
                    "lack complete required French+English materials: "
                    + ", ".join(r["code"] or "?" for r in blockers)
                )
            )
