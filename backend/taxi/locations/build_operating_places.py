"""Build the public place catalog from OpenStreetMap and the official admin seed.

Reads the downloaded OSM/Nominatim files when they exist. Writes one JSON file
used by the API and a copy imported by the three apps. Does not invent
coordinates or assign a neighborhood to a moughataa unless the name is that
moughataa.
"""
import json
import math
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = ROOT / ".qa-evidence"
BACKEND_OUT = Path(__file__).resolve().parent / "data" / "operating_places.json"
FRONTEND_OUT = ROOT / "frontend" / "src" / "data" / "operatingPlaces.json"

CITY_CENTERS = {
    "Nouakchott": (18.0735, -15.9582, 22),
    "Nouadhibou": (20.94188, -17.03842, 12),
    "Atar": (20.5169, -13.0489, 12),
    "Akjoujt": (19.7464, -14.3853, 10),
    "Rosso": (16.51378, -15.80503, 12),
    "Aleg": (17.0528, -13.9089, 10),
    "Kaedi": (16.1503, -13.5037, 12),
    "Selibaby": (15.15846, -12.1843, 10),
    "Kiffa": (16.6166, -11.4042, 12),
    "Aioun el Atrouss": (16.6614, -9.6149, 10),
    "Nema": (16.616, -7.2565, 12),
    "Tidjikja": (18.5564, -11.4272, 10),
    "Zouerate": (22.7354, -12.4783, 12),
}

FETCH_CITY = {
    "Aioun": "Aioun el Atrouss",
    "Zoueratt": "Zouerate",
}

# Official names already seeded from the 2025 addressing table. Arabic is set
# only for the Nouakchott wilayas and moughataas supplied as official names.
ADMIN = {
    "Nouakchott": [
        ("Nouakchott Ouest", "نواكشوط الغربية", "Tevragh Zeina", "تفرغ زينة", []),
        ("Nouakchott Ouest", "نواكشوط الغربية", "Ksar", "لكصر", []),
        ("Nouakchott Ouest", "نواكشوط الغربية", "Sebkha", "السبخة", []),
        ("Nouakchott Nord", "نواكشوط الشمالية", "Dar Naim", "دار النعيم", ["Dar Naïm"]),
        ("Nouakchott Nord", "نواكشوط الشمالية", "Teyarett", "تيارت", []),
        ("Nouakchott Nord", "نواكشوط الشمالية", "Toujounine", "توجنين", []),
        ("Nouakchott Sud", "نواكشوط الجنوبية", "Arafat", "عرفات", ["Araffat"]),
        ("Nouakchott Sud", "نواكشوط الجنوبية", "El Mina", "الميناء", []),
        ("Nouakchott Sud", "نواكشوط الجنوبية", "Riyad", "الرياض", ["Riyadh"]),
    ],
    "Nouadhibou": [
        ("Dakhlet Nouadhibou", "", "Nouadhibou", "", ["Boulenouar", "Inal"]),
    ],
    "Atar": [("Adrar", "", "Atar", "", ["Aïn Ehel Taya", "Choum", "Tawaz"])],
    "Akjoujt": [("Inchiri", "", "Akjoujt", "", [])],
    "Rosso": [("Trarza", "", "Rosso", "", ["Jidr El Mouhguen"])],
    "Aleg": [("Brakna", "", "Aleg", "", ["Aghchorguitt", "Bouhdida", "Cheggar"])],
    "Kaedi": [("Gorgol", "", "Kaédi", "", ["Djewol", "Néré Walo", "Toufoundé Civé", "Tokomadji"])],
    "Selibaby": [("Guidimakha", "", "Sélibaby", "", ["Hassi Cheggar", "Ould M'Bouni", "Tachott"])],
    "Kiffa": [("Assaba", "", "Kiffa", "", ["Aghoratt", "El Melgua", "Kouroudel", "Legrane", "Nouamleine"])],
    "Aioun el Atrouss": [
        ("Hodh El Gharbi", "", "Aïoun", "", ["Beneamane", "Doueirara", "Egjert", "N'Savenni", "Oum Lahyad", "Ten Hamadi"])
    ],
    "Nema": [
        (
            "Hodh Ech Chargui",
            "",
            "Néma",
            "",
            ["Achemine", "Agoueinit", "Bangou", "Beribavatt", "Mabrouk", "Hassi Attilla", "Jreif", "Noual", "Oum Avnadech"],
        )
    ],
    "Tidjikja": [("Tagant", "", "Tidjikja", "", ["Boubacar Ben Amer", "Lehsira", "Tensigh", "El Wahatt"])],
    "Zouerate": [("Tiris Zemmour", "", "Zouérat", "", [])],
}

