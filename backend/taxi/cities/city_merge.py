"""Permanently merge duplicate ``cities.City`` rows onto one canonical record.

The City Management UI used to hide duplicates. This module remaps every
foreign key that points at a duplicate onto the canonical city, keeps aliases
and Nouakchott administrative areas, then deletes the duplicate row. It never
touches pricing numbers, commissions or payment configuration.
"""

from __future__ import annotations

import logging
from collections import defaultdict

from django.apps import apps
from django.db import transaction
from django.db.models import ForeignKey, OneToOneField

from .models import City, CityProfile, Region
from .operating_catalog import (
    APPROVED_OPERATING_CITIES,
    is_approved_operating_city_name,
    is_nouakchott_borough,
    operating_key,
    select_operational_cities,
)
from .models import SERVICE_CATALOG
from .services import (
    ACTION_UPDATE,
    audit,
    ensure_city,
    ensure_service_catalog,
    normalize_name,
    set_service_active,
)

logger = logging.getLogger(__name__)

# Short codes that stay unique across the live operating set.
OPERATING_CODES = {
    "aioun": "AYN",
    "akjoujt": "AKJ",
    "aleg": "ALG",
    "atar": "ATR",
    "kaedi": "KAE",
    "kiffa": "KIF",
    "nema": "NEM",
    "nouadhibou": "NDB",
    "nouakchott": "NKC",
    "rosso": "ROS",
    "selibaby": "SEL",
    "tidjikja": "TDJ",
    "zouerat": "ZOU",
    "toulel": "TLL",
}

NOUAKCHOTT_AREAS = (
    ("Nouakchott Nord", "نواكشوط الشمالية", ("Dar Naim", "Teyarett", "Toujounine")),
    ("Nouakchott Ouest", "نواكشوط الغربية", ("Tevragh Zeina", "Ksar", "Sebkha")),
    ("Nouakchott Sud", "نواكشوط الجنوبية", ("Arafat", "El Mina", "Riyad")),
)

# Regions that were named after a city by a legacy seed. Empty ones are retired.
LEGACY_CITY_REGION_NAMES = frozenset({"atar", "kaedi", "nouadhibou", "rosso"})


def _existing_tables():
    from django.db import connection

    try:
        return set(connection.introspection.table_names())
    except Exception:  # pragma: no cover - no database yet
        return set()


def _city_fk_fields():
    """Every concrete FK / OneToOne that points at ``cities.City``."""
    city_model = City
    tables = _existing_tables()
    fields = []
    for model in apps.get_models():
        if model._meta.proxy or model._meta.abstract:
            continue
        # Skip apps whose tables are not migrated in this database (common in
        # isolated test runs). Production has the full schema.
        if tables and model._meta.db_table not in tables:
            continue
        for field in model._meta.local_fields:
            if not isinstance(field, (ForeignKey, OneToOneField)):
                continue
            if field.related_model is not city_model:
                continue
            fields.append((model, field))
    return fields


def _reference_count(city_id: int) -> int:
    total = 0
    for model, field in _city_fk_fields():
        if model._meta.app_label == "cities" and model.__name__ in {
            "CityProfile",
            "CityServiceConfig",
            "CityPricingProfile",
            "CityServiceArea",
            "CityAlias",
            "CitySubdivision",
        }:
            continue
        total += model.objects.filter(**{field.attname: city_id}).count()
    return total


def choose_canonical(matches: list[City]) -> City:
    """Pick the surviving row for one normalised name group."""
    if len(matches) == 1:
        return matches[0]

    # Prefer the approved operating selection when this group is an approved city.
    for row in select_operational_cities(matches):
        if row["city"].pk in {city.pk for city in matches}:
            return row["city"]

    scored = []
    for city in matches:
        profile = CityProfile.objects.filter(city=city).first()
        scored.append(
            (
                1 if is_nouakchott_borough(city.name) else 0,
                0 if (profile and profile.is_live) else 1,
                0 if city.is_active else 1,
                0 if (profile and profile.code) else 1,
                -_reference_count(city.pk),
                city.pk,
                city,
            )
        )
    scored.sort()
    return scored[0][-1]


