"""Reconcile duplicate registry rows and open live operations only when ready.

A city goes live only when it already has stored coordinates and one unique
identification code. Coordinates are never invented. City-specific prices are
never created. Redundant rows are archived after their accounts are moved;
they are not deleted.
"""

from __future__ import annotations

from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, transaction
from django.db.models import ForeignKey

from cities.models import (
    SERVICE_CATALOG,
    City,
    CityAlias,
    CityProfile,
    CityServiceConfig,
    CitySubdivision,
)
from cities.services import normalize_name

# Codes already assigned to wilaya seats, the capital and Toulel.
# Town proposals stay proposals until a code is stored on the city record.
OFFICIAL_CODES = {
    "atar": "ATR",
    "kiffa": "KIF",
    "aleg": "ALG",
    "nouadhibou": "NDB",
    "kaedi": "KAE",
    "selibaby": "SEL",
    "nema": "NEM",
    "aioun": "AYN",
    "aioun el atrouss": "AYN",
    "akjoujt": "AKJ",
    "tidjikja": "TDJ",
    "zouerate": "ZOU",
    "zouerat": "ZOU",
    "rosso": "ROS",
    "nouakchott": "NKC",
    "toulel": "TLL",
}

LEGACY_WILAYA = {
    "atar": "adrar",
    "kaedi": "gorgol",
    "nouadhibou": "dakhlet nouadhibou",
    "rosso": "trarza",
}

NOUAKCHOTT_GROUPS = (
    ("Nouakchott Nord", "نواكشوط الشمالية", ("Dar Naim", "Teyarett", "Toujounine")),
    ("Nouakchott Ouest", "نواكشوط الغربية", ("Tevragh Zeina", "Ksar", "Sebkha")),
    ("Nouakchott Sud", "نواكشوط الجنوبية", ("Arafat", "El Mina", "Riyad")),
)

_OWN_TABLES = {
    "cities.cityprofile",
    "cities.cityserviceconfig",
    "cities.cityservicearea",
    "cities.citypricingprofile",
    "cities.cityalias",
    "cities.citysubdivision",
}


def has_stored_coordinates(city) -> bool:
    latitude = city.latitude
    longitude = city.longitude
    if latitude in (None, 0, 0.0) or longitude in (None, 0, 0.0):
        return False
    return True


def _legacy_region(city) -> bool:
    region_key = normalize_name(city.region.name)
    return region_key == normalize_name(city.name) and region_key in LEGACY_WILAYA


def _account_count(city):
    User = get_user_model()
    if User._meta.db_table not in set(connection.introspection.table_names()):
        return 0
    return User.objects.filter(city=city).count()


def _choose_primary(matches):
    def sort_key(city):
        users = _account_count(city)
        return (
            1 if _legacy_region(city) else 0,
            0 if has_stored_coordinates(city) else 1,
            0 if city.is_active else 1,
            -users,
            city.pk,
        )

    return sorted(matches, key=sort_key)[0]


def _remember_alias(primary, name):
    normalized = normalize_name(name)
    if not normalized:
        return
    CityAlias.objects.get_or_create(
        normalized_name=normalized,
        defaults={"city": primary, "name": name},
    )


def _move_dependents(duplicate, primary):
    """Point foreign keys at the primary row. Child city tables stay put."""
    moved = 0
    tables = set(connection.introspection.table_names())
    for model in apps.get_models():
        label = model._meta.label_lower
        if label in _OWN_TABLES or model._meta.db_table not in tables:
            continue
        for field in model._meta.get_fields():
            if not isinstance(field, ForeignKey) or field.related_model is not City:
                continue
            rows = model.objects.filter(**{field.attname: duplicate.pk})
            for row in rows.iterator():
                setattr(row, field.attname, primary.pk)
                row.save(update_fields=[field.attname])
                moved += 1
    return moved


def _release_code(city):
    profile = CityProfile.objects.filter(city=city).first()
    if profile is None:
        return
    profile.is_live = False
    profile.code = ""
    profile.save(update_fields=["is_live", "code", "updated_at"])


def _archive(duplicate, primary):
    profile = CityProfile.objects.filter(city=duplicate).first()
    if profile is not None:
        profile.is_live = False
        profile.code = ""
        profile.save(update_fields=["is_live", "code", "updated_at"])
    if duplicate.is_active:
        duplicate.is_active = False
        duplicate.save(update_fields=["is_active"])
    _remember_alias(primary, duplicate.name)
    if duplicate.name_fr:
        _remember_alias(primary, duplicate.name_fr)


def reconcile_duplicate_cities():
    """Archive redundant rows after their accounts have moved to the primary."""
    groups = {}
    for city in City.objects.select_related("region"):
        groups.setdefault(normalize_name(city.name), []).append(city)

    report = []
    for key, matches in groups.items():
        active = [city for city in matches if city.is_active]
        if len(active) < 2:
            continue
        primary = _choose_primary(active)
        for duplicate in active:
            if duplicate.pk == primary.pk:
                continue
            try:
                with transaction.atomic():
                    moved = _move_dependents(duplicate, primary)
                    _archive(duplicate, primary)
            except IntegrityError:
                _release_code(duplicate)
                report.append(
                    {
                        "name": duplicate.name,
                        "duplicate_id": duplicate.pk,
                        "primary_id": primary.pk,
                        "archived": False,
                        "moved": 0,
                        "blocked": ["A related record could not be moved, so this row was kept."],
                    }
                )
                continue
            report.append(
                {
                    "name": duplicate.name,
                    "region": duplicate.region.name,
                    "duplicate_id": duplicate.pk,
                    "primary_id": primary.pk,
                    "primary_region": primary.region.name,
                    "archived": True,
                    "moved": moved,
                    "legacy_region": _legacy_region(duplicate),
                }
            )
    return report


