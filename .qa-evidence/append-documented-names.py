"""Add sourced place names. Coordinates stay empty until a geocoder returns a point."""
import json
from pathlib import Path

PATH = Path(__file__).resolve().parents[1] / "backend" / "taxi" / "locations" / "data" / "documented_names.json"
AMI = "https://ami.mr/fr/archives/280582"
ATLAS = "https://gret.org/wp-content/uploads/2021/11/Atlas-de-Nouakchott_Partie1.pdf"
ROSSO = "https://mairiederosso.org/la-commune/"

rows = [
    {
        "city": "Nouakchott",
        "name_fr": "Soukouk",
        "aliases": [],
        "moughataa": "Ksar",
        "kind": "neighborhood",
        "source": AMI,
        "source_label": "AMI, 11 Oct 2025: the Soukouk health centre was inspected in the moughataa of Ksar. No coordinates published.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Saada",
        "aliases": [],
        "moughataa": "Toujounine",
        "kind": "neighborhood",
        "source": AMI,
        "source_label": "AMI, 11 Oct 2025: the lycée of the Saada quarter is in the moughataa of Toujounine. No coordinates published.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Dar El Baraka",
        "aliases": ["Dar El-Barka", "Dar El Barka"],
        "moughataa": "Teyarett",
        "kind": "neighborhood",
        "source": AMI,
        "source_label": "AMI, 11 Oct 2025: the Dar El-Barka health centre is in the moughataa of Teyaret. No coordinates published.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Socogim",
        "aliases": [],
        "moughataa": "Ksar",
        "kind": "neighborhood",
        "source": ATLAS,
        "source_label": "GRET Atlas of Nouakchott: Socogim is named in the southwest of the Ksar commune. Distinct from Socogim Plage in Tevragh Zeina. No coordinates in the text.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "El Kebba",
        "aliases": ["El Kebbé"],
        "moughataa": "El Mina",
        "kind": "neighborhood",
        "source": ATLAS,
        "source_label": "GRET Atlas of Nouakchott: El Kebba is the spontaneous quarter where the first drought arrivals settled in El Mina. No coordinates in the text.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Capitale",
        "aliases": ["Centre-ville", "Centre ville"],
        "moughataa": "",
        "kind": "neighborhood",
        "source": ATLAS,
        "source_label": "GRET Atlas of Nouakchott, planche 5: the current city centre is the quarter called Capitale. The text does not assign it to one moughataa.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Carrefour Bamako",
        "aliases": [],
        "moughataa": "El Mina",
        "kind": "landmark",
        "source": ATLAS,
        "source_label": "GRET Atlas of Nouakchott, planche 8 caption: Carrefour Bamako, commune of El Mina. No coordinates in the text.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Carrefour Tiviski",
        "aliases": [],
        "moughataa": "Arafat",
        "kind": "landmark",
        "source": ATLAS,
        "source_label": "GRET Atlas of Nouakchott caption: Carrefour Tiviski, commune of Arafat. No coordinates in the text.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Route de l'Espoir",
        "aliases": ["Route de l’Espoir"],
        "moughataa": "",
        "kind": "landmark",
        "source": ATLAS,
        "source_label": "National road named in the GRET Atlas. It crosses more than one district, so it has no single pin.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Route de Nouadhibou",
        "aliases": [],
        "moughataa": "",
        "kind": "landmark",
        "source": ATLAS,
        "source_label": "Road named in the GRET Atlas as the northern axis of Tevragh Zeina and beyond. It is not a single point.",
    },
    {
        "city": "Nouakchott",
        "name_fr": "Route d'Akjoujt",
        "aliases": ["Route d’Akjoujt"],
        "moughataa": "",
        "kind": "landmark",
        "source": AMI,
        "source_label": "AMI, 11 Oct 2025: the road linking Dar Naim to the Route d'Akjoujt. The road itself is not a single neighborhood pin.",
    },
]

ROSSO_PLACES = [
    ("Rghaiwatt", "ارغيوات"),
    ("Guidakhar", "كيد أغار"),
    ("Garam Dek", "كرم دك"),
    ("Baghdad", "بغداد"),
    ("Chkara", "اشكاره"),
    ("Agweibine Tendegha", ""),
    ("Agweibine Foulbé", ""),
    ("Garak", "كرك"),
    ("Mbouthia 2", "أمبته 2"),
    ("Mbarek Daw 2", ""),
    ("Mbarek Daw 1", ""),
    ("Tezaya", "التزايه"),
    ("Ghavar", "غفر"),
    ("Tenyedir 1", "تنيدر 1"),
    ("Legdem", ""),
    ("Nkik", "انكيك"),
    ("Tendek Sala", "تندك صاله"),
    ("Hsey Laeleyatt", "احسي لعليات"),
    ("Nkik 2 Ivoulane", "انكيك 2 افلان"),
    ("Lycée", "الثانويه"),
    ("Tounguene", "تونكن"),
    ("Djek", "جك"),
    ("Tekech Coumba", "تكش كمبه"),
    ("Brene Darou", "برن دارو"),
    ("Brene Gowyar", ""),
    ("Elbara", "باره"),
    ("Bir Essaada", "بئر السعاده"),
    ("Ntevi", "أنتفي"),
    ("Zemzem", "زمزم"),
    ("Hay Ehel Mahmoud Vall", "حي اهل محمود فال"),
    ("Tenwerata", "تنوراته"),
    ("PK 22", "ابيكه 22"),
    ("PK 21", "ابيكه 21"),
    ("Hsey Lejouad", "احسي لجواد"),
    ("Elmouyessar", "الميسر"),
    ("Ouad Sleimane", "واد سليمان"),
    ("Ndeija", "انديجه"),
    ("Elaidi", "العايدي"),
    ("Hsey Eli", "احسي اعلي"),
    ("PK 16", "ابيكه 16"),
    ("PK 15", "بيكه 15"),
    ("Jar Elbarka 1", "اجار البركه 1"),
    ("Riad", "الرياض"),
    ("Elmouhamediya", "المحمديه"),
    ("Elmehaja Elbeida", "المحجة البيضاء"),
    ("PK 11", "بيكه 11"),
    ("PK 10", "بيكه 10"),
    ("Rach Elguebli", ""),
    ("Temghart", "تمغرت"),
    ("PK 9", "بيكه 9"),
]

CLEAR_AR = {
    "Baghdad": "بغداد",
    "Lycée": "الثانوية",
    "Zemzem": "زمزم",
    "Riad": "الرياض",
    "Bir Essaada": "بئر السعادة",
    "Elmouhamediya": "المحمدية",
}
for name, _arabic in ROSSO_PLACES:
    rows.append({
        "city": "Rosso",
        "name_fr": name,
        "name_ar": CLEAR_AR.get(name, ""),
        "aliases": [],
        "moughataa": "Rosso",
        "kind": "neighborhood",
        "source": ROSSO,
        "source_label": "Mairie de Rosso: official locality of the commune. The page lists localities outside the town centre and does not publish coordinates.",
    })

existing = json.loads(PATH.read_text(encoding="utf-8"))
seen = {(row["city"], row["name_fr"]) for row in existing}
added = 0
for row in rows:
    key = (row["city"], row["name_fr"])
    if key in seen:
        continue
    existing.append(row)
    seen.add(key)
    added += 1
PATH.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"ADDED {added} TOTAL {len(existing)}")
