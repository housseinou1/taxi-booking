"""Restore the approved geo and shell translation blocks in the three app locales.

The blocks were lost when the locale files were rewritten. This inserts them
before the last top-level "updates" block and validates the JSON.
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1] / "frontend" / "src" / "locales"

BLOCKS = {
    "en": {
        "shell": {
            "backHome": "Back to home",
            "openNotifications": "Open notifications",
            "openNotificationsUnread": "Open notifications \u2014 {{count}} unread",
        },
        "geo": {
            "suggestToggle": "Suggest this name for review",
            "suggestHelp": "Suggest a public place. You cannot publish it yourself, and a suggestion is never used as a distance.",
            "city": "City",
            "suggestName": "Public place name",
            "suggestKind": "Type",
            "suggestSharePoint": "Share my confirmed map point with the reviewer only",
            "suggestAction": "Send for review",
            "suggestSending": "Sending...",
            "suggestSignIn": "Sign in before sending a place for review.",
            "suggestSent": "Sent for review. It is not on the official map until YALA verifies it.",
            "suggestDuplicate": "This name is already in the catalog or already waiting for review.",
            "suggestLimit": "You have reached the daily suggestion limit.",
            "suggestFailed": "The suggestion was not sent.",
            "verifiedCoordinates": "Verified location",
            "verifiedName": "Verified name. Confirm the exact point on the map.",
            "needsResearch": "Not verified yet. Confirm the exact point on the map.",
            "nameOnlyNote": "This name does not set a map pin. Choose the exact point on the map or use GPS. Distance stays blank until then.",
            "manualNote": "Typed text does not move the map pin. Choose a verified place, the map, or GPS before a distance is calculated.",
            "kind": {
                "moughataa": "District",
                "municipality": "Municipality",
                "neighborhood": "Neighborhood",
                "sector": "Sector",
                "extension": "Extension",
                "market": "Market",
                "intersection": "Intersection",
                "landmark": "Landmark",
                "research": "Needs research",
            },
        },
    },
    "fr": {
        "shell": {
            "backHome": "Retour \u00e0 l'accueil",
            "openNotifications": "Ouvrir les notifications",
            "openNotificationsUnread": "Ouvrir les notifications \u2014 {{count}} non lues",
        },
        "geo": {
            "suggestToggle": "Proposer ce nom pour v\u00e9rification",
            "suggestHelp": "Proposez un lieu public. Vous ne pouvez pas le publier vous-m\u00eame, et une suggestion ne sert jamais de distance.",
            "city": "Ville",
            "suggestName": "Nom du lieu public",
            "suggestKind": "Type",
            "suggestSharePoint": "Partager mon point confirm\u00e9 uniquement avec le r\u00e9viseur",
            "suggestAction": "Envoyer pour v\u00e9rification",
            "suggestSending": "Envoi...",
            "suggestSignIn": "Connectez-vous avant d'envoyer un lieu.",
            "suggestSent": "Envoy\u00e9 pour v\u00e9rification. Il n'appara\u00eet pas sur la carte officielle tant que YALA ne l'a pas v\u00e9rifi\u00e9.",
            "suggestDuplicate": "Ce nom est d\u00e9j\u00e0 au catalogue ou d\u00e9j\u00e0 en attente de v\u00e9rification.",
            "suggestLimit": "Vous avez atteint la limite quotidienne de suggestions.",
            "suggestFailed": "La suggestion n'a pas \u00e9t\u00e9 envoy\u00e9e.",
            "verifiedCoordinates": "Lieu v\u00e9rifi\u00e9",
            "verifiedName": "Nom v\u00e9rifi\u00e9. Confirmez le point exact sur la carte.",
            "needsResearch": "Nom non v\u00e9rifi\u00e9. Confirmez le point exact sur la carte.",
            "nameOnlyNote": "Ce nom ne place pas de rep\u00e8re. Choisissez le point exact sur la carte ou utilisez le GPS. La distance reste vide tant que le point n'est pas confirm\u00e9.",
            "manualNote": "Le texte saisi ne d\u00e9place pas le rep\u00e8re. Choisissez un lieu v\u00e9rifi\u00e9, la carte ou le GPS avant le calcul de la distance.",
            "kind": {
                "moughataa": "Moughataa",
                "municipality": "Commune",
                "neighborhood": "Quartier",
                "sector": "Secteur",
                "extension": "Extension",
                "market": "March\u00e9",
                "intersection": "Carrefour",
                "landmark": "Point de rep\u00e8re",
                "research": "\u00c0 v\u00e9rifier",
            },
        },
    },
    "ar": {
        "shell": {
            "backHome": "\u0627\u0644\u0639\u0648\u062f\u0629 \u0625\u0644\u0649 \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629",
            "openNotifications": "\u0641\u062a\u062d \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a",
            "openNotificationsUnread": "\u0641\u062a\u062d \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u2014 {{count}} \u063a\u064a\u0631 \u0645\u0642\u0631\u0648\u0621\u0629",
        },
        "geo": {
            "suggestToggle": "\u0627\u0642\u062a\u0631\u0627\u062d \u0647\u0630\u0627 \u0627\u0644\u0627\u0633\u0645 \u0644\u0644\u0645\u0631\u0627\u062c\u0639\u0629",
            "suggestHelp": "\u0627\u0642\u062a\u0631\u062d \u0645\u0643\u0627\u0646\u0627\u064b \u0639\u0627\u0645\u0627\u064b. \u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u0646\u0634\u0631\u0647 \u0628\u0646\u0641\u0633\u0643\u060c \u0648\u0644\u0627 \u064a\u064f\u0633\u062a\u062e\u062f\u0645 \u0627\u0644\u0627\u0642\u062a\u0631\u0627\u062d \u0643\u0645\u0633\u0627\u0641\u0629.",
            "city": "\u0627\u0644\u0645\u062f\u064a\u0646\u0629",
            "suggestName": "\u0627\u0633\u0645 \u0627\u0644\u0645\u0643\u0627\u0646 \u0627\u0644\u0639\u0627\u0645",
            "suggestKind": "\u0627\u0644\u0646\u0648\u0639",
            "suggestSharePoint": "\u0645\u0634\u0627\u0631\u0643\u0629 \u0646\u0642\u0637\u062a\u064a \u0627\u0644\u0645\u0624\u0643\u062f\u0629 \u0645\u0639 \u0627\u0644\u0645\u0631\u0627\u062c\u0639 \u0641\u0642\u0637",
            "suggestAction": "\u0625\u0631\u0633\u0627\u0644 \u0644\u0644\u0645\u0631\u0627\u062c\u0639\u0629",
            "suggestSending": "\u062c\u0627\u0631\u064d \u0627\u0644\u0625\u0631\u0633\u0627\u0644...",
            "suggestSignIn": "\u0633\u062c\u0651\u0644 \u0627\u0644\u062f\u062e\u0648\u0644 \u0642\u0628\u0644 \u0625\u0631\u0633\u0627\u0644 \u0645\u0643\u0627\u0646.",
            "suggestSent": "\u0623\u064f\u0631\u0633\u0644 \u0644\u0644\u0645\u0631\u0627\u062c\u0639\u0629. \u0644\u0646 \u064a\u0638\u0647\u0631 \u0639\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u0637\u0629 \u0627\u0644\u0631\u0633\u0645\u064a\u0629 \u0642\u0628\u0644 \u062a\u062d\u0642\u0642 \u064a\u0627\u0644\u0627.",
            "suggestDuplicate": "\u0647\u0630\u0627 \u0627\u0644\u0627\u0633\u0645 \u0645\u0648\u062c\u0648\u062f \u0641\u064a \u0627\u0644\u062f\u0644\u064a\u0644 \u0623\u0648 \u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u0627\u0644\u0645\u0631\u0627\u062c\u0639\u0629.",
            "suggestLimit": "\u0628\u0644\u063a\u062a \u0627\u0644\u062d\u062f \u0627\u0644\u064a\u0648\u0645\u064a \u0644\u0644\u0627\u0642\u062a\u0631\u0627\u062d\u0627\u062a.",
            "suggestFailed": "\u0644\u0645 \u064a\u064f\u0631\u0633\u0644 \u0627\u0644\u0627\u0642\u062a\u0631\u0627\u062d.",
            "verifiedCoordinates": "\u0645\u0648\u0642\u0639 \u0645\u0648\u062b\u0651\u0642",
            "verifiedName": "\u0627\u0633\u0645 \u0645\u0648\u062b\u0651\u0642. \u062d\u062f\u0651\u062f \u0627\u0644\u0646\u0642\u0637\u0629 \u0639\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u0637\u0629.",
            "needsResearch": "\u0627\u0633\u0645 \u063a\u064a\u0631 \u0645\u0648\u062b\u0651\u0642. \u062d\u062f\u0651\u062f \u0627\u0644\u0646\u0642\u0637\u0629 \u0639\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u0637\u0629.",
            "nameOnlyNote": "\u0647\u0630\u0627 \u0627\u0644\u0627\u0633\u0645 \u0644\u0627 \u064a\u0636\u0639 \u062f\u0628\u0648\u0633\u0627\u064b \u0639\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u0637\u0629. \u062d\u062f\u0651\u062f \u0627\u0644\u0645\u0648\u0642\u0639 \u0639\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u0637\u0629 \u0623\u0648 \u0627\u0633\u062a\u062e\u062f\u0645 GPS. \u0644\u0627 \u062a\u064f\u062d\u0633\u0628 \u0627\u0644\u0645\u0633\u0627\u0641\u0629 \u0642\u0628\u0644 \u0630\u0644\u0643.",
            "manualNote": "\u0627\u0644\u0646\u0635 \u0627\u0644\u0645\u0643\u062a\u0648\u0628 \u0644\u0627 \u064a\u062d\u0631\u0651\u0643 \u0627\u0644\u062f\u0628\u0648\u0633. \u0627\u062e\u062a\u0631 \u0645\u0643\u0627\u0646\u0627\u064b \u0645\u0648\u062b\u0651\u0642\u0627\u064b \u0623\u0648 \u0627\u0644\u062e\u0631\u064a\u0637\u0629 \u0623\u0648 GPS \u0642\u0628\u0644 \u062d\u0633\u0627\u0628 \u0627\u0644\u0645\u0633\u0627\u0641\u0629.",
            "kind": {
                "moughataa": "\u0645\u0642\u0627\u0637\u0639\u0629",
                "municipality": "\u0628\u0644\u062f\u064a\u0629",
                "neighborhood": "\u062d\u064a",
                "sector": "\u0642\u0637\u0627\u0639",
                "extension": "\u0627\u0645\u062a\u062f\u0627\u062f",
                "market": "\u0633\u0648\u0642",
                "intersection": "\u062a\u0642\u0627\u0637\u0639",
                "landmark": "\u0645\u0639\u0644\u0645",
                "research": "\u064a\u062d\u062a\u0627\u062c \u0625\u0644\u0649 \u062a\u062d\u0642\u0642",
            },
        },
    },
}


def render(name, value):
    body = json.dumps(value, ensure_ascii=False, indent=2)
    lines = body.splitlines()
    out = ['  "%s": %s' % (name, lines[0])]
    out.extend("  " + line for line in lines[1:])
    return "\n".join(out)


for lang, blocks in BLOCKS.items():
    path = ROOT / lang / "translation.json"
    text = path.read_text(encoding="utf-8")
    data = json.loads(text)
    if "geo" in data or "shell" in data:
        raise SystemExit("%s already has geo/shell; refusing to duplicate" % lang)
    marker = '\n  "updates": {'
    index = text.rfind(marker)
    if index < 0:
        raise SystemExit("%s has no top-level updates block" % lang)
    insert = "\n" + render("shell", blocks["shell"]) + ",\n" + render("geo", blocks["geo"]) + ","
    updated = text[:index] + insert + text[index:]
    json.loads(updated)
    path.write_text(updated, encoding="utf-8", newline="")
    print(lang, "restored")
