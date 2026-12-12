"""Re-activate operating location rows and place Toulel on its published centre.

Does not create or rewrite CityPricing. National fares stay the fare source.
"""

import unicodedata

from django.db import migrations
from django.utils.text import slugify

from locations.toulel_geography import (
    TOULEL_LATITUDE,
    TOULEL_LONGITUDE,
    coordinates_need_correction,
)

# Canonical name, region used only when the row must be created, match keys.
OPERATING = (
    ("Nouakchott", "Nouakchott", ("nouakchott",)),
    ("Nouadhibou", "Dakhlet Nouadhibou", ("nouadhibou",)),
    ("Rosso", "Trarza", ("rosso",)),
    ("Atar", "Adrar", ("atar",)),
    ("Kaédi", "Gorgol", ("kaedi",)),
    ("Kiffa", "Assaba", ("kiffa",)),
    ("Néma", "Hodh Ech Chargui", ("nema",)),
    ("Aïoun", "Hodh El Gharbi", ("aioun", "ayoun")),
    ("Aleg", "Brakna", ("aleg",)),
    ("Tidjikja", "Tagant", ("tidjikja",)),
    ("Sélibaby", "Guidimakha", ("selibaby",)),
    ("Zouérat", "Tiris Zemmour", ("zouerat", "zouerate")),
    ("Akjoujt", "Inchiri", ("akjoujt",)),
    ("Toulel", "Gorgol", ("toulel", "touleli")),
)


def _key(value):
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return " ".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def _matches(city_name, canonical, aliases):
    key = _key(city_name)
    if canonical == "Nouakchott" and key.startswith("nouakchott"):
        return True
    if canonical in {"Aïoun", "Aioun"} and (key.startswith("aioun") or key.startswith("ayoun")):
        return True
    return key == _key(canonical) or key in aliases


def place_operating_locations(apps, schema_editor):
    Region = apps.get_model("locations", "Region")
    City = apps.get_model("locations", "City")
    cities = list(City.objects.select_related("region"))

    for canonical, region_name, aliases in OPERATING:
        matches = [city for city in cities if _matches(city.name, canonical, aliases)]
        if not matches:
            region = None
            for candidate in Region.objects.all():
                if _key(candidate.name) == _key(region_name):
                    region = candidate
                    break
            if region is None and canonical == "Sélibaby":
                for candidate in Region.objects.all():
                    if _key(candidate.name) in {"guidimakha", "guidimaka"}:
                        region = candidate
                        break
            if region is None:
                region = Region.objects.create(
                    name=region_name,
                    slug=slugify(region_name)[:140],
                    is_active=True,
                )
            slug = slugify(f"{region.name}-{canonical}")[:140]
            n = 1
            base = slug
            while City.objects.filter(slug=slug).exists():
                n += 1
                slug = f"{base}-{n}"[:140]
            created = City.objects.create(
                region=region,
                name="Toulel" if canonical == "Toulel" else canonical,
                slug=slug,
                is_active=True,
                is_default=False,
                latitude=TOULEL_LATITUDE if canonical == "Toulel" else None,
                longitude=TOULEL_LONGITUDE if canonical == "Toulel" else None,
            )
            cities.append(created)
            matches = [created]

        for city in matches:
            updates = []
            if not city.is_active:
                city.is_active = True
                updates.append("is_active")
            if canonical == "Toulel" and coordinates_need_correction(city.latitude, city.longitude):
                city.latitude = TOULEL_LATITUDE
                city.longitude = TOULEL_LONGITUDE
                updates.extend(["latitude", "longitude"])
            if updates:
                city.save(update_fields=updates)


class Migration(migrations.Migration):
    dependencies = [
        ("locations", "0004_repair_missing_location_tables"),
    ]

    operations = [
        migrations.RunPython(place_operating_locations, migrations.RunPython.noop),
    ]
