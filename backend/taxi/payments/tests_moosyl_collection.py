"""BimBank, BCI Pay and Amanty are Moosyl collection methods, not withdrawals."""

from django.contrib.auth.models import Group
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from authapp.models import User
from payments.models import DriverPayoutMethod, MoosylMethodSetting, ProviderWebhookEvent
from payments.withdrawal_service import WithdrawalError, validate_payout_method

OPTIONS_URL = "/payments/options/"
TOGGLE_URL = "/payments/admin/moosyl/methods/"

MOOSYL_CONFIGURED = dict(
    MOOSYL_API_BASE_URL="https://api.moosyl.com",
    MOOSYL_SECRET_KEY="sandbox-key",
    MOOSYL_WEBHOOK_SECRET="sandbox-webhook-secret",
    MOOSYL_ENVIRONMENT="sandbox",
    MOOSYL_ALLOW_SANDBOX_SETTLEMENT=False,
    PAYMENTS_LIVE_MODE=False,
)


class CollectionCatalogTests(TestCase):
    def test_new_methods_cannot_be_used_for_withdrawal(self):
        for payout_type in ("bim_bank", "bci_pay", "amanty"):
            method = DriverPayoutMethod(payout_type=payout_type, phone_number="+22233110000")
            with self.assertRaises(WithdrawalError):
                validate_payout_method(method)

    def test_existing_withdrawal_methods_stay_allowed(self):
        for payout_type in ("bankily", "masrvi", "seddad"):
            method = DriverPayoutMethod(payout_type=payout_type, phone_number="+22233110000")
            self.assertEqual(validate_payout_method(method).payout_type, payout_type)


@override_settings(**MOOSYL_CONFIGURED)
class MethodActivationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.rider = User.objects.create_user(
            email="collect-rider@example.com",
            password="StrongPass123",
            first_name="Collect",
            last_name="Rider",
            phone_number="+22233191001",
            phone_verified_at=timezone.now(),
            national_id_number="2223910001",
        )
        self.ceo = User.objects.create_user(
            email="collect-ceo@example.com",
            password="StrongPass123",
            first_name="Collect",
            last_name="Ceo",
            phone_number="+22233191002",
            phone_verified_at=timezone.now(),
            national_id_number="2223910002",
            is_staff=True,
        )
        self.finance = User.objects.create_user(
            email="collect-finance@example.com",
            password="StrongPass123",
            first_name="Collect",
            last_name="Finance",
            phone_number="+22233191003",
            phone_verified_at=timezone.now(),
            national_id_number="2223910003",
            is_staff=True,
        )
        self.ceo.groups.add(Group.objects.get_or_create(name="CEO")[0])
        self.finance.groups.add(Group.objects.get_or_create(name="Finance")[0])

    def test_ceo_can_deactivate_one_method_without_enabling_live_mode(self):
        self.client.force_authenticate(user=self.ceo)
        response = self.client.post(TOGGLE_URL, {"code": "amanty", "active": False}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(MoosylMethodSetting.objects.get(code="amanty").is_active)

        self.client.force_authenticate(user=self.rider)
        methods = self.client.get(OPTIONS_URL).json()["moosyl"]["methods"]
        self.assertNotIn("amanty", methods)
        self.assertIn("bankily", methods)
        self.assertIn("bim_bank", methods)

    def test_overview_hides_placeholder_account_and_splits_sandbox(self):
        ProviderWebhookEvent.objects.create(
            provider="moosyl",
            delivery_id="live-overview-1",
            event_type="payment-created",
            environment="production",
            transaction_id="LIVE-1",
            status="completed",
            amount="100.00",
            outcome="settled",
        )
        ProviderWebhookEvent.objects.create(
            provider="moosyl",
            delivery_id="sand-overview-1",
            event_type="payment-created",
            environment="sandbox",
            transaction_id="SAND-1",
            status="completed",
            amount="50.00",
            outcome="settled",
        )
        self.client.force_authenticate(user=self.ceo)
        response = self.client.get("/payments/admin/moosyl/")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertNotIn("settles_to", payload)
        self.assertNotIn("yala_iban", str(payload))
        self.assertFalse(payload["account_linked"])
        self.assertFalse(payload["merchant_settlement"]["account_linked"])
        self.assertFalse(payload["merchant_settlement"]["settlement_enabled"])
        self.assertEqual(payload["merchant_settlement"]["status"], "pending_confirmation")
        self.assertEqual(payload["statistics"]["live"]["successful"], 1)
        self.assertEqual(payload["statistics"]["live"]["collected_mru"], "100.00")
        self.assertEqual(payload["statistics"]["sandbox"]["successful"], 1)
        self.assertIsNone(payload["merchant_settlement"]["outstanding_mru"])
        self.assertIsNone(payload["merchant_settlement"]["last_settlement_at"])
        self.assertEqual(payload["merchant_settlement"]["settled_mru"], "0.00")

    def test_finance_staff_cannot_change_activation(self):
        self.client.force_authenticate(user=self.finance)
        response = self.client.post(TOGGLE_URL, {"code": "bci_pay", "active": False}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertFalse(MoosylMethodSetting.objects.filter(code="bci_pay").exists())
