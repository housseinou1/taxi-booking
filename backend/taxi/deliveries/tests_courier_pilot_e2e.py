"""Delivery courier pilot end-to-end workflow (isolated test database).

Login, GO ONLINE, incoming request notification, accept, pickup, tracking,
completion, 80/20 earnings, wallet, payout validation (invalid requests are
refused and nothing is withdrawn) and GO OFFLINE. Only outbound side effects
are replaced.
"""

from decimal import Decimal
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APITestCase

from deliveries.models import Delivery
from deliveries import tests as delivery_flow_tests


class CourierPilotWorkflowTests(APITestCase):
    def setUp(self):
        # Reuse the fully eligible courier + customer fixtures from the flow tests.
        delivery_flow_tests.DeliveryFlowTests.setUp(self)

    def _request_delivery(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post(
            "/deliveries/request/",
            {
                "pickup": "Tevragh Zeina",
                "destination": "Nouakchott Airport",
                "recipient_name": "Moussa Ahmed",
                "recipient_phone": "22334455",
                "package_type": "document",
                "courier_type_required": "motorcycle",
                "package_description": "Signed documents",
                "distance_km": "12",
                "payment_method": "bankily",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content[:300])
        return response.data

    def test_full_courier_workflow(self):
        pushes = []

        # 1. Login and eligibility ------------------------------------------------
        login = self.client.post(
            "/auth/login/",
            {"email": "delivery-driver@example.com", "password": "StrongPass123"},
            format="json",
        )
        self.assertEqual(login.status_code, 200, login.content[:300])
        self.client.force_authenticate(self.driver)

        # 2. GO ONLINE ------------------------------------------------------------
        response = self.client.patch("/deliveries/driver/mode/", {"delivery_mode_enabled": True}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertTrue(response.data["delivery_mode_enabled"])

        # 3. Incoming request: the customer orders, the courier is offered it -----
        data = self._request_delivery()
        delivery_id = data["id"]
        recipient_code = data["recipient_code"]
        pickup_pin = data["pickup_pin"]
        Delivery.objects.filter(id=delivery_id).update(
            offered_driver_id=self.driver.id, offer_sent_at=timezone.now()
        )
        self.client.force_authenticate(self.driver)
        available = self.client.get("/deliveries/available/")
        self.assertEqual(available.status_code, 200, available.content[:300])
        payload = available.json()
        offers = payload.get("results", payload) if isinstance(payload, dict) else payload
        self.assertTrue(any(item["id"] == delivery_id for item in offers), "offer missing from the courier's list")

        # 4. Accept, pickup (PIN), tracking, start ---------------------------------
        response = self.client.post(f"/deliveries/{delivery_id}/accept/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "accepted")
        response = self.client.post(
            "/deliveries/courier/location/", {"lat": 18.0740, "lng": -15.9580}, format="json"
        )
        self.assertIn(response.status_code, (200, 201, 204), response.content[:300])
        wrong = self.client.post(f"/deliveries/{delivery_id}/pickup/", {"pickup_pin": "0000"}, format="json")
        self.assertEqual(wrong.status_code, 400, "a wrong pickup PIN must be refused")
        response = self.client.post(f"/deliveries/{delivery_id}/pickup/", {"pickup_pin": pickup_pin}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "picked_up")
        response = self.client.post(f"/deliveries/{delivery_id}/start/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "in_transit")
        self.client.force_authenticate(self.customer)
        tracking = self.client.get(f"/deliveries/{delivery_id}/tracking/")
        self.assertEqual(tracking.status_code, 200, tracking.content[:300])

        # 5. Completion (wrong recipient code refused first) -----------------------
        self.client.force_authenticate(self.driver)
        wrong = self.client.post(f"/deliveries/{delivery_id}/confirm/", {"recipient_code": "0000"}, format="json")
        self.assertEqual(wrong.status_code, 400)
        proof = SimpleUploadedFile("proof.jpg", b"fake-image-data", content_type="image/jpeg")
        response = self.client.post(
            f"/deliveries/{delivery_id}/confirm/",
            {"recipient_code": recipient_code, "proof_of_delivery": proof},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.data["status"], "delivered")

        # 6. Earnings: delivery split is 80 / 20 and stored at delivery time ---------
        delivery = Delivery.objects.get(id=delivery_id)
        fare = delivery.fare
        print("PILOT delivery fare", fare, "driver_earning", delivery.driver_earning, "commission", delivery.platform_commission)
        self.assertEqual(delivery.driver_earning + delivery.platform_commission, fare)
        self.assertEqual(delivery.driver_earning, (fare * Decimal("0.80")).quantize(Decimal("0.01")))
        earnings = self.client.get("/deliveries/courier/earnings/?period=all")
        self.assertEqual(earnings.status_code, 200, earnings.content[:300])
        body = earnings.json()
        print("PILOT courier earnings", {k: v for k, v in body.items() if not isinstance(v, (list, dict))})
        print("PILOT courier earnings (nested keys)", {k: list(v)[:8] for k, v in body.items() if isinstance(v, dict)})

        # 7. Wallet ----------------------------------------------------------------
        wallet = self.client.get("/payments/wallet/")
        self.assertEqual(wallet.status_code, 200, wallet.content[:300])
        summary = self.client.get("/payments/courier/summary/")
        print("PILOT courier wallet summary", summary.status_code, {k: v for k, v in summary.json().items() if not isinstance(v, (list, dict))} if summary.status_code == 200 else summary.content[:200])
        self.assertEqual(summary.status_code, 200, summary.content[:300])

        # 8. Payout request validation: bad requests are refused --------------------
        wallet_after = self.client.get("/payments/wallet/").json()
        print("PILOT wallet after delivery", {k: v for k, v in wallet_after.items() if not isinstance(v, (list, dict))})
        expected_codes = {
            "0": "invalid_amount",
            "-50": "invalid_amount",
            "1": "below_minimum",
            "999999999": "insufficient_balance",
        }
        for index, (amount, code) in enumerate(expected_codes.items()):
            response = self.client.post(
                "/payments/withdrawals/request/",
                {"amount": amount, "idempotency_key": f"pilot-test-{index}"},
                format="json",
            )
            print("PILOT payout amount", amount, "->", response.status_code, response.content[:140])
            self.assertEqual(response.status_code, 400, f"payout of {amount} must be refused")
            self.assertEqual(response.json().get("code"), code)
        from payments.models import WithdrawalRequest

        self.assertFalse(WithdrawalRequest.objects.filter(driver=self.driver).exists(), "no withdrawal may be created")

        # 9. GO OFFLINE (blocked only while a delivery is active) -------------------
        response = self.client.patch("/deliveries/driver/mode/", {"delivery_mode_enabled": False}, format="json")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertFalse(response.data["delivery_mode_enabled"])

    def test_cannot_go_offline_with_active_delivery(self):
        data = self._request_delivery()
        Delivery.objects.filter(id=data["id"]).update(
            offered_driver_id=self.driver.id, offer_sent_at=timezone.now()
        )
        self.client.force_authenticate(self.driver)
        self.client.patch("/deliveries/driver/mode/", {"delivery_mode_enabled": True}, format="json")
        accept = self.client.post(f"/deliveries/{data['id']}/accept/", {}, format="json")
        self.assertEqual(accept.status_code, 200)
        response = self.client.patch("/deliveries/driver/mode/", {"delivery_mode_enabled": False}, format="json")
        self.assertEqual(response.status_code, 400)
