"""Create a verified backup of city-related tables before a registry correction.

Usage:

    python manage.py backup_city_registry
    python manage.py backup_city_registry --output /secure/path/city_backup.json

Always run this (and a full database snapshot) before
``correct_city_registry`` on production.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from django.core import serializers
from django.core.management.base import BaseCommand
from django.db import connection

from cities.models import (
    City,
    CityAlias,
    CityPricingProfile,
    CityProfile,
    CityServiceArea,
    CityServiceConfig,
    CitySubdivision,
    Region,
)
from cities.services import duplicate_city_groups, normalize_name


class Command(BaseCommand):
    help = "Write a verified JSON backup of regions, cities and city management tables."

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            default="",
            help="Destination JSON path (default: backend/taxi/backups/city_registry_<utc>.json).",
        )

    def handle(self, *args, **options):
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        default_dir = Path(connection.settings_dict.get("NAME", ".")).resolve().parent / "backups"
        if str(connection.settings_dict.get("NAME", "")).endswith(".sqlite3"):
            default_dir = Path(connection.settings_dict["NAME"]).resolve().parent / "backups"
        else:
            default_dir = Path.cwd() / "backups"
        default_dir.mkdir(parents=True, exist_ok=True)
        out = Path(options["output"] or (default_dir / f"city_registry_{stamp}.json"))

        models = [
            Region,
            City,
            CityProfile,
            CityServiceConfig,
            CityPricingProfile,
            CityServiceArea,
            CityAlias,
            CitySubdivision,
        ]
        payload = {
            "created_at": stamp,
            "database": str(connection.settings_dict.get("NAME", "")),
            "vendor": connection.vendor,
            "counts": {model._meta.label: model.objects.count() for model in models},
            "duplicate_groups": {
                key: [row["id"] for row in rows]
                for key, rows in duplicate_city_groups().items()
            },
            "normalized_name_collisions": _normalized_collisions(),
            "objects": json.loads(serializers.serialize("json", _iter_objects(models))),
        }
        out.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        self.stdout.write(self.style.SUCCESS(f"City registry backup written: {out}"))
        self.stdout.write(f"Cities: {payload['counts'].get('cities.City', 0)}")
        dups = payload["duplicate_groups"]
        if dups:
            self.stdout.write(self.style.WARNING(f"Duplicate groups in backup snapshot: {dups}"))
        else:
            self.stdout.write("Duplicate groups in backup snapshot: none")


def _iter_objects(models):
    for model in models:
        yield from model.objects.all().order_by("pk")


def _normalized_collisions():
    groups = {}
    for city in City.objects.all():
        key = city.normalized_name or normalize_name(city.name)
        if not key:
            continue
        groups.setdefault(key, []).append(city.pk)
    return {key: ids for key, ids in groups.items() if len(ids) > 1}