@transaction.atomic
def merge_city_into(canonical: City, duplicate: City, *, actor=None, reason="") -> dict:
    """Remap every reference from ``duplicate`` onto ``canonical``, then delete it."""
    if canonical.pk == duplicate.pk:
        return {"merged": False, "reason": "same_row"}

    remapped = {}
    for model, field in _city_fk_fields():
        if model._meta.app_label == "cities" and model.__name__ == "City":
            continue
        qs = model.objects.filter(**{field.attname: duplicate.pk})
        count = qs.count()
        if not count:
            continue

        # OneToOne / unique (city, …) rows on the duplicate: keep canonical's,
        # drop the duplicate's after copying blank metadata.
        if isinstance(field, OneToOneField) or (
            model._meta.app_label == "cities"
            and model.__name__ in {"CityProfile", "CityPricingProfile"}
        ):
            dup_row = qs.first()
            can_row = model.objects.filter(**{field.attname: canonical.pk}).first()
            if model.__name__ == "CityProfile" and dup_row and can_row:
                updates = []
                if not can_row.code and dup_row.code:
                    can_row.code = dup_row.code
                    updates.append("code")
                if not can_row.is_live and dup_row.is_live:
                    can_row.is_live = True
                    updates.append("is_live")
                if updates:
                    can_row.save(update_fields=updates + ["updated_at"])
                dup_row.delete()
            elif can_row is not None:
                qs.delete()
            else:
                qs.update(**{field.attname: canonical.pk})
            remapped[f"{model._meta.label}.{field.name}"] = count
            continue

        if model._meta.app_label == "cities" and model.__name__ == "CityServiceConfig":
            for row in list(qs):
                exists = model.objects.filter(
                    city=canonical, service=row.service, category=row.category
                ).first()
                if exists:
                    if row.is_active and not exists.is_active:
                        exists.is_active = True
                        exists.save(update_fields=["is_active", "updated_at"])
                    row.delete()
                else:
                    row.city = canonical
                    row.save(update_fields=["city"])
            remapped[f"{model._meta.label}.{field.name}"] = count
            continue

        if model._meta.app_label == "cities" and model.__name__ == "CityServiceArea":
            for row in list(qs):
                exists = model.objects.filter(city=canonical, name=row.name).first()
                if exists:
                    row.delete()
                else:
                    row.city = canonical
                    row.save(update_fields=["city"])
            remapped[f"{model._meta.label}.{field.name}"] = count
            continue

        if model._meta.app_label == "cities" and model.__name__ == "CityAlias":
            for row in list(qs):
                exists = model.objects.filter(normalized_name=row.normalized_name).exclude(
                    pk=row.pk
                ).first()
                if exists:
                    row.delete()
                else:
                    row.city = canonical
                    row.save(update_fields=["city"])
            remapped[f"{model._meta.label}.{field.name}"] = count
            continue

        if model._meta.app_label == "cities" and model.__name__ == "CitySubdivision":
            for row in list(qs):
                exists = model.objects.filter(
                    city=canonical, group_name=row.group_name, name=row.name
                ).first()
                if exists:
                    row.delete()
                else:
                    row.city = canonical
                    row.save(update_fields=["city"])
            remapped[f"{model._meta.label}.{field.name}"] = count
            continue

        # Generic FK: avoid unique collisions by deleting only when a clash exists.
        unique_together = getattr(model._meta, "unique_together", ()) or ()
        constraints = [
            c.fields
            for c in model._meta.constraints
            if hasattr(c, "fields") and field.name in c.fields
        ]
        clash_fields = []
        for fields in list(unique_together) + constraints:
            if field.name in fields or field.attname in fields:
                clash_fields = [f for f in fields if f not in {field.name, field.attname}]
                break

        if clash_fields:
            for row in list(qs):
                lookup = {field.attname: canonical.pk}
                for other in clash_fields:
                    lookup[other] = getattr(row, other)
                if model.objects.filter(**lookup).exists():
                    row.delete()
                else:
                    setattr(row, field.attname, canonical.pk)
                    row.save(update_fields=[field.attname])
        else:
            qs.update(**{field.attname: canonical.pk})
        remapped[f"{model._meta.label}.{field.name}"] = count

    # Keep the discarded spelling as an alias of the survivor.
    CityAlias = apps.get_model("cities", "CityAlias")
    alias_key = normalize_name(duplicate.name)
    if alias_key and not CityAlias.objects.filter(normalized_name=alias_key).exists():
        CityAlias.objects.create(
            city=canonical,
            name=duplicate.name,
            normalized_name=alias_key,
        )

    if not canonicalize_name_match(canonical, duplicate):
        # Canonical already carries the preferred spelling.
        pass

    dup_repr = f"#{duplicate.pk} {duplicate.name} ({duplicate.region.name})"
    # Hard-delete the row. Django's cascade collector would also walk related
    # models whose tables may be absent in a partial test database; every FK we
    # care about was remapped above.
    city_id = duplicate.pk
    from django.db import connection

    with connection.cursor() as cursor:
        cursor.execute(
            f"DELETE FROM {City._meta.db_table} WHERE id = %s",
            [city_id],
        )

    audit(
        actor,
        ACTION_UPDATE,
        canonical,
        field_name="duplicate_merge",
        old_value=dup_repr,
        new_value=f"merged into #{canonical.pk}",
        reason=reason or "Permanent duplicate city merge",
    )
    return {
        "merged": True,
        "canonical_id": canonical.pk,
        "removed": dup_repr,
        "remapped": remapped,
    }


