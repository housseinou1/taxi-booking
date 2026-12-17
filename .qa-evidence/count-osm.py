import json
from collections import Counter
from pathlib import Path

rows = json.loads(Path(".qa-evidence/osm-places.json").read_text(encoding="utf-8"))
print("rows", len(rows))
print(Counter(row["city"] for row in rows))
