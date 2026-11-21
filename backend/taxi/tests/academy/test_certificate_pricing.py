"""Focused tests for the CEO-confirmed certificate pricing rules.

Rules under test:
  - Digital PDF Certificate: 250 MRU
  - Digital + Physical bundle: 350 MRU total (no extra 250)
  - Physical upgrade after digital: 100 MRU only
  - Free re-downloads after digital purchase
  - Server-side payment confirmation issues receipts
  - Delivery fee is separate and requires customer confirmation
  - Electronic payments only — no cash
  - Duplicate-charge prevention
"""

import datetime
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from academy.academy_service import (
    PrintOrderError,
    apply_print_payment_confirmation,
    confirm_delivery_fee,
    create_certificate_order,
    propose_delivery_fee,
)
from academy.models import Certificate, CertificatePrintOrder, Course, Enrollment

User = get_user_model()


class CertificatePricingTestCase(TestCase):
    def setUp(self):
        self.push_patch = patch("academy.academy_service.send_push_notification")
        self.push_patch.start()
        self.addCleanup(self.push_patch.stop)

        self.user = User.objects.create_user(
            email="learner@test.local", password="Pass123!", user_type="driver",
            first_name="Test", last_name="Learner",
        )
        self.other = User.objects.create_user(
            email="other@test.local", password="Pass123!", user_type="driver",
        )
        self.staff = User.objects.create_user(
            email="staff@test.local", password="Pass123!", is_staff=True,
        )
        self.course = Course.objects.create(
            title="Test Course", passing_score=80, validity_months=12,
        )
        self.enrollment = Enrollment.objects.create(
            user=self.user, course=self.course, status="completed",
            completed_at=timezone.now(),
        )
        self.cert = Certificate.objects.create(enrollment=self.enrollment)

    def _paid_order(self, order_type, method="bankily"):
        order = create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method=method, order_type=order_type,
        )
        apply_print_payment_confirmation(order=order, provider_reference="TXN-1")
        return order


class TestApprovedPrices(CertificatePricingTestCase):
    def test_digital_price_250(self):
        order = create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method="bankily", order_type="digital_pdf",
        )
        self.assertEqual(order.price_mru, Decimal("250.00"))

    def test_bundle_price_350(self):
        order = create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method="sedad", order_type="bundle",
        )
        self.assertEqual(order.price_mru, Decimal("350.00"))

    def test_upgrade_price_100(self):
        self._paid_order("digital_pdf")
        order = create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method="masravi", order_type="physical_upgrade",
        )
        self.assertEqual(order.price_mru, Decimal("100.00"))


class TestNoDoubleCharge(CertificatePricingTestCase):
    def test_second_digital_rejected(self):
        """A paid digital certificate cannot be charged 250 again."""
        self._paid_order("digital_pdf")
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="bankily", order_type="digital_pdf",
            )

    def test_second_upgrade_rejected(self):
        """A paid physical upgrade cannot be charged 100 again."""
        self._paid_order("digital_pdf")
        self._paid_order("physical_upgrade")
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="bankily", order_type="physical_upgrade",
            )

    def test_bundle_rejected_after_digital(self):
        """350 bundle cannot be sold on top of a paid digital cert."""
        self._paid_order("digital_pdf")
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="bankily", order_type="bundle",
            )

    def test_upgrade_requires_digital_first(self):
        """100 upgrade is only available after the 250 digital purchase."""
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="bankily", order_type="physical_upgrade",
            )

    def test_pending_duplicate_rejected(self):
        create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method="bankily", order_type="digital_pdf",
        )
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="bankily", order_type="digital_pdf",
            )

    def test_bundle_grants_both_entitlements(self):
        self._paid_order("bundle")
        self.cert.refresh_from_db()
        self.assertTrue(self.cert.digital_paid)
        self.assertTrue(self.cert.physical_paid)

    def test_upgrade_grants_physical_only(self):
        self._paid_order("digital_pdf")
        self._paid_order("physical_upgrade")
        self.cert.refresh_from_db()
        self.assertTrue(self.cert.digital_paid)
        self.assertTrue(self.cert.physical_paid)