RESEARCH_NAMES = [
    "Cité Plage", "Médina III", "Socogim", "Socogim Plage", "Cité SMAR", "Las Palmas",
    "El Basra", "Kouva", "Cité Concorde", "Cinquième arrondissement", "Phase 2", "Phase 5",
    "Îlot K", "Îlot K Extension", "F Nord", "C5", "C6", "Soukouk", "Aïn Talh",
    "Dar El Baraka", "Tensoueilem", "Hay Saken", "Zaatar", "Dar Essalam", "Mellah",
    "Bouhdida", "Dubaï", "Sarr Damba", "Tarhil", "Saada", "Dar El Beïda", "PK 7",
    "PK 11", "PK 17", "Centre-ville", "Carrefour Madrid", "Carrefour Bamako",
    "Carrefour Sabah", "Carrefour BMD", "Carrefour Mauritel", "Carrefour 24",
    "Carrefour Clinique", "Poteau 6", "Robinet 10", "Route de l'Espoir",
    "Route de Nouadhibou", "Route d'Akjoujt",
]

SPELLING_ALIASES = {
    "f nord": ["F-Nord", "F Nord"],
    "e nord": ["E-Nord", "E Nord"],
    "ten sweilim": ["Tensoueilem", "Ten Sweilim", "Tensweilim"],
    "ain ettalh": ["Aïn Talh", "Ain Talh", "Ain Ettalh"],
    "melleh": ["Mellah", "Melleh"],
    "etterhil": ["Tarhil", "Etterhil"],
    "zaatar": ["Zaatar"],
    "bouhdida": ["Bouhdida"],
    "las palmas": ["Las Palmas"],
}


def fold(value):
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(char for char in text if not unicodedata.combining(char))
    return " ".join(text.lower().replace("-", " ").replace("'", " ").split())


def kilometers(origin, lat, lng):
    radius = 6371.0
    p = math.pi / 180
    lat1, lng1 = origin
    x = (
        0.5
        - math.cos((lat - lat1) * p) / 2
        + math.cos(lat1 * p) * math.cos(lat * p) * (1 - math.cos((lng - lng1) * p)) / 2
    )
    return 2 * radius * math.asin(math.sqrt(max(0.0, min(1.0, x))))


def kind_for(row):
    place = row.get("place") or ""
    amenity = row.get("amenity") or ""
    tourism = row.get("tourism") or ""
    if place in {"suburb", "neighbourhood", "quarter", "village"}:
        return "neighborhood"
    if place == "town":
        return "neighborhood"
    if amenity == "marketplace" or amenity == "shop":
        return "landmark"
    if amenity in {"hospital", "clinic", "university", "school", "place_of_worship", "marketplace"}:
        return "landmark"
    if tourism == "hotel" or amenity == "tourism":
        return "landmark"
    if place in {"hospital", "clinic", "university", "school", "hotel", "marketplace", "place_of_worship"}:
        return "landmark"
    return "landmark"


def category_for(row):
    amenity = row.get("amenity") or row.get("place") or ""
    tourism = row.get("tourism") or ""
    if amenity in {"hospital", "clinic"}:
        return "health"
    if amenity in {"school", "university"}:
        return "education"
    if amenity == "place_of_worship":
        return "mosque"
    if amenity == "marketplace":
        return "market"
    if tourism == "hotel" or amenity == "hotel":
        return "hotel"
    return "area"


def load_rows():
    rows = []
    for path in (EVIDENCE / "osm-places.json", EVIDENCE / "nominatim-places.json", EVIDENCE / "osm-places-other.json"):
        if path.exists():
            rows.extend(json.loads(path.read_text(encoding="utf-8")))
    return rows


def official_index():
    index = {}
    for city, entries in ADMIN.items():
        for wilaya, wilaya_ar, moughataa, moughataa_ar, communes in entries:
            index[(city, fold(moughataa))] = (wilaya, wilaya_ar, moughataa, moughataa_ar)
            for extra in {
                "Arafat": ["Araffat"],
                "Riyad": ["Riyadh"],
                "Dar Naim": ["Dar Naïm", "Dar Naim"],
                "Kaédi": ["Kaedi"],
                "Sélibaby": ["Selibaby"],
                "Aïoun": ["Aioun", "Aioun el Atrouss"],
                "Néma": ["Nema"],
                "Zouérat": ["Zouerate", "Zoueratt"],
            }.get(moughataa, []):
                index[(city, fold(extra))] = (wilaya, wilaya_ar, moughataa, moughataa_ar)
    return index


