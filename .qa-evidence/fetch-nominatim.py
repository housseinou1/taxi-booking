"""Nominatim lookups for cities Overpass did not return, plus a short Nouakchott name check.

One request per second. A result is kept only when Nominatim places it in Mauritania
and within 25 km of the city center being searched.
"""
import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\nominatim-places.json")

SEARCHES = [
    ("Nouadhibou", 20.94188, -17.03842, "Nouadhibou"),
    ("Rosso", 16.51378, -15.80503, "Rosso Mauritanie"),
    ("Kaedi", 16.1503, -13.5037, "Kaédi"),
    ("Aleg", 17.0528, -13.9089, "Aleg Mauritanie"),
    ("Nema", 16.616, -7.2565, "Néma"),
    ("Zoueratt", 22.7354, -12.4783, "Zouérat"),
    ("Nouakchott", 18.0735, -15.9582, "Teyarett Nouakchott"),
    ("Nouakchott", 18.0735, -15.9582, "Socogim Nouakchott"),
    ("Nouakchott", 18.0735, -15.9582, "Hôpital National Nouakchott"),
    ("Nouakchott", 18.0735, -15.9582, "Université de Nouakchott"),
    ("Nouakchott", 18.0735, -15.9582, "Carrefour Madrid Nouakchott"),
    ("Nouakchott", 18.0735, -15.9582, "Îlot K Nouakchott"),
    ("Nouakchott", 18.0735, -15.9582, "Cité Plage Nouakchott"),
]


def km(a, b, c, e):
    radius = 6371.0
    p = math.pi / 180
    x = (
        0.5
        - math.cos((c - a) * p) / 2
        + math.cos(a * p) * math.cos(c * p) * (1 - math.cos((e - b) * p)) / 2
    )
    return 2 * radius * math.asin(math.sqrt(max(0, x)))


def search(city, lat, lng, query):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({
        "format": "jsonv2",
        "addressdetails": 1,
        "namedetails": 1,
        "limit": 8,
        "countrycodes": "mr",
        "q": query,
    })
    req = urllib.request.Request(url, headers={"User-Agent": "YALA-Technologies-Mauritania-address-catalog/1.0"})
    with urllib.request.urlopen(req, timeout=30) as response:
        payload = json.loads(response.read().decode())
    rows = []
    for item in payload:
        try:
            plat = float(item["lat"])
            plng = float(item["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        distance = km(lat, lng, plat, plng)
        if distance > 25:
            continue
        address = item.get("address") or {}
        if address.get("country_code") not in (None, "mr"):
            continue
        names = item.get("namedetails") or {}
        rows.append({
            "city": city,
            "osm_type": item.get("osm_type") or "nominatim",
            "osm_id": item.get("osm_id"),
            "name": item.get("name") or names.get("name") or query,
            "name_fr": names.get("name:fr") or item.get("name") or query,
            "name_ar": names.get("name:ar") or "",
            "place": item.get("type") or "",
            "amenity": item.get("category") or "",
            "tourism": "",
            "lat": plat,
            "lng": plng,
            "distance_km": round(distance, 2),
            "query": query,
        })
    return rows


def main():
    found = []
    for index, (city, lat, lng, query) in enumerate(SEARCHES):
        if index:
            time.sleep(1.1)
        try:
            rows = search(city, lat, lng, query)
            print(f"{query} {len(rows)}", flush=True)
            found.extend(rows)
        except Exception as exc:
            print(f"{query} ERROR {type(exc).__name__} {exc}", flush=True)
    OUT.write_text(json.dumps(found, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"TOTAL {len(found)}", flush=True)


if __name__ == "__main__":
    main()
