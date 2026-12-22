"""Create an active OpsCityProfile for every approved operating location.

All 14 CEO-approved cities already exist in locations.City and are active.
Only the six cities with an OpsCityProfile render an administration row on the
multi-city page; the rest show "Not recorded" and Toulel never appears in the
working-city catalog used for the missing-row check. This migration creates
the missing profiles with the same defaults as the existing ones
(Africa/Nouakchott, MRU) and never downgrades an existing profile, never
creates cities, and never touches pricing.
"""

import unicodedata

from django.db import migrations

# Canonical name -> match keys (accent-insensitive). Same list as
# locations 0005_activate_toulel_coordinates.
APPROVED = (
    ("Nouakchott", ("nouakchott",)),
    ("Nouadhibou", ("nouadhibou",)),
    ("Rosso", ("rosso",)),
    ("Atar", ("atar",)),
    ("Kaédi", ("kaedi",)),
    ("Kiffa", ("kiffa",)),
    ("Néma", ("nema",)),
    ("Aïoun", ("aioun", "ayoun")),
    ("Aleg", ("aleg",)),
    ("Tidjikja", ("tidjikja",)),
    ("Sélibaby", ("selibaby",)),
    ("Zouérat", ("zouerat", "zouerate")),
    ("Akjoujt", ("akjoujt",)),
    ("Toulel", ("toulel", "touleli")),
)


def _key(value):
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return " ".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def _matches(city_name, canonical, aliases):
    key = _key(city_name)
    if canonical == "Nouakchott" and key.startswith("nouakchott"):
        return True
    if canonical == "Aïoun" and (key.startswith("aioun") or key.startswith("ayoun")):
        return True
    return key == _key(canonical) or key in aliases


def activate_profiles(apps, schema_editor):
    City = apps.get_model("locations", "City")
    OpsCityProfile = apps.get_model("operations", "OpsCityProfile")
    cities = list(City.objects.filter(is_active=True))

    for canonical, aliases in APPROVED:
        for city in cities:
            if not _matches(city.name, canonical, aliases):
                continue
            profile, created = OpsCityProfile.objects.get_or_create(
                city_id=city.id,
                defaults={
                    "status": "active",
                    "timezone": "Africa/Nouakchott",
                    "currency": "MRU",
                    "service_zones": [],
                    "notes": "",
                },
            )
            if not created and profile.status == "suspended":
                # Never silently reactivate a suspended city; leave it for an admin.
                continue


def noop(apps, schema_editor):
    # Profiles are operational records; removing them would hide cities again.
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("operations", "0020_rename_operations__status_2c2f68_idx_operations__status_7c054d_idx_and_more"),
        ("locations", "0005_activate_toulel_coordinates"),
    ]

    operations = [
        migrations.RunPython(activate_profiles, noop),
    ]