class TestElectronicOnly(CertificatePricingTestCase):
    def test_cash_rejected(self):
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="cash", order_type="digital_pdf",
            )

    def test_unknown_method_rejected(self):
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.user,
                payment_method="western_union", order_type="digital_pdf",
            )

    def test_only_holder_can_purchase(self):
        with self.assertRaises(PrintOrderError):
            create_certificate_order(
                certificate=self.cert, ordered_by=self.other,
                payment_method="bankily", order_type="digital_pdf",
            )


class TestReceipts(CertificatePricingTestCase):
    def test_receipt_issued_on_payment_confirmation(self):
        order = create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method="bankily", order_type="digital_pdf",
        )
        self.assertFalse(order.receipt_number)
        apply_print_payment_confirmation(order=order, provider_reference="TXN-9")
        self.assertTrue(order.receipt_number.startswith("RCT-ACA-"))
        self.assertIsNotNone(order.receipt_issued_at)

    def test_receipt_endpoint_returns_details(self):
        order = self._paid_order("digital_pdf")
        client = APIClient()
        client.force_authenticate(self.user)
        with patch("academy.views.registration_service.is_registered", return_value=True):
            resp = client.get(f"/academy/orders/{order.id}/receipt/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["receipt_number"], order.receipt_number)
        self.assertEqual(resp.data["amount_mru"], "250.00")
        self.assertEqual(resp.data["certificate_number"], self.cert.certificate_number)

    def test_receipt_unavailable_before_payment(self):
        order = create_certificate_order(
            certificate=self.cert, ordered_by=self.user,
            payment_method="bankily", order_type="digital_pdf",
        )
        client = APIClient()
        client.force_authenticate(self.user)
        with patch("academy.views.registration_service.is_registered", return_value=True):
            resp = client.get(f"/academy/orders/{order.id}/receipt/")
        self.assertEqual(resp.status_code, 404)

    def test_receipt_not_visible_to_other_user(self):
        order = self._paid_order("digital_pdf")
        client = APIClient()
        client.force_authenticate(self.other)
        with patch("academy.views.registration_service.is_registered", return_value=True):
            resp = client.get(f"/academy/orders/{order.id}/receipt/")
        self.assertEqual(resp.status_code, 404)


class TestDeliveryFee(CertificatePricingTestCase):
    def _physical_order(self):
        return self._paid_order("physical_upgrade", method="sedad") \
            if self.cert.digital_paid else self._paid_order("bundle")

    def test_fee_separate_from_price(self):
        order = self._paid_order("bundle")
        propose_delivery_fee(order=order, fee_mru=50, proposed_by=self.staff)
        order.refresh_from_db()
        self.assertEqual(order.price_mru, Decimal("350.00"))
        self.assertEqual(order.delivery_fee_mru, Decimal("50.00"))
        self.assertFalse(order.delivery_fee_confirmed)

    def test_holder_confirms_fee(self):
        order = self._paid_order("bundle")
        propose_delivery_fee(order=order, fee_mru=50, proposed_by=self.staff)
        confirm_delivery_fee(order=order, confirmed_by=self.user)
        order.refresh_from_db()
        self.assertTrue(order.delivery_fee_confirmed)
        self.assertIsNotNone(order.delivery_fee_confirmed_at)

    def test_non_holder_cannot_confirm(self):
        order = self._paid_order("bundle")
        propose_delivery_fee(order=order, fee_mru=50, proposed_by=self.staff)
        with self.assertRaises(PrintOrderError):
            confirm_delivery_fee(order=order, confirmed_by=self.other)

    def test_no_fee_without_quote(self):
        order = self._paid_order("bundle")
        with self.assertRaises(PrintOrderError):
            confirm_delivery_fee(order=order, confirmed_by=self.user)

    def test_requote_resets_confirmation(self):
        order = self._paid_order("bundle")
        propose_delivery_fee(order=order, fee_mru=50, proposed_by=self.staff)
        confirm_delivery_fee(order=order, confirmed_by=self.user)
        propose_delivery_fee(order=order, fee_mru=70, proposed_by=self.staff)
        order.refresh_from_db()
        self.assertFalse(order.delivery_fee_confirmed)

    def test_fee_rejected_on_digital_only_order(self):
        order = self._paid_order("digital_pdf")
        with self.assertRaises(PrintOrderError):
            propose_delivery_fee(order=order, fee_mru=50, proposed_by=self.staff)
