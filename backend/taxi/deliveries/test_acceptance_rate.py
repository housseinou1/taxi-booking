from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from deliveries.models import Delivery
from deliveries.views import courier_acceptance_rate


class AcceptanceRateTests(TestCase):
    def test_accepted_work_cannot_exceed_one_hundred_percent(self):
        User = get_user_model()
        courier = User.objects.create_user(
            email="courier-rate@yala.test",
            password="testpass123",
            phone_number="+22236001111",
            national_id_number="RATE0001",
            user_type="driver",
        )
        customer = User.objects.create_user(
            email="customer-rate@yala.test",
            password="testpass123",
            phone_number="+22236002222",
            national_id_number="RATE0002",
            user_type="rider",
        )
        for _ in range(16):
            Delivery.objects.create(
                customer=customer,
                driver=courier,
                pickup="Market",
                destination="Home",
                recipient_name="Amina",
                recipient_phone="+22236003333",
                recipient_code_hash="hash",
                status="delivered",
                accepted_at=timezone.now(),
            )
        Delivery.objects.create(
            customer=customer,
            offered_driver=courier,
            pickup="Market",
            destination="Office",
            recipient_name="Amina",
            recipient_phone="+22236003333",
            recipient_code_hash="hash",
            status="requested",
        )
        Delivery.objects.create(
            customer=customer,
            pickup="Market",
            destination="Shop",
            recipient_name="Amina",
            recipient_phone="+22236003333",
            recipient_code_hash="hash",
            status="requested",
            declined_driver_ids=[courier.id],
        )
        rate = courier_acceptance_rate(courier)
        self.assertEqual(rate, 88.9)
        self.assertLessEqual(rate, 100)
        idle = User.objects.create_user(
            email="courier-idle@yala.test",
            password="testpass123",
            phone_number="+22236004444",
            national_id_number="RATE0003",
            user_type="driver",
        )
        self.assertIsNone(courier_acceptance_rate(idle))