#: CEO-facing spellings for the approved operating set (accented where required).
PREFERRED_OPERATING_NAMES = {
    "aioun": "Aïoun",
    "aioun el atrouss": "Aïoun",
    "akjoujt": "Akjoujt",
    "aleg": "Aleg",
    "atar": "Atar",
    "kaedi": "Kaédi",
    "kiffa": "Kiffa",
    "nema": "Néma",
    "nouadhibou": "Nouadhibou",
    "nouakchott": "Nouakchott",
    "rosso": "Rosso",
    "selibaby": "Sélibaby",
    "tidjikja": "Tidjikja",
    "toulel": "Toulel",
    "zouerat": "Zouérat",
    "zouerate": "Zouérat",
}


def preferred_operating_name(name: str) -> str | None:
    """Return the CEO spelling for an operating city, if one is defined."""
    key = operating_key(name) or normalize_name(name)
    if not key:
        return None
    return PREFERRED_OPERATING_NAMES.get(key) or PREFERRED_OPERATING_NAMES.get(
        normalize_name(name)
    )


def apply_preferred_operating_name(city: City) -> bool:
    """Rewrite ``city.name`` to the accented CEO spelling when it differs."""
    target = preferred_operating_name(city.name)
    if not target or city.name == target:
        return False
    city.name = target
    if not city.name_fr or normalize_name(city.name_fr) == normalize_name(target):
        city.name_fr = target
    city.save(update_fields=["name", "name_fr", "normalized_name"])
    return True


def canonicalize_name_match(canonical: City, duplicate: City) -> bool:
    """Prefer accented CEO spellings (Kaédi, Sélibaby, Zouérat, Néma, Aïoun)."""
    return apply_preferred_operating_name(canonical)


def refresh_normalized_name(city: City) -> str:
    key = normalize_name(city.name)
    if getattr(city, "normalized_name", None) != key:
        city.normalized_name = key
        city.save(update_fields=["normalized_name"])
    return key


