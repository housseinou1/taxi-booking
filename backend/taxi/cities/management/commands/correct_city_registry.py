"""Apply the permanent City Management correction (merge, LIVE, areas).

Production sequence (CEO authorization required):

1. Take a full database snapshot from the host/provider.
2. ``python manage.py backup_city_registry``
3. ``python manage.py correct_city_registry --dry-run``
4. ``python manage.py correct_city_registry``

Or apply migration ``cities.0008_permanent_city_dedupe_and_live``, which runs the
same correction inside the migration transaction.
"""

from django.core.management.base import BaseCommand
from django.db import transaction

from cities.city_merge import run_permanent_city_correction
from cities.services import duplicate_city_groups


class Command(BaseCommand):
    help = "Merge duplicate cities, activate the approved LIVE set, seed Nouakchott areas."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report current duplicates without writing.",
        )

    def handle(self, *args, **options):
        if options["dry_run"]:
            groups = duplicate_city_groups()
            self.stdout.write(f"Duplicate groups: {len(groups)}")
            for key, rows in groups.items():
                ids = ", ".join(f"#{row['id']} {row['name']} ({row['region']})" for row in rows)
                self.stdout.write(f"  {key}: {ids}")
            return

        self.stdout.write(
            "Ensure a verified production backup and backup_city_registry completed first."
        )
        with transaction.atomic():
            report = run_permanent_city_correction(actor=None)
        remaining = report.get("remaining_duplicates") or {}
        self.stdout.write(self.style.SUCCESS(f"Merged groups: {report['merge']['merged']}"))
        self.stdout.write(f"Activated operating cities: {len(report['activated'])}")
        self.stdout.write(f"Nouakchott areas created: {report['nouakchott_areas_created']}")
        self.stdout.write(f"Retired legacy regions: {report['retired_regions']}")
        if remaining:
            self.stdout.write(self.style.ERROR(f"Remaining duplicates: {remaining}"))
        else:
            self.stdout.write(self.style.SUCCESS("Zero duplicate city IDs remain."))
