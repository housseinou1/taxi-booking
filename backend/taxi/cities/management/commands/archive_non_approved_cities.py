"""Archive unapproved small cities while keeping historical records.

Usage:

    python manage.py archive_non_approved_cities
    python manage.py archive_non_approved_cities --dry-run
"""

from django.core.management.base import BaseCommand

from cities.city_merge import archive_non_approved_cities
from cities.operating_catalog import is_approved_operating_city_name, is_nouakchott_borough
from cities.models import City


class Command(BaseCommand):
    help = "Deactivate non-approved cities for City Management and mobile selectors."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="List cities that would be archived without writing.",
        )

    def handle(self, *args, **options):
        if options["dry_run"]:
            to_archive = []
            keep = []
            for city in City.objects.select_related("region").order_by("name"):
                if is_approved_operating_city_name(city.name) and not is_nouakchott_borough(
                    city.name
                ):
                    keep.append(city)
                else:
                    to_archive.append(city)
            self.stdout.write(f"Would keep {len(keep)} approved cities:")
            for city in keep:
                self.stdout.write(f"  KEEP #{city.pk} {city.name} ({city.region.name})")
            self.stdout.write(f"Would archive {len(to_archive)} cities:")
            for city in to_archive:
                self.stdout.write(
                    f"  ARCHIVE #{city.pk} {city.name} ({city.region.name}) active={city.is_active}"
                )
            return

        report = archive_non_approved_cities(actor=None)
        self.stdout.write(
            self.style.SUCCESS(
                f"Archived {report['archived_count']} cities; kept {report['kept_count']} approved."
            )
        )
        self.stdout.write(
            f"locations.City archived: {len(report.get('locations_archived') or [])}"
        )
