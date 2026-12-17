"""One-request-per-second Nominatim lookups. A miss stays without coordinates."""
import json
import time
import urllib.parse
import urllib.request
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

OUT = Path(__file__).resolve().parent / "nominatim-places.json"
CENTERS = {
    "Nouakchott": (18.0735, -15.9582, 22),
    "Nouadhibou": (20.94188, -17.03842, 12),
    "Rosso": (16.51378, -15.80503, 12),
    "Aleg": (17.0528, -13.9089, 10),
    "Nema": (16.616, -7.2565, 12),
    "Aioun el Atrouss": (16.6614, -9.6149, 10),
    "Akjoujt": (19.7464, -14.3853, 10),
    "Zouerate": (22.7354, -12.4783, 12),
    "Kaedi": (16.1503, -13.5037, 12),
}
QUERIES = [
    ("Nouakchott", "Carrefour BMD"),
    ("Nouakchott", "Carrefour Sabah"),
    ("Nouakchott", "Carrefour Bamako"),
    ("Nouakchott", "Carrefour 24 Nouakchott"),
    ("Nouakchott", "Carrefour Mauritel"),
    ("Nouakchott", "Soukouk Nouakchott"),
    ("Nouakchott", "Saada Nouakchott"),
    ("Rosso", "Gare Rosso"),
    ("Aleg", "Aleg Mauritanie"),
    ("Nema", "Néma Mauritanie"),
    ("Aioun el Atrouss", "Aïoun El Atrouss"),
    ("Akjoujt", "Akjoujt"),
    ("Zouerate", "Zouérat"),
]


def km(lat, lng, center):
    clat, clng, _radius = center
    dlat = radians(lat - clat)
    dlng = radians(lng - clng)
    a = sin(dlat / 2) ** 2 + cos(radians(clat)) * cos(radians(lat)) * sin(dlng / 2) ** 2
    return 2 * 6371 * asin(sqrt(a))


def fetch(query):
    params = urllib.parse.urlencode({
        "q": f"{query}, Mauritania",
        "format": "jsonv2",
        "limit": 3,
        "countrycodes": "mr",
    })
    request = urllib.request.Request(
        f"https://nominatim.openstreetmap.org/search?{params}",
        headers={"User-Agent": "YALA-Technologies-local-geography/1.0"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read().decode("utf-8"))


def main():
    existing = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else []
    seen = {(row.get("osm_type"), row.get("osm_id")) for row in existing}
    added = 0
    for city, query in QUERIES:
        payload = None
        for attempt in range(3):
            try:
                payload = fetch(query)
                break
            except Exception as exc:
                print(f"RETRY {city} {query} {attempt + 1}: {exc}")
                time.sleep(2 + attempt)
        time.sleep(1.1)
        if not payload:
            print(f"NONE {city} {query}")
            continue
        center = CENTERS[city]
        kept = False
        for row in payload:
            lat = float(row["lat"])
            lng = float(row["lon"])
            distance = km(lat, lng, center)
            if distance > center[2]:
                continue
            name = (row.get("name") or "").strip()
            if not name:
                continue
            key = (row.get("osm_type"), row.get("osm_id"))
            if key in seen:
                print(f"HAVE {city} {name}")
                kept = True
                break
            seen.add(key)
            existing.append({
                "city": city,
                "osm_type": row.get("osm_type"),
                "osm_id": row.get("osm_id"),
                "name": name,
                "name_fr": name,
                "name_ar": "",
                "place": row.get("type") or "",
                "amenity": row.get("category") or "",
                "tourism": "",
                "lat": lat,
                "lng": lng,
                "distance_km": round(distance, 2),
                "query": query,
            })
            added += 1
            kept = True
            print(f"ADD {city} {name} {lat:.5f},{lng:.5f} {distance:.2f}km")
            break
        if not kept:
            print(f"NONE {city} {query}")
    OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"ADDED {added}")


if __name__ == "__main__":
    main()
