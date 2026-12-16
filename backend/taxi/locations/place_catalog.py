"""Public geographic catalog. Read-only. Private customer addresses are not included."""
import json
import unicodedata
from functools import lru_cache
from pathlib import Path

from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

DATA_PATH = Path(__file__).resolve().parent / "data" / "operating_places.json"

MAURITANIA_BOUNDS = {
    "min_lat": 14.4,
    "max_lat": 27.6,
    "min_lng": -17.6,
    "max_lng": -4.4,
}


def fold(value):
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(char for char in text if not unicodedata.combining(char))
    return " ".join(text.lower().replace("-", " ").replace("'", " ").split())


@lru_cache(maxsize=1)
def load_catalog():
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def validate_mauritania_coordinate(value, label):
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a valid coordinate.") from exc
    if label.lower().startswith("lat"):
        if not MAURITANIA_BOUNDS["min_lat"] <= number <= MAURITANIA_BOUNDS["max_lat"]:
            raise ValueError(f"{label} is outside Mauritania.")
    elif not MAURITANIA_BOUNDS["min_lng"] <= number <= MAURITANIA_BOUNDS["max_lng"]:
        raise ValueError(f"{label} is outside Mauritania.")
    return number


def search_places(city="", query="", kind="", limit=20):
    """Search the public catalog. Unverified names are returned without coordinates."""
    catalog = load_catalog()
    city_key = str(city or "").strip()
    folded_query = fold(query)
    kind_key = str(kind or "").strip()
    try:
        limit = max(1, min(int(limit or 20), 40))
    except (TypeError, ValueError):
        limit = 20

    matched = []
    for place in catalog.get("places", []):
        if city_key and place.get("city") != city_key:
            continue
        if kind_key and place.get("kind") != kind_key:
            continue
        if folded_query:
            fields = [place.get("name_fr"), place.get("name_ar"), place.get("moughataa"), *(place.get("aliases") or [])]
            if not any(folded_query in fold(field) for field in fields if field):
                continue
        public = dict(place)
        if not public.get("coordinates_verified"):
            public["lat"] = None
            public["lng"] = None
        matched.append(public)

    from .place_suggestions import approved_public_places

    seen = {fold(place.get("name_fr")) for place in matched}
    for place in approved_public_places(city_key):
        if fold(place.get("name_fr")) in seen:
            continue
        if folded_query:
            fields = [place.get("name_fr"), place.get("name_ar"), place.get("moughataa"), *(place.get("aliases") or [])]
            if not any(folded_query in fold(field) for field in fields if field):
                continue
        if kind_key and place.get("kind") != kind_key:
            continue
        matched.append(place)
        seen.add(fold(place.get("name_fr")))

    matched = matched[:limit]

    unverified = []
    if folded_query:
        for item in catalog.get("unverified_names", []):
            if city_key and item.get("city") != city_key:
                continue
            if folded_query in fold(item.get("name")):
                unverified.append({
                    "name": item.get("name"),
                    "city": item.get("city"),
                    "reason": item.get("reason"),
                    "lat": None,
                    "lng": None,
                    "verified": False,
                })
    return {
        "places": matched,
        "unverified": unverified[:10],
        "coverage_complete": False,
        "stats": catalog.get("stats", {}),
    }


class PublicPlaceSearchView(APIView):
    """Read-only search of public places. There is no write operation."""

    permission_classes = [AllowAny]

    def get(self, request):
        payload = search_places(
            city=request.query_params.get("city", ""),
            query=request.query_params.get("q", ""),
            kind=request.query_params.get("kind", ""),
            limit=request.query_params.get("limit", 20),
        )
        return Response(payload)
