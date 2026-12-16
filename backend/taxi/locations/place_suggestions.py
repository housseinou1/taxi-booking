"""User suggestions for public places. Suggestions stay unpublished until a national reviewer approves them."""

import re
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from operations.multi_city_permissions import has_national_access

from .models import PlaceSuggestion
from .place_catalog import fold, load_catalog, validate_mauritania_coordinate

CATALOG_CITIES = {
    "nouakchott": "Nouakchott",
    "nouadhibou": "Nouadhibou",
    "atar": "Atar",
    "akjoujt": "Akjoujt",
    "rosso": "Rosso",
    "aleg": "Aleg",
    "kaedi": "Kaedi",
    "selibaby": "Selibaby",
    "kiffa": "Kiffa",
    "aioun": "Aioun el Atrouss",
    "aioun el atrouss": "Aioun el Atrouss",
    "nema": "Nema",
    "tidjikja": "Tidjikja",
    "zouerate": "Zouerate",
    "zouerat": "Zouerate",
}
KINDS = {choice[0] for choice in PlaceSuggestion.KIND_CHOICES}
SOURCE_APPS = {"rider", "driver", "delivery"}
DAILY_LIMIT = 8
NAME_RE = re.compile(r"^[\w .'\u2019-]{2,80}$", re.UNICODE)


class SuggestionRejected(Exception):
    def __init__(self, status, payload):
        self.status = status
        self.payload = payload


def canonical_city(value):
    return CATALOG_CITIES.get(fold(value))


def clean_label(value, limit=80):
    text = " ".join(str(value or "").replace("\n", " ").split())
    if any(token in text.lower() for token in ("http://", "https://", "@", "<", ">")):
        raise ValidationError({"detail": "Use a place name, not a link or an email address."})
    return text[:limit]


def clean_name(value):
    text = clean_label(value, 80)
    if not NAME_RE.match(text):
        raise ValidationError({"name_fr": "Enter the public place name in French or Arabic."})
    return text


def catalog_has_name(city, name):
    folded = fold(name)
    for place in load_catalog().get("places", []):
        if place.get("city") != city:
            continue
        fields = [place.get("name_fr"), place.get("name_ar"), *(place.get("aliases") or [])]
        if any(fold(field) == folded for field in fields if field):
            return True
    return False


def public_place(suggestion):
    located = bool(suggestion.coordinates_verified and suggestion.latitude is not None and suggestion.longitude is not None)
    return {
        "id": f"suggestion-{suggestion.id}",
        "city": suggestion.city,
        "name_fr": suggestion.name_fr,
        "name_ar": suggestion.name_ar,
        "aliases": suggestion.aliases or [],
        "moughataa": suggestion.moughataa,
        "sector": suggestion.sector,
        "kind": suggestion.kind,
        "verified": True,
        "coordinates_verified": located,
        "lat": suggestion.latitude if located else None,
        "lng": suggestion.longitude if located else None,
        "source": "reviewed_suggestion",
    }


def approved_public_places(city=""):
    rows = PlaceSuggestion.objects.filter(status=PlaceSuggestion.STATUS_APPROVED)
    if city:
        rows = rows.filter(city=city)
    return [public_place(row) for row in rows.order_by("moughataa", "name_fr")]


def submit_suggestion(user, payload, source_app="rider"):
    city = canonical_city(payload.get("city"))
    if not city:
        raise ValidationError({"city": "Choose one of the supported cities."})
    name_fr = clean_name(payload.get("name_fr") or payload.get("name_ar"))
    name_ar = clean_label(payload.get("name_ar"), 80)
    kind = str(payload.get("kind") or "neighborhood").strip()
    if kind not in KINDS:
        kind = "neighborhood"
    app_name = source_app if source_app in SOURCE_APPS else "rider"
    since = timezone.now() - timedelta(hours=24)
    if PlaceSuggestion.objects.filter(submitted_by=user, created_at__gte=since).count() >= DAILY_LIMIT:
        raise SuggestionRejected(429, {"code": "rate_limited", "detail": "You can suggest up to 8 places in 24 hours."})
    if catalog_has_name(city, name_fr) or (name_ar and catalog_has_name(city, name_ar)):
        raise SuggestionRejected(409, {"code": "duplicate", "detail": "This name is already in the official catalog."})
    name_key = fold(name_fr)
    existing = PlaceSuggestion.objects.filter(
        city=city,
        name_key=name_key,
        status__in=[PlaceSuggestion.STATUS_PENDING, PlaceSuggestion.STATUS_APPROVED],
    ).first()
    if existing:
        raise SuggestionRejected(409, {
            "code": "duplicate",
            "detail": "This name is already waiting for review or already published.",
            "status": existing.status,
        })
    private_lat = private_lng = None
    if payload.get("private_latitude") not in (None, "") and payload.get("private_longitude") not in (None, ""):
        try:
            private_lat = validate_mauritania_coordinate(payload.get("private_latitude"), "latitude")
            private_lng = validate_mauritania_coordinate(payload.get("private_longitude"), "longitude")
        except ValueError:
            private_lat = private_lng = None
    suggestion = PlaceSuggestion.objects.create(
        city=city,
        name_fr=name_fr,
        name_ar=name_ar,
        name_key=name_key,
        moughataa=clean_label(payload.get("moughataa"), 80),
        kind=kind,
        sector=clean_label(payload.get("sector"), 80),
        note=clean_label(payload.get("note"), 240),
        status=PlaceSuggestion.STATUS_PENDING,
        coordinates_verified=False,
        latitude=None,
        longitude=None,
        private_latitude=private_lat,
        private_longitude=private_lng,
        source_app=app_name,
        submitted_by=user,
    )
    return suggestion


