"""Activate the 13 approved cities and the village of Toulel.

CEO approval: every approved location is live for Rider, Driver and Delivery.
Toulel stays on this same registry. National pricing profiles are not created
or switched on. Historical fares are not rewritten.

Toulel's stored centre is corrected only when it is missing or still the
retired pin near Maghama (15.485, -12.820). A surveyed centre is left as stored.
"""

import unicodedata

from django.db import migrations

from locations.toulel_geography import (
    TOULEL_LATITUDE,
    TOULEL_LONGITUDE,
    TOULEL_RADIUS_KM,
    coordinates_need_correction,
)

# Order matches cities.operating_catalog.APPROVED_OPERATING_CITIES.
APPROVED = (
    ("Aioun", "Hodh El Gharbi", "city"),
    ("Akjoujt", "Inchiri", "city"),
    ("Aleg", "Brakna", "city"),
    ("Atar", "Adrar", "city"),
    ("Kaédi", "Gorgol", "city"),
    ("Kiffa", "Assaba", "city"),
    ("Néma", "Hodh Ech Chargui", "city"),
    ("Nouadhibou", "Dakhlet Nouadhibou", "city"),
    ("Nouakchott", "Nouakchott", "city"),
    ("Rosso", "Trarza", "city"),
    ("Sélibaby", "Guidimakha", "city"),
    ("Tidjikja", "Tagant", "city"),
    ("Zouérat", "Tiris Zemmour", "city"),
    ("Toulel", "Gorgol", "village"),
)

SERVICE_CATALOG = {
    "rider": ["standard", "shared"],
    "driver": ["registration", "availability", "matching"],
    "delivery": ["food", "grocery", "pharmacy", "parcel", "document", "shopping"],
}

_BOROUGHS = frozenset({"nouakchott nord", "nouakchott ouest", "nouakchott sud"})
_ALIASES = {
    "kaedi": "kaedi",
    "aioun": "aioun",
    "aioun el atrouss": "aioun",
    "ayoun el atrous": "aioun",
    "selibaby": "selibaby",
    "zouerat": "zouerat",
    "zouerate": "zouerat",
    "nema": "nema",
}


def _city_key(value):
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    cleaned = []
    for ch in text.lower():
        cleaned.append(ch if ch.isalnum() else " ")
    return " ".join("".join(cleaned).split())


def _operating_key(name, approved_keys):
    key = _city_key(name)
    if not key:
        return None
    if key in _BOROUGHS or key.startswith("nouakchott"):
        return "nouakchott"
    if key.startswith("aioun") or key.startswith("ayoun"):
        return "aioun"
    if key in _ALIASES:
        return _ALIASES[key]
    if key in approved_keys:
        return key
    return None


def activate_operating_locations(apps, schema_editor):
    Region = apps.get_model("cities", "Region")
    City = apps.get_model("cities", "City")
    CityProfile = apps.get_model("cities", "CityProfile")
    CityServiceConfig = apps.get_model("cities", "CityServiceConfig")
    CityServiceArea = apps.get_model("cities", "CityServiceArea")

    approved_keys = {_operating_key(name, set()) or _city_key(name) for name, _region, _kind in APPROVED}
    # ``_operating_key`` with an empty approved set still resolves aliases.
    approved_keys = {key for key in approved_keys if key}

    grouped = {}
    for city in City.objects.select_related("region"):
        key = _operating_key(city.name, approved_keys)
        if key in approved_keys:
            grouped.setdefault(key, []).append(city)

    for name, region_name, kind in APPROVED:
        key = _operating_key(name, approved_keys)
        matches = grouped.get(key) or []
        if not matches and kind == "village":
            region, _created = Region.objects.get_or_create(
                name=region_name,
                defaults={"name_fr": region_name, "name_ar": "", "is_active": True},
            )
            city = City.objects.create(
                region=region,
                name=name,
                name_fr=name,
                name_ar="تولل",
                latitude=TOULEL_LATITUDE,
                longitude=TOULEL_LONGITUDE,
                is_active=True,
            )
            matches = [city]
            grouped[key] = matches

        for city in matches:
            updates = []
            if not city.is_active:
                city.is_active = True
                updates.append("is_active")
            if key == "toulel" and coordinates_need_correction(city.latitude, city.longitude):
                city.latitude = TOULEL_LATITUDE
                city.longitude = TOULEL_LONGITUDE
                updates.extend(["latitude", "longitude"])
            if key == "toulel" and not city.name_ar:
                city.name_ar = "تولل"
                updates.append("name_ar")
            if updates:
                city.save(update_fields=updates)

            profile, _created = CityProfile.objects.get_or_create(city=city)
            profile_updates = []
            if not profile.is_live:
                profile.is_live = True
                profile_updates.append("is_live")
            if key == "toulel" and not profile.code:
                profile.code = "TLL"
                profile_updates.append("code")
            if profile_updates:
                profile.save(update_fields=profile_updates)

            for service, categories in SERVICE_CATALOG.items():
                for category in categories:
                    row, _created = CityServiceConfig.objects.get_or_create(
                        city=city,
                        service=service,
                        category=category,
                        defaults={"is_active": True},
                    )
                    if not row.is_active:
                        row.is_active = True
                        row.save(update_fields=["is_active"])

        if key != "toulel" or not matches:
            continue
        village = next(
            (city for city in matches if _city_key(city.region.name) == "gorgol"),
            matches[0],
        )
        area, created = CityServiceArea.objects.get_or_create(
            city=village,
            name="Toulel village",
            defaults={
                "center_latitude": TOULEL_LATITUDE,
                "center_longitude": TOULEL_LONGITUDE,
                "radius_km": TOULEL_RADIUS_KM,
                "is_active": True,
                "notes": (
                    "Village service area. Centre 15°20′15″N, 12°49′28″W. "
                    "Radius 10 km covers the published 317 km² rural commune "
                    "as a circle. It is not a surveyed boundary."
                ),
            },
        )
        if not created and coordinates_need_correction(area.center_latitude, area.center_longitude):
            area.center_latitude = TOULEL_LATITUDE
            area.center_longitude = TOULEL_LONGITUDE
            area.radius_km = TOULEL_RADIUS_KM
            area.is_active = True
            area.save(
                update_fields=[
                    "center_latitude",
                    "center_longitude",
                    "radius_km",
                    "is_active",
                ]
            )


class Migration(migrations.Migration):
    dependencies = [
        ("cities", "0006_mauritania_expansion_cities"),
    ]

    operations = [
        migrations.RunPython(activate_operating_locations, migrations.RunPython.noop),
    ]