def assign_known_code(city):
    """Fill a blank code from the existing identification scheme. Never overwrite."""
    profile, _created = CityProfile.objects.get_or_create(city=city)
    if profile.code:
        return profile.code
    code = OFFICIAL_CODES.get(normalize_name(city.name))
    if not code:
        return ""
    if CityProfile.objects.exclude(pk=profile.pk).filter(code=code).exists():
        return ""
    profile.code = code
    profile.save(update_fields=["code", "updated_at"])
    return code


def activation_blockers(city):
    """Reasons this city must stay off the live list. Empty means it can open."""
    if not city.is_active:
        return ["This row is an archived duplicate."]
    blockers = []
    if not has_stored_coordinates(city):
        blockers.append("Stored coordinates are missing.")
    profile = CityProfile.objects.filter(city=city).first()
    code = (profile.code if profile else "") or ""
    if not code:
        blockers.append("Identification code is not assigned.")
    elif CityProfile.objects.exclude(city=city).filter(code=code).exists():
        blockers.append("Identification code is already used by another city.")
    return blockers


def preview_activation():
    """Describe which active cities can go live. This does not change any row."""
    ready = []
    held = []
    for city in City.objects.filter(is_active=True).select_related("region"):
        profile = CityProfile.objects.filter(city=city).first()
        blockers = activation_blockers(city)
        row = {
            "id": city.pk,
            "name": city.name,
            "region": city.region.name,
            "code": (profile.code if profile else "") or "",
            "is_live": bool(profile and profile.is_live),
            "blockers": blockers,
        }
        if blockers:
            held.append(row)
        else:
            ready.append(row)
    return {
        "ready_count": len(ready),
        "held_count": len(held),
        "already_live": sum(1 for row in ready if row["is_live"]),
        "ready": ready,
        "held": held,
    }


def open_ready_cities():
    """Open live operations for every active city that already has the essentials."""
    opened = []
    held = []
    for city in City.objects.select_related("region"):
        if not city.is_active:
            continue
        assign_known_code(city)
        blockers = activation_blockers(city)
        profile, _created = CityProfile.objects.get_or_create(city=city)
        if blockers:
            if profile.is_live:
                profile.is_live = False
                profile.save(update_fields=["is_live", "updated_at"])
            held.append({"id": city.pk, "name": city.name, "region": city.region.name, "blockers": blockers})
            continue
        if profile.is_live:
            opened.append({"id": city.pk, "name": city.name, "code": profile.code, "already_live": True})
            continue
        for service, categories in SERVICE_CATALOG.items():
            for category, _label in categories:
                CityServiceConfig.objects.get_or_create(
                    city=city,
                    service=service,
                    category=category,
                    defaults={"is_active": True},
                )
            CityServiceConfig.objects.filter(city=city, service=service, is_active=False).update(
                is_active=True
            )
        if not profile.is_live:
            profile.is_live = True
            profile.save(update_fields=["is_live", "updated_at"])
        opened.append({"id": city.pk, "name": city.name, "code": profile.code})
    return {"opened": opened, "held": held}


def ensure_nouakchott_subdivisions():
    """One capital city, three moughataas, nine communes. No extra capital row."""
    capital = (
        City.objects.filter(name__iexact="Nouakchott", region__name__iexact="Nouakchott")
        .order_by("id")
        .first()
    )
    if capital is None:
        capital = City.objects.filter(name__iexact="Nouakchott").order_by("id").first()
    if capital is None:
        return 0
    created = 0
    for group_name, group_ar, communes in NOUAKCHOTT_GROUPS:
        for commune in communes:
            source = City.objects.filter(name__iexact=commune).exclude(pk=capital.pk).first()
            latitude = longitude = None
            name_ar = ""
            if source is not None and has_stored_coordinates(source):
                latitude = source.latitude
                longitude = source.longitude
            if source is not None and source.name_ar:
                name_ar = source.name_ar
            _row, was_created = CitySubdivision.objects.get_or_create(
                city=capital,
                group_name=group_name,
                name=commune,
                defaults={
                    "group_name_ar": group_ar,
                    "name_ar": name_ar,
                    "latitude": latitude,
                    "longitude": longitude,
                },
            )
            if was_created:
                created += 1
    return created


def reconcile_and_prepare():
    duplicates = reconcile_duplicate_cities()
    coverage = open_ready_cities()
    subdivisions = ensure_nouakchott_subdivisions()
    return {
        "duplicates": duplicates,
        "opened": coverage["opened"],
        "held": coverage["held"],
        "subdivisions_created": subdivisions,
    }