@transaction.atomic
def merge_all_duplicate_cities(*, actor=None) -> dict:
    """Merge every normalised-name group that has more than one city row."""
    groups = defaultdict(list)
    for city in City.objects.select_related("region"):
        # Nouakchott boroughs that were stored as cities fold into Nouakchott.
        key = operating_key(city.name) if is_nouakchott_borough(city.name) else normalize_name(
            city.name
        )
        if not key:
            continue
        if is_nouakchott_borough(city.name):
            key = "nouakchott"
        groups[key].append(city)

    report = {"groups": [], "merged": 0}
    for key, matches in sorted(groups.items()):
        if len(matches) < 2:
            continue
        canonical = choose_canonical(matches)
        group_report = {
            "key": key,
            "canonical_id": canonical.pk,
            "removed": [],
        }
        for duplicate in matches:
            if duplicate.pk == canonical.pk:
                continue
            # Re-fetch: earlier deletes in the same group may have removed it.
            if not City.objects.filter(pk=duplicate.pk).exists():
                continue
            duplicate = City.objects.select_related("region").get(pk=duplicate.pk)
            result = merge_city_into(
                canonical,
                duplicate,
                actor=actor,
                reason=f"Duplicate city group '{key}'",
            )
            if result.get("merged"):
                report["merged"] += 1
                group_report["removed"].append(result["removed"])
        report["groups"].append(group_report)
        refresh_normalized_name(City.objects.get(pk=canonical.pk))
    return report


def ensure_nouakchott_administrative_areas(*, actor=None) -> int:
    """Nouakchott stays one city; Nord / Ouest / Sud are administrative areas."""
    CitySubdivision = apps.get_model("cities", "CitySubdivision")
    capital, _ = ensure_city(name="Nouakchott", region_name="Nouakchott", actor=actor)
    created = 0
    for group_name, group_ar, communes in NOUAKCHOTT_AREAS:
        for commune in communes:
            _, was_created = CitySubdivision.objects.get_or_create(
                city=capital,
                group_name=group_name,
                name=commune,
                defaults={"group_name_ar": group_ar, "name_ar": ""},
            )
            if was_created:
                created += 1
    # Any leftover borough city rows become aliases of the capital.
    for city in list(City.objects.select_related("region")):
        if city.pk == capital.pk:
            continue
        if is_nouakchott_borough(city.name) or (
            operating_key(city.name) == "nouakchott" and normalize_name(city.name) != "nouakchott"
        ):
            merge_city_into(
                capital,
                city,
                actor=actor,
                reason="Nouakchott borough folded into capital administrative areas",
            )
    return created


def activate_all_operating_cities(*, actor=None) -> list[dict]:
    """Set every approved operating location active + live with services on."""
    from .services import SERVICE_CATALOG as catalog

    results = []
    for spec in APPROVED_OPERATING_CITIES:
        city, _ = ensure_city(
            name=spec["name"],
            region_name=spec["region"],
            actor=actor,
            refresh_names=True,
            reason="Activate approved operating city",
        )
        if not city.is_active:
            city.is_active = True
            city.save(update_fields=["is_active"])
        refresh_normalized_name(city)
        ensure_service_catalog(city)
        for service, categories in catalog.items():
            for category, _label in categories:
                set_service_active(
                    city, service, category, True, actor=actor, reason="Operating city live"
                )
        profile, _ = CityProfile.objects.get_or_create(city=city)
        code = OPERATING_CODES.get(operating_key(city.name) or "", "")
        updates = []
        if code and profile.code != code:
            # Avoid unique clashes: clear the code from any other profile first.
            CityProfile.objects.filter(code=code).exclude(pk=profile.pk).update(code="")
            profile.code = code
            updates.append("code")
        if not profile.is_live:
            profile.is_live = True
            updates.append("is_live")
        if updates:
            profile.save(update_fields=updates + ["updated_at"])
            if "is_live" in updates:
                audit(
                    actor,
                    "activate",
                    city,
                    field_name="is_live",
                    old_value=False,
                    new_value=True,
                    reason="Approved operating city set LIVE",
                )
        apply_preferred_operating_name(city)
        city.refresh_from_db()
        results.append(
            {
                "id": city.pk,
                "name": city.name,
                "code": CityProfile.objects.get(pk=profile.pk).code,
                "is_active": city.is_active,
                "is_live": True,
            }
        )
    return results


def retire_empty_legacy_regions(*, actor=None) -> list[str]:
    retired = []
    for region in Region.objects.all():
        if normalize_name(region.name) not in LEGACY_CITY_REGION_NAMES:
            continue
        if region.cities.exists():
            continue
        name = region.name
        region.is_active = False
        region.save(update_fields=["is_active"])
        retired.append(name)
        audit(
            actor,
            ACTION_UPDATE,
            None,
            field_name="legacy_region",
            old_value=name,
            new_value="retired (empty)",
            reason="Legacy city-named region emptied after duplicate merge",
        )
    return retired


