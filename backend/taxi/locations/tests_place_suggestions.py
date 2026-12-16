from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from locations.models import PlaceSuggestion
from locations.place_catalog import search_places

User = get_user_model()


class PlaceSuggestionTests(TestCase):
    def setUp(self):
        self.customer = User.objects.create_user(email="suggest-customer@pilot.yala.test", password="x")
        self.reviewer = User.objects.create_superuser(email="suggest-reviewer@pilot.yala.test", password="x")
        self.customer_client = APIClient()
        self.customer_client.force_authenticate(self.customer)
        self.reviewer_client = APIClient()
        self.reviewer_client.force_authenticate(self.reviewer)

    def test_customer_suggestion_stays_unpublished_and_has_no_coordinate(self):
        response = self.customer_client.post(
            "/locations/place-suggestions/",
            {
                "city": "Aleg",
                "name_fr": "Quartier proposé Aleg",
                "kind": "neighborhood",
                "private_latitude": 17.05,
                "private_longitude": -13.91,
                "status": "approved",
                "coordinates_verified": True,
                "latitude": 17.05,
                "longitude": -13.91,
                "source_app": "rider",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertFalse(response.data["published"])
        self.assertEqual(response.data["status"], "pending")
        row = PlaceSuggestion.objects.get(id=response.data["id"])
        self.assertIsNone(row.latitude)
        self.assertFalse(row.coordinates_verified)
        self.assertEqual(row.private_latitude, 17.05)
        payload = search_places(city="Aleg", query="Quartier proposé Aleg")
        self.assertEqual(payload["places"], [])
        self.assertNotIn("private_latitude", response.data)

    def test_customer_cannot_review_and_reviewer_can_publish_the_name_without_a_pin(self):
        created = self.customer_client.post(
            "/locations/place-suggestions/",
            {"city": "Zouerate", "name_fr": "Cité à vérifier", "source_app": "driver"},
            format="json",
        )
        suggestion_id = created.data["id"]
        denied = self.customer_client.post(
            f"/locations/place-suggestions/{suggestion_id}/review/",
            {"action": "approve", "coordinates_verified": True, "latitude": 22.73, "longitude": -12.47},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)
        approved = self.reviewer_client.post(
            f"/locations/place-suggestions/{suggestion_id}/review/",
            {"action": "approve"},
            format="json",
        )
        self.assertEqual(approved.status_code, 200)
        self.assertTrue(approved.data["published"])
        self.assertIsNone(approved.data["lat"])
        self.assertFalse(approved.data["coordinates_verified"])
        payload = search_places(city="Zouerate", query="Cité à vérifier")
        self.assertEqual(payload["places"][0]["name_fr"], "Cité à vérifier")
        self.assertIsNone(payload["places"][0]["lat"])

    def test_duplicate_and_outside_coordinate_are_rejected(self):
        first = self.customer_client.post(
            "/locations/place-suggestions/",
            {"city": "Néma", "name_fr": "Marché proposé"},
            format="json",
        )
        self.assertEqual(first.status_code, 201)
        duplicate = self.customer_client.post(
            "/locations/place-suggestions/",
            {"city": "Nema", "name_fr": "Marche propose"},
            format="json",
        )
        self.assertEqual(duplicate.status_code, 409)
        known = self.customer_client.post(
            "/locations/place-suggestions/",
            {"city": "Nouakchott", "name_fr": "Sebkha"},
            format="json",
        )
        self.assertEqual(known.status_code, 409)
        created = self.customer_client.post(
            "/locations/place-suggestions/",
            {"city": "Akjoujt", "name_fr": "Point proposé"},
            format="json",
        )
        reviewed = self.reviewer_client.post(
            f"/locations/place-suggestions/{created.data['id']}/review/",
            {"action": "approve", "coordinates_verified": True, "latitude": 40.7, "longitude": -73.9},
            format="json",
        )
        self.assertEqual(reviewed.status_code, 400)
        self.assertEqual(PlaceSuggestion.objects.get(id=created.data["id"]).status, "pending")

    def test_anonymous_cannot_submit(self):
        response = APIClient().post(
            "/locations/place-suggestions/",
            {"city": "Rosso", "name_fr": "Nouveau quartier"},
            format="json",
        )
        self.assertEqual(response.status_code, 401)
