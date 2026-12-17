"""Fetch public OpenStreetMap places for the 13 YALA operating cities.

Writes only named features returned by Overpass. Does not invent coordinates.
"""
import json
import urllib.parse
import urllib.request
from pathlib import Path

CITIES = [
    ("Nouakchott", 18.0735, -15.9582, 22000),
    ("Nouadhibou", 20.94188, -17.03842, 12000),
    ("Atar", 20.5169, -13.0489, 10000),
    ("Akjoujt", 19.7464, -14.3853, 8000),
    ("Rosso", 16.51378, -15.80503, 10000),
    ("Aleg", 17.0528, -13.9089, 8000),
    ("Kaedi", 16.1503, -13.5037, 10000),
    ("Selibaby", 15.15846, -12.1843, 8000),
    ("Kiffa", 16.6166, -11.4042, 10000),
    ("Aioun", 16.6614, -9.6149, 8000),
    ("Nema", 16.616, -7.2565, 10000),
    ("Tidjikja", 18.5564, -11.4272, 8000),
    ("Zoueratt", 22.7354, -12.4783, 10000),
]

OUT = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\osm-places.json")


def query(city, lat, lng, radius):
    ql = f"""
[out:json][timeout:90];
(
  node["place"~"^(suburb|neighbourhood|quarter|village|town)$"]["name"](around:{radius},{lat},{lng});
  way["place"~"^(suburb|neighbourhood|quarter)$"]["name"](around:{radius},{lat},{lng});
  node["amenity"~"^(hospital|clinic|university|marketplace|place_of_worship)$"]["name"](around:{radius},{lat},{lng});
  node["tourism"="hotel"]["name"](around:{radius},{lat},{lng});
);
out center tags;
"""
    data = urllib.parse.urlencode({"data": ql}).encode()
    req = urllib.request.Request(
        "https://overpass-api.de/api/interpreter",
        data=data,
        headers={"User-Agent": "YALA-Technologies-Mauritania-address-catalog/1.0"},
    )
    with urllib.request.urlopen(req, timeout=120) as response:
        payload = json.loads(response.read().decode())
    rows = []
    for element in payload.get("elements", []):
        tags = element.get("tags") or {}
        name = tags.get("name") or tags.get("name:fr") or ""
        if not name:
            continue
        if "lat" in element:
            point = (element["lat"], element["lon"])
        else:
            center = element.get("center") or {}
            if "lat" not in center:
                continue
            point = (center["lat"], center["lon"])
        rows.append({
            "city": city,
            "osm_type": element.get("type"),
            "osm_id": element.get("id"),
            "name": name,
            "name_fr": tags.get("name:fr") or "",
            "name_ar": tags.get("name:ar") or "",
            "place": tags.get("place") or "",
            "amenity": tags.get("amenity") or "",
            "tourism": tags.get("tourism") or "",
            "lat": point[0],
            "lng": point[1],
        })
    return rows


def main():
    all_rows = []
    for city, lat, lng, radius in CITIES:
        try:
            rows = query(city, lat, lng, radius)
            print(city, len(rows))
            all_rows.extend(rows)
        except Exception as exc:
            print(city, "ERROR", type(exc).__name__, exc)
    OUT.write_text(json.dumps(all_rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print("TOTAL", len(all_rows), OUT)


if __name__ == "__main__":
    main()
