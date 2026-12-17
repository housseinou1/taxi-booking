"""Retry the 12 cities that the Kumi mirror rate-limited. Pause between requests."""
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

CITIES = [
    ("Nouadhibou", 20.94188, -17.03842, 10000),
    ("Rosso", 16.51378, -15.80503, 8000),
    ("Kaedi", 16.1503, -13.5037, 8000),
    ("Kiffa", 16.6166, -11.4042, 8000),
    ("Nema", 16.616, -7.2565, 8000),
    ("Zoueratt", 22.7354, -12.4783, 8000),
    ("Atar", 20.5169, -13.0489, 8000),
    ("Akjoujt", 19.7464, -14.3853, 6000),
    ("Aleg", 17.0528, -13.9089, 6000),
    ("Selibaby", 15.15846, -12.1843, 6000),
    ("Aioun", 16.6614, -9.6149, 6000),
    ("Tidjikja", 18.5564, -11.4272, 6000),
]
OUT = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\osm-places-other.json")
MIRROR = "https://overpass-api.de/api/interpreter"


def query(city, lat, lng, radius):
    ql = (
        f"[out:json][timeout:25];("
        f'node["place"~"suburb|neighbourhood|quarter"]["name"](around:{radius},{lat},{lng});'
        f'way["place"~"suburb|neighbourhood|quarter"]["name"](around:{radius},{lat},{lng});'
        f'node["amenity"~"hospital|clinic|university|marketplace|place_of_worship"]["name"](around:{min(radius, 6000)},{lat},{lng});'
        f'node["tourism"="hotel"]["name"](around:{min(radius, 6000)},{lat},{lng});'
        f");out center tags;"
    )
    data = urllib.parse.urlencode({"data": ql}).encode()
    req = urllib.request.Request(
        MIRROR,
        data=data,
        headers={"User-Agent": "YALA-Technologies-Mauritania-address-catalog/1.0 (local research)"},
    )
    with urllib.request.urlopen(req, timeout=45) as response:
        body = response.read().decode()
    payload = json.loads(body)
    rows = []
    for element in payload.get("elements", []):
        tags = element.get("tags") or {}
        name = tags.get("name") or tags.get("name:fr") or ""
        if not name:
            continue
        if "lat" in element:
            plat, plng = element["lat"], element["lon"]
        else:
            center = element.get("center") or {}
            if "lat" not in center:
                continue
            plat, plng = center["lat"], center["lon"]
        rows.append({
            "city": city,
            "osm_type": element.get("type"),
            "osm_id": element.get("id"),
            "name": name,
            "name_fr": tags.get("name:fr") or name,
            "name_ar": tags.get("name:ar") or "",
            "place": tags.get("place") or "",
            "amenity": tags.get("amenity") or "",
            "tourism": tags.get("tourism") or "",
            "lat": plat,
            "lng": plng,
        })
    return rows


def main():
    all_rows = []
    for index, (city, lat, lng, radius) in enumerate(CITIES):
        if index:
            time.sleep(8)
        try:
            rows = query(city, lat, lng, radius)
            print(f"{city} {len(rows)}", flush=True)
            all_rows.extend(rows)
        except Exception as exc:
            print(f"{city} ERROR {type(exc).__name__} {exc}", flush=True)
    OUT.write_text(json.dumps(all_rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"TOTAL {len(all_rows)}", flush=True)


if __name__ == "__main__":
    main()
