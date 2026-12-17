"""Operational city catalog for YALA.

The registry can contain smaller towns and more than one row for the same
place. Operational lists expose one row for each approved location: the 13
wilaya capitals and the village of Toulel. Rows that are not selected stay
in the database. This module never deletes or rewrites a city.
"""

from __future__ import annotations

import unicodedata

# Display names match the CEO-approved selector list. Toulel is a village in
# Gorgol, not a fourteenth wilaya capital. ``kind`` is "city" when omitted.
APPROVED_OPERATING_CITIES: tuple[dict, ...] = (
    {"name": "Aioun", "region": "Hodh El Gharbi"},
    {"name": "Akjoujt", "region": "Inchiri"},
    {"name": "Aleg", "region": "Brakna"},
    {"name": "Atar", "region": "Adrar"},
    {"name": "Kaédi", "region": "Gorgol"},
    {"name": "Kiffa", "region": "Assaba"},
    {"name": "Néma", "region": "Hodh Ech Chargui"},
    {"name": "Nouadhibou", "region": "Dakhlet Nouadhibou"},
    {"name": "Nouakchott", "region": "Nouakchott"},
    {"name": "Rosso", "region": "Trarza"},
    {"name": "Sélibaby", "region": "Guidimakha"},
    {"name": "Tidjikja", "region": "Tagant"},
    {"name": "Zouérat", "region": "Tiris Zemmour"},
    {"name": "Toulel", "region": "Gorgol", "kind": "village"},
)

_BOROUGHS = frozenset({"nouakchott nord", "nouakchott ouest", "nouakchott sud"})
_LEGACY_REGION = {
    "atar": "adrar",
    "kaedi": "gorgol",
    "nouadhibou": "dakhlet nouadhibou",
    "rosso": "trarza",
}
# Normalized alias → operating key (must match operating_key(spec["name"]))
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


def city_key(value) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    cleaned = []
    for ch in text.lower():
        cleaned.append(ch if ch.isalnum() else " ")
    return " ".join("".join(cleaned).split())


def is_nouakchott_borough(name) -> bool:
    return city_key(name) in _BOROUGHS


def operating_key(name) -> str | None:
    key = city_key(name)
    if not key:
        return None
    if key in _BOROUGHS or key.startswith("nouakchott"):
        return "nouakchott"
    if key.startswith("aioun") or key.startswith("ayoun"):
        return "aioun"
    if key in _ALIASES:
        return _ALIASES[key]
    for spec in APPROVED_OPERATING_CITIES:
        if key == city_key(spec["name"]):
            return key
    return None


def is_approved_operating_city_name(name) -> bool:
    """True when ``name`` is an approved operating location (or a known alias)."""
    key = operating_key(name)
    if not key:
        return False
    approved = {city_key(spec["name"]) for spec in APPROVED_OPERATING_CITIES}
    return key in approved


def _region_score(region_name, approved_region) -> int:
    raw = city_key(region_name)
    approved = city_key(approved_region)
    if raw == approved:
        return 2
    mapped = _LEGACY_REGION.get(raw)
    return 1 if mapped == approved else 0


def _reference_counts(city_ids: list[int]) -> dict[int, int]:
    if not city_ids:
        return {}
    from django.contrib.auth import get_user_model
    from django.db.models import Count

    User = get_user_model()
    counts = {city_id: 0 for city_id in city_ids}
    rows = (
        User.objects.filter(city_id__in=city_ids)
        .values("city_id")
        .annotate(total=Count("id"))
    )
    for row in rows:
        counts[row["city_id"]] = row["total"]
    return counts


def operational_cities_queryset():
    """Return a queryset containing only the operational cities."""
    from .models import City
    selected = select_operational_cities(
        City.objects.filter(is_active=True).select_related('region')
    )
    city_ids = [row['city'].pk for row in selected]
    return City.objects.filter(pk__in=city_ids)


def get_operational_cities_queryset():
    """Helper function that returns operational cities queryset for use in serializers."""
    return operational_cities_queryset()


def select_operational_cities(cities) -> list[dict]:
    """Pick one existing registry row per approved city.

    Preference order: a real city over a Nouakchott borough, a row that
    already has users, the approved wilaya, then the lowest id. Other rows
    are reported as hidden duplicates and are not modified.
    """
    grouped: dict[str, list] = {}
    for city in cities:
        key = operating_key(getattr(city, "name", None))
        if not key:
            continue
        grouped.setdefault(key, []).append(city)

    chosen_ids = []
    preliminary = []
    for spec in APPROVED_OPERATING_CITIES:
        key = operating_key(spec["name"])
        matches = grouped.get(key) or []
        if not matches:
            continue
        preliminary.append((spec, matches))
        chosen_ids.extend(city.pk for city in matches)

    counts = _reference_counts(chosen_ids)
    selected = []
    for spec, matches in preliminary:
        def sort_key(city, spec=spec):
            borough = 1 if is_nouakchott_borough(city.name) else 0
            refs = counts.get(city.pk, 0)
            region_score = _region_score(city.region.name, spec["region"])
            active = 1 if city.is_active else 0
            # The official wilaya wins over a legacy region row that happens to have accounts.
            return (borough, -region_score, -active, -refs, city.pk)

        pick = sorted(matches, key=sort_key)[0]
        hidden = [city.pk for city in matches if city.pk != pick.pk]
        selected.append(
            {
                "city": pick,
                "operating_name": spec["name"],
                "operating_region": spec["region"],
                "place_kind": spec.get("kind") or "city",
                "hidden_duplicate_ids": hidden,
            }
        )
    return selected
