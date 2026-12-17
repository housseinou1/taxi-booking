import json
from pathlib import Path

catalog = json.loads(Path("backend/taxi/locations/data/operating_places.json").read_text(encoding="utf-8"))
print("--- moughataas ---")
for place in catalog["places"]:
    if place["kind"] == "moughataa":
        coords = "pin" if place["lat"] is not None else "no-pin"
        print(f"{place['city']:20} {place['name_fr']:20} {coords:6} {place['source']}")
print("--- neighborhoods ---")
for place in catalog["places"]:
    if place["kind"] == "neighborhood":
        print(f"{place['city']:20} {place['name_fr']:32} {place['moughataa'] or '-'}")
print("--- unverified ---")
for item in catalog["unverified_names"]:
    print(item["name"])
