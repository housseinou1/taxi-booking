import json
from pathlib import Path

from django.contrib.auth import get_user_model
from django.test import TestCase

from locations.place_catalog import load_catalog, search_places, validate_mauritania_coordinate
from security.models import CustomerSavedAddress

User = get_user_model()


class PlaceCatalogTests(TestCase):
    def test_catalog_covers_the_thirteen_cities_and_nine_nouakchott_districts(self):
        catalog = load_catalog()
        self.assertFalse(catalog["coverage_complete"])
        self.assertEqual(catalog["stats"]["cities"], 13)
        nouakchott = [
            place["name_fr"]
            for place in catalog["places"]
            if place["city"] == "Nouakchott" and place["kind"] == "moughataa"
        ]
        self.assertEqual(
            nouakchott,
            [
                "Tevragh Zeina",
                "Ksar",
                "Sebkha",
                "Dar Naim",
                "Teyarett",
                "Toujounine",
                "Arafat",
                "El Mina",
                "Riyad",
            ],
        )

    def test_verified_place_keeps_its_openstreetmap_coordinate(self):
        payload = search_places(city="Nouakchott", query="Tevragh")
        place = next(item for item in payload["places"] if item["name_fr"] == "Tevragh Zeina")
        self.assertTrue(place["coordinates_verified"])
        self.assertAlmostEqual(place["lat"], 18.0, delta=0.5)
        self.assertEqual(place["wilaya"], "Nouakchott Ouest")

    def test_documented_name_is_searchable_without_a_coordinate(self):
        payload = search_places(city="Nouakchott", query="Socogim")
        exact = [item for item in payload["places"] if item["name_fr"].lower() == "socogim"]
        self.assertEqual(len(exact), 1)
        self.assertIsNone(exact[0]["lat"])
        self.assertEqual(exact[0]["moughataa"], "Ksar")
        self.assertFalse(exact[0]["coordinates_verified"])

    def test_unverified_research_name_has_no_coordinate_or_district(self):
        payload = search_places(city="Nouakchott", query="PK 17")
        self.assertTrue(any(item["name"] == "PK 17" and item["lat"] is None for item in payload["unverified"]))
        self.assertFalse(any(item.get("coordinates_verified") for item in payload["places"]))

    def test_private_saved_address_is_not_searchable(self):
        user = User.objects.create_user(email="geo-customer@pilot.yala.test", password="x")
        CustomerSavedAddress.objects.create(
            user=user,
            label="Home",
            address="Villa secrète derrière la maison familiale 42",
            latitude=18.08,
            longitude=-15.96,
        )
        payload = search_places(city="Nouakchott", query="Villa secrète")
        self.assertEqual(payload["places"], [])
        self.assertEqual(payload["unverified"], [])

    def test_coordinate_validation_rejects_points_outside_mauritania(self):
        validate_mauritania_coordinate(18.07, "latitude")
        validate_mauritania_coordinate(-15.95, "longitude")
        with self.assertRaises(ValueError):
            validate_mauritania_coordinate(48.8, "latitude")

    def test_frontend_catalog_matches_the_backend_catalog(self):
        frontend = Path(__file__).resolve().parents[3] / "frontend" / "src" / "data" / "operatingPlaces.json"
        backend = json.loads((Path(__file__).resolve().parent / "data" / "operating_places.json").read_text(encoding="utf-8"))
        copied = json.loads(frontend.read_text(encoding="utf-8"))
        self.assertEqual(copied["stats"], backend["stats"])
        self.assertEqual(len(copied["places"]), len(backend["places"]))
