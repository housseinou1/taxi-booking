"""Stage only the corporate-identity lines of the locale files.

The working copy keeps unrelated translation blocks; the index receives the
committed file plus the permanent identity replacements only.
"""
import subprocess

REPLACEMENTS = {
    "en": [
        ('"fdName": "Office of the CEO",', '"fdName": "Housseinou Sakho",'),
        ('"heroCredit": "Office of the CEO"', '"heroCredit": "Professionalism \u2022 Innovation \u2022 Organization \u2022 Security \u2022 Reliability \u2022 Excellence"'),
    ],
    "fr": [
        ('"fdName": "Direction G\u00e9n\u00e9rale",', '"fdName": "Housseinou Sakho",'),
        ('"heroCredit": "Direction G\u00e9n\u00e9rale"', '"heroCredit": "Professionnalisme \u2022 Innovation \u2022 Organisation \u2022 S\u00e9curit\u00e9 \u2022 Fiabilit\u00e9 \u2022 Excellence"'),
    ],
    "ar": [
        ('"fdName": "\u062d\u0633\u064a\u0646 \u0633\u0643\u0648",', '"fdName": "Housseinou Sakho",'),
        ('"heroCredit": "\u0623\u0646\u0634\u0623\u0647\u0627: \u062d\u0633\u064a\u0646 \u0633\u0643\u0648 \u0627\u0644\u0645\u062f\u064a\u0631 \u0627\u0644\u062a\u0646\u0641\u064a\u0630\u064a"', '"heroCredit": "\u0627\u0644\u0627\u062d\u062a\u0631\u0627\u0641\u064a\u0629 \u2022 \u0627\u0644\u0627\u0628\u062a\u0643\u0627\u0631 \u2022 \u0627\u0644\u062a\u0646\u0638\u064a\u0645 \u2022 \u0627\u0644\u0623\u0645\u0627\u0646 \u2022 \u0627\u0644\u0645\u0648\u062b\u0648\u0642\u064a\u0629 \u2022 \u0627\u0644\u062a\u0645\u064a\u0632"'),
    ],
}

for lang, pairs in REPLACEMENTS.items():
    path = "frontend/src/locales/%s/translation.json" % lang
    blob = subprocess.run(["git", "show", "HEAD:" + path], capture_output=True, check=True).stdout.decode("utf-8")
    for old, new in pairs:
        if blob.count(old) != 1:
            raise SystemExit("%s: expected one %r, found %d" % (lang, old, blob.count(old)))
        blob = blob.replace(old, new)
    digest = subprocess.run(
        ["git", "hash-object", "-w", "--stdin"],
        input=blob.encode("utf-8"),
        capture_output=True,
        check=True,
    ).stdout.decode().strip()
    subprocess.run(["git", "update-index", "--cacheinfo", "100644,%s,%s" % (digest, path)], check=True)
    print(lang, "staged", digest[:8])
