"""Rate-limited Nominatim lookups for named places the first pass missed.

Keeps a result only when Nominatim returns coordinates inside the city radius.
Does not invent a point when the lookup times out or returns nothing.
"""
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent / "nominatim-places.json"
CENTERS = {
    "Nouadhibou": (20.93, -17.03, 18),
    "Rosso": (16.51, -15.81, 12),
    "Kaedi": (16.15, -13.51, 12),
    "Aleg": (17.05, -13.91, 12),
    "Nema": (16.62, -7.25, 12),
    "Zouerate": (22.73, -12.47, 15),
    "Nouakchott": (18.08, -15.98, 22),
}
QUERIES = [
    ("Nouadhibou", "Cansado"),
    ("Nouadhibou", "Numerowatt"),
    ("Nouadhibou", "Nouadhibou port"),
    ("Rosso", "Rosso marché"),
    ("Kaedi", "Kaédi marché"),
    ("Aleg", "Aleg marché"),
    ("Nema", "Néma marché"),
    ("Zouerate", "Zouérat"),
    ("Nouakchott", "Marché Capitale"),
    ("Nouakchott", "Marché Sixième"),
    ("Nouakchott", "Carrefour Madrid"),
]


def km(lat, lng, center):
    from math import asin, cos, radians, sin, sqrt
    clat, clng, _radius = center
    dlat = radians(lat - clat)
    dlng = radians(lng - clng)
    a = sin(dlat / 2) ** 2 + cos(radians(clat)) * cos(radians(lat)) * sin(dlng / 2) ** 2
    return 2 * 6371 * asin(sqrt(a))


def fetch(query):
    params = urllib.parse.urlencode({
        "q": f"{query}, Mauritania",
        "format": "jsonv2",
        "addressdetails": 1,
        "limit": 3,
        "countrycodes": "mr",
    })
    url = f"https://nominatim.openstreetmap.org/search?{params}"
    request = urllib.request.Request(url, headers={"User-Agent": "YALA-Technologies-local-geography/1.0"})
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
                print(f"RETRY {city} {query} attempt {attempt + 1}: {exc}")
                time.sleep(2 + attempt)
        time.sleep(1.1)
        if not payload:
            print(f"NONE {city} {query}")
            continue
        center = CENTERS[city]
        for row in payload:
            lat = float(row["lat"])
            lng = float(row["lon"])
            distance = km(lat, lng, center)
            if distance > center[2]:
                continue
            key = (row.get("osm_type"), row.get("osm_id"))
            if key in seen:
                print(f"HAVE {city} {query}")
                continue
            seen.add(key)
            existing.append({
                "city": city,
                "osm_type": row.get("osm_type"),
                "osm_id": row.get("osm_id"),
                "name": row.get("name") or query,
                "name_fr": row.get("namedetails", {}).get("name:fr") or row.get("name") or query,
                "name_ar": row.get("namedetails", {}).get("name:ar") or "",
                "place": (row.get("type") or ""),
                "amenity": (row.get("category") or ""),
                "tourism": "",
                "lat": lat,
                "lng": lng,
                "distance_km": round(distance, 2),
                "query": query,
            })
            added += 1
            print(f"ADD {city} {row.get('name')} {lat:.5f},{lng:.5f} {distance:.2f}km")
            break
    OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"ADDED {added}")


if __name__ == "__main__":
    main()