def build():
    officials = official_index()
    places = []
    seen = set()

    for city, entries in ADMIN.items():
        for wilaya, wilaya_ar, moughataa, moughataa_ar, communes in entries:
            key = (city, "moughataa", fold(moughataa))
            seen.add(key)
            places.append({
                "id": f"admin-{fold(city)}-{fold(moughataa)}".replace(" ", "-"),
                "city": city,
                "wilaya": wilaya,
                "wilaya_ar": wilaya_ar,
                "moughataa": moughataa,
                "moughataa_ar": moughataa_ar,
                "kind": "moughataa",
                "category": "administration",
                "name_fr": moughataa,
                "name_ar": moughataa_ar,
                "aliases": [],
                "lat": None,
                "lng": None,
                "source": "mtnima-2025-admin-seed",
                "source_ref": "locations/migrations/0003_administrative_hierarchy.py",
                "verified": True,
                "coordinates_verified": False,
            })
            for commune in communes:
                if fold(commune) == fold(moughataa):
                    continue
                ckey = (city, "municipality", fold(commune))
                if ckey in seen:
                    continue
                seen.add(ckey)
                places.append({
                    "id": f"commune-{fold(city)}-{fold(commune)}".replace(" ", "-"),
                    "city": city,
                    "wilaya": wilaya,
                    "wilaya_ar": wilaya_ar,
                    "moughataa": moughataa,
                    "moughataa_ar": moughataa_ar,
                    "kind": "municipality",
                    "category": "administration",
                    "name_fr": commune,
                    "name_ar": "",
                    "aliases": [],
                    "lat": None,
                    "lng": None,
                    "source": "mtnima-2025-admin-seed",
                    "source_ref": "locations/migrations/0003_administrative_hierarchy.py",
                    "verified": True,
                    "coordinates_verified": False,
                })

    for row in load_rows():
        raw_city = FETCH_CITY.get(row.get("city"), row.get("city"))
        if raw_city not in CITY_CENTERS:
            continue
        try:
            lat = float(row["lat"])
            lng = float(row["lng"])
        except (KeyError, TypeError, ValueError):
            continue
        origin = CITY_CENTERS[raw_city]
        if kilometers(origin[:2], lat, lng) > origin[2]:
            continue
        name = (row.get("name_fr") or row.get("name") or "").strip()
        if not name or len(name) < 2 or fold(name) == "carrefour":
            continue
        folded = fold(name)
        official = officials.get((raw_city, folded))
        if official:
            for place in places:
                if (
                    place["city"] == raw_city
                    and place["kind"] == "moughataa"
                    and fold(place["name_fr"]) == fold(official[2])
                ):
                    if place["lat"] is None:
                        place["lat"] = round(lat, 6)
                        place["lng"] = round(lng, 6)
                        place["coordinates_verified"] = True
                        place["source"] = "openstreetmap"
                        place["source_ref"] = f"{row.get('osm_type')}/{row.get('osm_id')}"
                    if row.get("name_ar") and not place["name_ar"]:
                        place["name_ar"] = row["name_ar"]
                    break
            continue
        kind = kind_for(row)
        identity = (raw_city, kind, folded)
        if identity in seen:
            continue
        seen.add(identity)
        aliases = list(SPELLING_ALIASES.get(folded, []))
        places.append({
            "id": f"osm-{row.get('osm_type')}-{row.get('osm_id')}",
            "city": raw_city,
            "wilaya": official[0] if official else "",
            "wilaya_ar": official[1] if official else "",
            "moughataa": official[2] if official else "",
            "moughataa_ar": official[3] if official else "",
            "kind": kind,
            "category": "administration" if official else category_for(row),
            "name_fr": official[2] if official else name,
            "name_ar": (official[3] if official and official[3] else "") or row.get("name_ar") or "",
            "aliases": aliases,
            "lat": round(lat, 6),
            "lng": round(lng, 6),
            "source": "openstreetmap",
            "source_ref": f"{row.get('osm_type')}/{row.get('osm_id')}",
            "verified": True,
            "coordinates_verified": True,
        })

    for place in places:
        if place["city"] == "Nouakchott" and fold(place["name_fr"]) == "sebkha":
            for alias in ("Cinquième", "Cinquième arrondissement", "Cinquieme"):
                if alias not in place["aliases"]:
                    place["aliases"].append(alias)
        if place["city"] == "Nouakchott" and fold(place["name_fr"]) == "toujounine":
            for alias in ("Sixième", "Sixieme"):
                if alias not in place["aliases"]:
                    place["aliases"].append(alias)

    documented_path = Path(__file__).resolve().parent / "data" / "documented_names.json"
    if documented_path.exists():
        for row in json.loads(documented_path.read_text(encoding="utf-8")):
            city = row["city"]
            folded = fold(row["name_fr"])
            documented_folds = {folded}
            for alias in row.get("aliases") or []:
                if alias:
                    documented_folds.add(fold(alias))
            existing = None
            for place in places:
                names = [place.get("name_fr"), *(place.get("aliases") or [])]
                if place["city"] == city and any(fold(name) in documented_folds for name in names if name):
                    existing = place
                    break
            wilaya = ""
            wilaya_ar = ""
            moughataa_ar = ""
            if row.get("moughataa"):
                for place in places:
                    if (
                        place["city"] == city
                        and place["kind"] == "moughataa"
                        and fold(place["name_fr"]) == fold(row["moughataa"])
                    ):
                        wilaya = place.get("wilaya") or ""
                        wilaya_ar = place.get("wilaya_ar") or ""
                        moughataa_ar = place.get("moughataa_ar") or ""
                        break
            if existing:
                if row.get("moughataa") and not existing.get("moughataa"):
                    existing["moughataa"] = row["moughataa"]
                    existing["moughataa_ar"] = moughataa_ar
                    existing["wilaya"] = wilaya
                    existing["wilaya_ar"] = wilaya_ar
                if row.get("sector") and not existing.get("sector"):
                    existing["sector"] = row["sector"]
                for alias in row.get("aliases") or []:
                    if alias and alias not in existing["aliases"]:
                        existing["aliases"].append(alias)
                if not existing.get("source_label"):
                    existing["source_label"] = row.get("source_label") or ""
                continue
            places.append({
                "id": f"doc-{fold(city)}-{folded}".replace(" ", "-"),
                "city": city,
                "wilaya": wilaya,
                "wilaya_ar": wilaya_ar,
                "moughataa": row.get("moughataa") or "",
                "moughataa_ar": moughataa_ar,
                "kind": row.get("kind") or "neighborhood",
                "category": "area",
                "name_fr": row["name_fr"],
                "name_ar": row.get("name_ar") or "",
                "aliases": row.get("aliases") or [],
                "sector": row.get("sector") or "",
                "lat": None,
                "lng": None,
                "source": row.get("source") or "",
                "source_ref": row.get("source_label") or "",
                "verified": True,
                "coordinates_verified": False,
            })

    known = set()
    for place in places:
        for value in [place["name_fr"], place["name_ar"], *place["aliases"]]:
            if value:
                known.add((place["city"], fold(value)))
    unverified = []
    for name in RESEARCH_NAMES:
        if ("Nouakchott", fold(name)) in known:
            continue
        if name in {"PK 7", "PK 11", "PK 17"}:
            reason = (
                "Kilometer-point names appear in published project descriptions, including PK 17 "
                "both north of the city and south of it. No single coordinate or district was verified."
            )
        else:
            reason = (
                "Still on the research list. The sources checked did not verify this name, "
                "so it has no coordinate and no district."
            )
        unverified.append({
            "name": name,
            "city": "Nouakchott",
            "reason": reason,
        })

    def count(kind=None, coords=None):
        chosen = places
        if kind:
            chosen = [place for place in chosen if place["kind"] == kind]
        if coords is True:
            chosen = [place for place in chosen if place["lat"] is not None]
        if coords is False:
            chosen = [place for place in chosen if place["lat"] is None]
        return len(chosen)

    catalog = {
        "source": "OpenStreetMap, the 2025 MTNIMA administrative seed, the Tevragh Zeina commune presentation, and the 2014 Ateliers urban study. Names without coordinates are searchable and require a map or GPS pin.",
        "coverage_complete": False,
        "cities": sorted(CITY_CENTERS),
        "stats": {
            "cities": len(CITY_CENTERS),
            "moughataas": count("moughataa"),
            "moughataas_with_coordinates": count("moughataa", True),
            "municipalities": count("municipality"),
            "neighborhoods": count("neighborhood"),
            "landmarks": count("landmark"),
            "places_with_coordinates": count(coords=True),
            "places_without_coordinates": count(coords=False),
            "unverified_research_names": len(unverified),
            "arabic_names": sum(1 for place in places if place["name_ar"]),
        },
        "places": places,
        "unverified_names": unverified,
    }
    text = json.dumps(catalog, ensure_ascii=False, indent=2)
    BACKEND_OUT.parent.mkdir(parents=True, exist_ok=True)
    BACKEND_OUT.write_text(text, encoding="utf-8")
    FRONTEND_OUT.parent.mkdir(parents=True, exist_ok=True)
    FRONTEND_OUT.write_text(text, encoding="utf-8")
    print(json.dumps(catalog["stats"], indent=2))
    print("unverified", len(unverified))


if __name__ == "__main__":
    build()
