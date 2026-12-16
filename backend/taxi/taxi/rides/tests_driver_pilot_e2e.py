"""Driver pilot end-to-end workflow (isolated test database).

Walks one eligible driver through the whole operational cycle using the real
API and the real dispatch code: login, GO ONLINE, request notification,
accept, arrival, PIN, start, GPS tracking, waiting fee, completion, earnings
(70/30 taxi split) and GO OFFLINE. Only outbound side effects (push,
WebSocket, Celery timers) are replaced.
"""

import time
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APITestCase

from authapp.models import User
from legal.constants import DRIVER_AGREEMENT_VERSION
from cities.models import City, Region
from taxi.drivers.models import DriverProfile
from taxi.rides.models import Ride

PASSWORD = "Pilot-Test-Only-2026"


def _gps(client, lat, lng, seconds_ahead):
    with patch("taxi.security.abuse.time.time", return_value=time.time() + seconds_ahead):
        return client.post("/drivers/location/update/", {"latitude": lat, "longitude": lng}, format="json")


def _file(name):
    return SimpleUploadedFile(name, b"\x89PNG\r\n\x1a\n", content_type="image/png")


class DriverPilotWorkflowTests(APITestCase):
    def setUp(self):
        self.city = City.objects.filter(name="Nouakchott").first()
        if self.city is None:
            region, _ = Region.objects.get_or_create(name="Nouakchott")
            self.city = City.objects.create(
                region=region, name="Nouakchott", latitude=18.0735, longitude=-15.9582
            )
        self.rider = User.objects.create_user(
            email="pilot-rider@example.com",
            password=PASSWORD,
            first_name="Pilot",
            last_name="Rider",
            phone_number="+22222445566",
            phone_verified_at=timezone.now(),
            national_id_number="8765432109",
            rider_status="approved",
            profile_picture="users/profile_pictures/rider.jpg",
        )
        self.driver = User.objects.create_user(
            email="pilot-driver@example.com",
            password=PASSWORD,
            first_name="Pilot",
            last_name="Driver",
            phone_number="+22222556677",
            phone_verified_at=timezone.now(),
            national_id_number="7654321098",
            user_type="driver",
            city=self.city,
        )
        future = timezone.localdate() + timedelta(days=365)
        self.driver.national_id_document = _file("national-id.png")
        self.driver.save(update_fields=["national_id_document"])
        self.profile = DriverProfile.objects.create(
            user=self.driver,
            status="approved",
            driver_code="900001",
            qr_code_uuid=uuid4(),
            is_available=False,
            driver_level="silver",
            car_type="comfort",
            vehicle_make="Toyota",
            vehicle_model="Corolla",
            vehicle_color="White",
            plate_number="NKC-4521",
            vehicle_plate="NKC-4521",
            registration_status="approved",
            driver_photo=_file("photo.png"),
            license_file=_file("license.png"),
            vehicle_registration=_file("carte-grise.png"),
            insurance_document=_file("insurance.png"),
            vignette_document=_file("vignette.png"),
            license_expires_at=future,
            vehicle_registration_expires_at=future,
            insurance_expires_at=future,
            vignette_expires_at=future,
            driver_terms_accepted=True,
            driver_terms_version=DRIVER_AGREEMENT_VERSION,
            driver_signed_full_name="Pilot Driver",
            driver_legal_declaration_accepted=True,
            driver_signature_image=_file("signature.png"),
            current_lat=18.0735,
            current_lng=-15.9582,
        )

    @patch("taxi.rides.views.start_ride_request_timeout")
    @patch("taxi.rides.views.broadcast_ride_update")
    def test_full_driver_workflow(self, _broadcast, _timeout):
        pushes = []

        def _capture_push(user, ride, *a, **k):
            pushes.append((user.id, ride.id))

        # 1. Login and eligibility ------------------------------------------------
        login = self.client.post(
            "/auth/login/",
            {"email": "pilot-driver@example.com", "password": PASSWORD},
            format="json",
        )
        self.assertEqual(login.status_code, 200, login.content[:300])
        self.assertTrue(any(k in login.json() for k in ("access", "token", "access_token")))

        self.client.force_authenticate(self.driver)

        # 2. GO ONLINE ------------------------------------------------------------
        response = self.client.post("/drivers/availability/toggle/", {"is_available": True}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertTrue(response.json()["is_available"])
        again = self.client.post("/drivers/availability/toggle/", {"is_available": True}, format="json")
        self.assertTrue(again.json().get("unchanged"), "silent re-assertion of availability must be a no-op")

        # 3. Rider requests a ride; the driver is offered it and notified --------
        self.client.force_authenticate(self.rider)
        with patch("notifications.push.notify_new_ride_request", side_effect=_capture_push), self.captureOnCommitCallbacks(
            execute=True
        ):
            response = self.client.post(
                "/rides/request/",
                {
                    "pickup": "Tevragh Zeina",
                    "destination": "Nouakchott Airport",
                    "pickup_lat": 18.0735,
                    "pickup_lng": -15.9582,
                    "distance_km": 12,
                    "fare": "250.00",
                    "ride_terms_accepted": True,
                    "privacy_accepted": True,
                },
                format="json",
            )
        self.assertEqual(response.status_code, 201, response.content[:300])
        ride_id = response.data["id"]
        pin = response.data["pickup_pin"]
        ride = Ride.objects.get(id=ride_id)
        self.assertEqual(ride.offered_driver_id, self.driver.id, "ride must be offered to the online driver")
        self.assertIn((self.driver.id, ride_id), pushes, "incoming-request notification was not sent to the driver")

        # 4. Accept --------------------------------------------------------------
        self.client.force_authenticate(self.driver)
        response = self.client.post(f"/rides/accept/{ride_id}/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "driver_arriving")

        # 5. GPS tracking while driving to the pickup ------------------------------
        for step, (lat, lng) in enumerate(((18.0740, -15.9580), (18.0736, -15.9582)), start=1):
            response = _gps(self.client, lat, lng, 30 * step)
            self.assertEqual(response.status_code, 200, response.content[:300])
        self.profile.refresh_from_db()
        self.assertAlmostEqual(self.profile.current_lat, 18.0736, places=4)

        # 6. Slide to confirm pickup arrival --------------------------------------
        response = self.client.post(
            f"/rides/arrived/{ride_id}/", {"lat": 18.0735, "lng": -15.9582}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "driver_arrived")

        # 7. Passenger PIN (wrong PIN refused, right PIN accepted) -----------------
        response = self.client.post(f"/rides/verify-pin/{ride_id}/", {"pickup_pin": "00000"}, format="json")
        self.assertEqual(response.status_code, 400)
        response = self.client.post(f"/rides/start/{ride_id}/", {}, format="json")
        self.assertEqual(response.status_code, 400, "trip must not start before the PIN is verified")
        response = self.client.post(f"/rides/verify-pin/{ride_id}/", {"pickup_pin": pin}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertTrue(response.data["pickup_pin_verified"])

        # 8. Waiting timer: the driver waited 8 minutes at the pickup ---------------
        Ride.objects.filter(id=ride_id).update(driver_arrived_at=timezone.now() - timedelta(minutes=8))

        # 9. Slide to start trip --------------------------------------------------
        fare_before_start = Ride.objects.get(id=ride_id).fare
        response = self.client.post(f"/rides/start/{ride_id}/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "in_progress")
        ride = Ride.objects.get(id=ride_id)
        waiting_fee = ride.waiting_fee
        print("PILOT waiting_fee", waiting_fee, "fare", ride.fare)
        self.assertGreaterEqual(waiting_fee, Decimal("0"))
        self.assertEqual(ride.fare, fare_before_start + waiting_fee, "waiting fee must be added to the fare")

        # 10. GPS during the trip, then confirm destination arrival + complete ----
        response = _gps(self.client, 18.0745, -15.9575, 600)
        self.assertEqual(response.status_code, 200, response.content[:300])
        # A teleport (about 2 km one second later) is refused by the GPS guard.
        response = _gps(self.client, 18.0900, -15.9700, 601)
        self.assertEqual(response.status_code, 400, "implausible GPS movement must be rejected")
        response = self.client.post(f"/rides/complete/{ride_id}/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "completed")

        # 11. Fare and earnings: taxi split is 70 / 30 -----------------------------
        ride = Ride.objects.get(id=ride_id)
        fare = ride.fare
        print("PILOT completed fare", fare, "app_fee", ride.app_fee, "driver_earning", ride.driver_earning)
        self.assertEqual(ride.app_fee + ride.driver_earning, fare)
        self.assertEqual(ride.driver_earning, (fare * Decimal("0.70")).quantize(Decimal("0.01")))
        self.assertEqual(ride.app_fee, (fare * Decimal("0.30")).quantize(Decimal("0.01")))
        summary = self.client.get("/rides/driver/earnings/")
        self.assertEqual(summary.status_code, 200, summary.content[:300])
        from payments.models import WalletTransaction

        print(
            "PILOT wallet tx",
            list(
                WalletTransaction.objects.filter(wallet__owner=self.driver).values_list(
                    "transaction_type", "amount", "is_credit", "reference", "note"
                )
            ),
        )
        print("PILOT earnings summary", {k: v for k, v in summary.json().items() if not isinstance(v, (list, dict))})

        # 12. GO OFFLINE ----------------------------------------------------------
        response = self.client.post("/drivers/availability/toggle/", {"is_available": False}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["is_available"])
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.is_available)
        self.assertIsNone(self.profile.available_since)
        again = self.client.post("/drivers/availability/toggle/", {"is_available": False}, format="json")
        self.assertTrue(again.json().get("unchanged"))

    def test_driver_blocked_when_not_eligible(self):
        self.profile.status = "pending_review"
        self.profile.save(update_fields=["status"])
        self.client.force_authenticate(self.driver)
        response = self.client.post("/drivers/availability/toggle/", {"is_available": True}, format="json")
        self.assertEqual(response.status_code, 400)
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.is_available)
