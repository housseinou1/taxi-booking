from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from payments.models import WalletTransaction
from payments.settlement_service import wallet_top_up
from payments.wallet_ledger import get_or_create_wallet

User = get_user_model()


class WalletTopUpSecurityTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="rider-wallet@yala.test",
            password="riderpass123",
            phone_number="22245000001",
            user_type="rider",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_customer_token_does_not_credit_the_wallet(self):
        wallet = get_or_create_wallet(self.user)
        result = wallet_top_up(
            self.user,
            "250.00",
            method="bankily",
            provider_token="tok_should_not_credit",
        )
        wallet.refresh_from_db()
        self.assertEqual(result["status"], "pending")
        self.assertFalse(result["credited"])
        self.assertNotIn("provider_token", result)
        self.assertEqual(wallet.balance, Decimal("0"))
        row = WalletTransaction.objects.get(reference=result["transaction"].reference)
        self.assertEqual(row.status, "pending")
        self.assertNotIn("tok_should_not_credit", row.note)

    def test_same_idempotency_key_does_not_create_a_second_request(self):
        first = wallet_top_up(self.user, "100.00", method="sedad", idempotency_key="top-once")
        second = wallet_top_up(self.user, "100.00", method="sedad", idempotency_key="top-once")
        self.assertEqual(first["transaction"].id, second["transaction"].id)
        self.assertEqual(WalletTransaction.objects.filter(reference="top-once").count(), 1)

    @override_settings(PAYMENTS_LIVE_MODE=False)
    def test_api_refuses_recharge_while_settlement_is_off(self):
        response = self.client.post(
            "/payments/wallet/top-up/",
            {"amount": "75.00", "method": "masravi", "provider_token": "tok_xxxx"},
            format="json",
        )
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["code"], "provider_not_operational")
        self.assertFalse(response.data["credited"])
        self.assertNotIn("tok_xxxx", str(response.data))
        wallet = get_or_create_wallet(self.user)
        self.assertEqual(wallet.balance, Decimal("0"))
        self.assertFalse(WalletTransaction.objects.filter(wallet=wallet).exists())
