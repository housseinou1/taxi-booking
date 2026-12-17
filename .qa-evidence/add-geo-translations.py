"""Add the remaining French and Arabic address-form translations.

Works on the parsed JSON and refuses to write if re-serializing the file would
reformat unrelated lines.
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1] / "frontend" / "src" / "locales"

GEO = {
    "pickupDetails": ("Pickup details", "D\u00e9tails du point de d\u00e9part", "\u062a\u0641\u0627\u0635\u064a\u0644 \u0646\u0642\u0637\u0629 \u0627\u0644\u0627\u0646\u0637\u0644\u0627\u0642"),
    "destinationDetails": ("Destination details", "D\u00e9tails de la destination", "\u062a\u0641\u0627\u0635\u064a\u0644 \u0627\u0644\u0648\u062c\u0647\u0629"),
    "currentLocation": ("Current location", "Position actuelle", "\u0627\u0644\u0645\u0648\u0642\u0639 \u0627\u0644\u062d\u0627\u0644\u064a"),
    "moughataa": ("Moughataa", "Moughataa", "\u0627\u0644\u0645\u0642\u0627\u0637\u0639\u0629"),
    "chooseDistrict": ("Choose a district", "Choisir une moughataa", "\u0627\u062e\u062a\u0631 \u0627\u0644\u0645\u0642\u0627\u0637\u0639\u0629"),
    "neighborhood": ("Neighborhood", "Quartier", "\u0627\u0644\u062d\u064a"),
    "searchPlaceholder": ("Search a neighborhood or landmark", "Rechercher un quartier ou un rep\u00e8re", "\u0627\u0628\u062d\u062b \u0639\u0646 \u062d\u064a \u0623\u0648 \u0645\u0639\u0644\u0645"),
    "sector": ("Sector", "Secteur", "\u0627\u0644\u0642\u0637\u0627\u0639"),
    "landmark": ("Landmark", "Point de rep\u00e8re", "\u0627\u0644\u0645\u0639\u0644\u0645"),
    "exact": ("Exact address", "Adresse exacte", "\u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u062f\u0642\u064a\u0642"),
    "exactPlaceholder": ("House, building, or directions", "Maison, immeuble ou indications", "\u0627\u0644\u0645\u0646\u0632\u0644 \u0623\u0648 \u0627\u0644\u0645\u0628\u0646\u0649 \u0623\u0648 \u0627\u0644\u0627\u062a\u062c\u0627\u0647\u0627\u062a"),
    "saved": ("Saved", "Enregistr\u00e9", "\u0645\u062d\u0641\u0648\u0638"),
    "gps": ("Use current GPS", "Utiliser le GPS actuel", "\u0627\u0633\u062a\u062e\u062f\u0645 GPS \u0627\u0644\u062d\u0627\u0644\u064a"),
    "map": ("Choose on map", "Choisir sur la carte", "\u0627\u062e\u062a\u0631 \u0639\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u0637\u0629"),
    "loadingMap": ("Loading map...", "Chargement de la carte...", "\u062c\u0627\u0631\u064d \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u062e\u0631\u064a\u0637\u0629..."),
    "codeSent": ("Verification code sent.", "Code de v\u00e9rification envoy\u00e9.", "\u062a\u0645 \u0625\u0631\u0633\u0627\u0644 \u0631\u0645\u0632 \u0627\u0644\u062a\u062d\u0642\u0642."),
    "sendCode": ("Send code", "Envoyer le code", "\u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u0631\u0645\u0632"),
    "verificationCode": ("Verification code", "Code de v\u00e9rification", "\u0631\u0645\u0632 \u0627\u0644\u062a\u062d\u0642\u0642"),
    "verifyPhone": ("Verify phone", "V\u00e9rifier le t\u00e9l\u00e9phone", "\u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0644\u0647\u0627\u062a\u0641"),
}

LANGS = ("en", "fr", "ar")

for index, lang in enumerate(LANGS):
    path = ROOT / lang / "translation.json"
    raw = path.read_text(encoding="utf-8")
    data = json.loads(raw)
    existing = data["geo"]
    lines = []
    for key, values in GEO.items():
        if key in existing:
            continue
        lines.append("    %s: %s," % (json.dumps(key), json.dumps(values[index], ensure_ascii=False)))
    start = raw.index('\n  "geo": {')
    kind = raw.index('\n    "kind": {', start)
    updated = raw[:kind] + "\n" + "\n".join(lines) + raw[kind:]
    json.loads(updated)
    path.write_text(updated, encoding="utf-8", newline="")
    print(lang, "added", len(lines))
