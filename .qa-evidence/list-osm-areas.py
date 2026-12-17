import json
import math
from pathlib import Path

rows = json.loads(Path(".qa-evidence/osm-places.json").read_text(encoding="utf-8"))


def km(a, b, c, e):
    radius = 6371
    p = math.pi / 180
    x = (
        0.5
        - math.cos((c - a) * p) / 2
        + math.cos(a * p) * math.cos(c * p) * (1 - math.cos((e - b) * p)) / 2
    )
    return 2 * radius * math.asin(math.sqrt(x))


for row in rows:
    if row.get("place") in ("suburb", "neighbourhood", "quarter", "village", "town"):
        distance = km(18.0735, -15.9582, row["lat"], row["lng"])
        print(
            f"{row['place']:14} {distance:5.1f}  {row.get('name_fr') or row['name']} | {row.get('name_ar')}"
        )