def review_suggestion(reviewer, suggestion, payload):
    if not has_national_access(reviewer):
        raise PermissionDenied("Only a national reviewer can change the official catalog.")
    action = str(payload.get("action") or "").strip()
    if action not in {"approve", "reject", "correct"}:
        raise ValidationError({"action": "Choose approve, reject, or correct."})
    if payload.get("name_fr"):
        suggestion.name_fr = clean_name(payload.get("name_fr"))
        suggestion.name_key = fold(suggestion.name_fr)
    if "name_ar" in payload:
        suggestion.name_ar = clean_label(payload.get("name_ar"), 80)
    if "moughataa" in payload:
        suggestion.moughataa = clean_label(payload.get("moughataa"), 80)
    if payload.get("kind") in KINDS:
        suggestion.kind = payload.get("kind")
    if "sector" in payload:
        suggestion.sector = clean_label(payload.get("sector"), 80)
    if "review_note" in payload:
        suggestion.review_note = clean_label(payload.get("review_note"), 240)
    suggestion.reviewed_by = reviewer
    suggestion.reviewed_at = timezone.now()
    if action == "reject":
        suggestion.status = PlaceSuggestion.STATUS_REJECTED
        suggestion.coordinates_verified = False
        suggestion.latitude = None
        suggestion.longitude = None
    elif action == "approve":
        if payload.get("coordinates_verified"):
            try:
                suggestion.latitude = validate_mauritania_coordinate(payload.get("latitude"), "latitude")
                suggestion.longitude = validate_mauritania_coordinate(payload.get("longitude"), "longitude")
            except ValueError as exc:
                raise ValidationError({"coordinates": str(exc)}) from exc
            suggestion.coordinates_verified = True
        else:
            suggestion.coordinates_verified = False
            suggestion.latitude = None
            suggestion.longitude = None
        suggestion.status = PlaceSuggestion.STATUS_APPROVED
    else:
        suggestion.coordinates_verified = False
        suggestion.latitude = None
        suggestion.longitude = None
        if suggestion.status == PlaceSuggestion.STATUS_APPROVED:
            suggestion.status = PlaceSuggestion.STATUS_PENDING
    with transaction.atomic():
        suggestion.save()
    return suggestion


class ApprovedPlacesView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        city = canonical_city(request.query_params.get("city", "")) or ""
        return Response({"places": approved_public_places(city), "coverage_complete": False})


class PlaceSuggestionListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = PlaceSuggestion.objects.filter(submitted_by=request.user)[:20]
        return Response({
            "suggestions": [
                {
                    "id": row.id,
                    "city": row.city,
                    "name_fr": row.name_fr,
                    "name_ar": row.name_ar,
                    "status": row.status,
                    "kind": row.kind,
                }
                for row in rows
            ]
        })

    def post(self, request):
        source = request.data.get("source_app") or "rider"
        try:
            suggestion = submit_suggestion(request.user, request.data, source)
        except SuggestionRejected as exc:
            return Response(exc.payload, status=exc.status)
        except ValidationError as exc:
            return Response(exc.detail, status=400)
        return Response(
            {
                "id": suggestion.id,
                "status": suggestion.status,
                "city": suggestion.city,
                "name_fr": suggestion.name_fr,
                "published": False,
            },
            status=201,
        )


class PlaceSuggestionReviewListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not has_national_access(request.user):
            raise PermissionDenied("Only a national reviewer can read the suggestion queue.")
        rows = PlaceSuggestion.objects.filter(status=PlaceSuggestion.STATUS_PENDING).select_related("submitted_by")[:50]
        return Response({
            "suggestions": [
                {
                    "id": row.id,
                    "city": row.city,
                    "name_fr": row.name_fr,
                    "name_ar": row.name_ar,
                    "moughataa": row.moughataa,
                    "kind": row.kind,
                    "sector": row.sector,
                    "note": row.note,
                    "source_app": row.source_app,
                    "private_latitude": row.private_latitude,
                    "private_longitude": row.private_longitude,
                    "submitted_by_id": row.submitted_by_id,
                }
                for row in rows
            ]
        })


class PlaceSuggestionReviewView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, suggestion_id):
        suggestion = PlaceSuggestion.objects.filter(id=suggestion_id).first()
        if suggestion is None:
            return Response({"detail": "Suggestion not found."}, status=404)
        try:
            suggestion = review_suggestion(request.user, suggestion, request.data)
        except ValidationError as exc:
            return Response(exc.detail, status=400)
        return Response(public_place(suggestion) | {"status": suggestion.status, "published": suggestion.status == PlaceSuggestion.STATUS_APPROVED})