def populate_all_normalized_names() -> int:
    updated = 0
    for city in City.objects.all():
        key = normalize_name(city.name)
        if city.normalized_name != key:
            city.normalized_name = key
            city.save(update_fields=["normalized_name"])
            updated += 1
    return updated


@transaction.atomic
def archive_non_approved_cities(*, actor=None) -> dict:
    """Deactivate every registry city that is not in the approved operating set.

    Rows are archived (``is_active=False``, ``is_live=False``), never deleted.
    Drivers, riders, couriers, trips and financial FKs stay intact. Neighborhood
    / place catalogs are not touched.
    """
    from .models import CityServiceConfig

    archived = []
    kept = []
    for city in City.objects.select_related("region"):
        # Keep the 14 approved operating locations. Borough leftovers are archived.
        if is_approved_operating_city_name(city.name) and not is_nouakchott_borough(city.name):
            kept.append({"id": city.pk, "name": city.name, "region": city.region.name})
            continue

        changed = False
        if city.is_active:
            city.is_active = False
            city.save(update_fields=["is_active"])
            changed = True
        profile = CityProfile.objects.filter(city=city).first()
        if profile and profile.is_live:
            profile.is_live = False
            profile.save(update_fields=["is_live", "updated_at"])
            changed = True
        CityServiceConfig.objects.filter(city=city, is_active=True).update(is_active=False)
        archived.append(
            {
                "id": city.pk,
                "name": city.name,
                "region": city.region.name,
                "changed": changed,
            }
        )
        if changed:
            audit(
                actor,
                ACTION_UPDATE,
                city,
                field_name="archive_non_approved",
                old_value="active/live",
                new_value="archived (inactive, not live)",
                reason="Unapproved small city archived; records preserved",
            )

    locations_archived = _archive_locations_non_approved()
    try:
        from locations.operating_cities import invalidate_operating_city_cache

        invalidate_operating_city_cache()
    except Exception:  # pragma: no cover
        pass

    return {
        "archived": archived,
        "archived_count": len(archived),
        "kept": kept,
        "kept_count": len(kept),
        "locations_archived": locations_archived,
    }


def _archive_locations_non_approved() -> list[dict]:
    """Mirror archive onto ``locations.City`` without deleting place catalogs."""
    try:
        from locations.models import City as LocationCity
        from locations.operating_cities import is_operating_metro_name
    except Exception:
        return []

    archived = []
    for city in LocationCity.objects.select_related("region"):
        if is_operating_metro_name(city.name):
            continue
        if not city.is_active:
            continue
        city.is_active = False
        city.save(update_fields=["is_active"])
        archived.append({"id": city.pk, "name": city.name, "region": city.region.name})
    return archived


@transaction.atomic
def run_permanent_city_correction(*, actor=None) -> dict:
    """Full correction: merge duplicates, activate operating set, seed areas."""
    merge_report = merge_all_duplicate_cities(actor=actor)
    areas = ensure_nouakchott_administrative_areas(actor=actor)
    activated = activate_all_operating_cities(actor=actor)
    archive_report = archive_non_approved_cities(actor=actor)
    names = populate_all_normalized_names()
    retired = retire_empty_legacy_regions(actor=actor)
    remaining = {
        key: [c.pk for c in cities]
        for key, cities in _duplicate_groups().items()
    }
    return {
        "merge": merge_report,
        "nouakchott_areas_created": areas,
        "activated": activated,
        "archived_non_approved": archive_report,
        "normalized_names_updated": names,
        "retired_regions": retired,
        "remaining_duplicates": remaining,
    }


def _duplicate_groups() -> dict[str, list[City]]:
    groups = defaultdict(list)
    for city in City.objects.select_related("region"):
        groups[normalize_name(city.name)].append(city)
    return {key: cities for key, cities in groups.items() if key and len(cities) > 1}
