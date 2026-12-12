import secrets
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model

from ambassadors.models import AmbassadorBalance, AmbassadorWithdrawal
from ambassadors.services import (
    AmbassadorError,
    achievement_level,
    acquisition_cost,
    admin_summary,
    approve_withdrawal,
    attribute_referral,
    dashboard,
    ensure_identity,
    get_settings,
    process_withdrawal,
    record_withdrawal_result,
    reject_withdrawal,
    request_withdrawal,
    reverse_source,
    review_referral,
    try_validate_user,
)
from cities.operating_catalog import APPROVED_OPERATING_CITIES

User = get_user_model()


def make_user(user_type="rider", **extra):
    unique = secrets.token_hex(4)
    return User.objects.create_user(
        email=f"{user_type}_{unique}@yala.test",
        password="testpass123",
        first_name="Amina",
        last_name="Mint",
        phone_number=f"+222{secrets.randbelow(10**8):08d}",
        national_id_number=f"NID{unique}",
        user_type=user_type,
        email_verified=True,
        rider_status="approved",
        **extra,
    )


def paid_ride(rider, driver=None):
    from payments.models import Payment
    from taxi.rides.models import Ride

    ride = Ride.objects.create(
        rider=rider,
        driver=driver,
        pickup="Tevragh Zeina",
        destination="Ksar",
        status="completed",
        fare=Decimal("100.00"),
    )
    Payment.objects.create(
        rider=rider,
        ride_id=ride.id,
        amount=Decimal("100.00"),
        status="paid",
        method="bankily",
        currency="MRU",
    )
    return ride


@pytest.mark.django_db
def test_identity_is_stable_and_registration_alone_awards_nothing():
    user = make_user()
    first = ensure_identity(user)
    second = ensure_identity(user)
    assert first.code == second.code
    data = dashboard(user)
    assert data["lifetime_points"] == 0
    assert data["rewards_available_mru"] == "0.00"
    assert data["currency"] == "MRU"


@pytest.mark.django_db
def test_nine_referral_combinations_and_single_referrer():
    apps = [("rider", "rider"), ("driver", "driver"), ("delivery", "courier")]
    for referrer_type, _ in apps:
        referrer = make_user(referrer_type)
        code = ensure_identity(referrer).code
        for app_type, category in apps:
            referee = make_user("driver" if app_type != "rider" else "rider")
            referral = attribute_referral(referee, code, app_type=app_type)
            assert referral.category == category
            assert referral.status == "pending"
            assert referral.points_awarded == 0
            with pytest.raises(AmbassadorError):
                attribute_referral(referee, code, app_type=app_type)


@pytest.mark.django_db
def test_self_referral_and_unknown_code_are_rejected():
    user = make_user()
    code = ensure_identity(user).code
    other = make_user()
    with pytest.raises(AmbassadorError):
        attribute_referral(user, code, app_type="rider")
    with pytest.raises(AmbassadorError):
        attribute_referral(other, "NO-SUCH", app_type="rider")


@pytest.mark.django_db
def test_rider_referral_pays_only_after_a_paid_ride_and_converts_at_1000():
    referrer = make_user()
    code = ensure_identity(referrer).code
    settings_row = get_settings()
    settings_row.point_threshold = 100
    settings_row.rider_points = 50
    settings_row.rider_reward_mru = Decimal("500.00")
    settings_row.save()

    first = make_user()
    attribute_referral(first, code, app_type="rider")
    assert try_validate_user(first) is None
    paid_ride(first)
    validated = try_validate_user(first)
    assert validated.status == "validated"
    assert try_validate_user(first).points_awarded == 50
    balance = AmbassadorBalance.objects.get(user=referrer, category="rider")
    assert balance.points_available == 50
    assert balance.rewards_available_mru == 0

    for _ in range(1):
        person = make_user()
        attribute_referral(person, code, app_type="rider")
        paid_ride(person)
        try_validate_user(person)
    balance.refresh_from_db()
    assert balance.points_available == 0
    assert balance.points_lifetime == 100
    assert balance.rewards_available_mru == Decimal("500.00")


@pytest.mark.django_db
def test_driver_points_convert_and_keep_the_remainder():
    referrer = make_user("driver")
    settings_row = get_settings()
    balance, _ = AmbassadorBalance.objects.get_or_create(user=referrer, category="driver")
    balance.points_available = 1300
    balance.points_lifetime = 1300
    balance.save()
    from ambassadors.services import _convert_ready_rewards

    created = _convert_ready_rewards(referrer, "driver", settings_row)
    balance.refresh_from_db()
    assert len(created) == 1
    assert created[0].amount_mru == Decimal("1000.00")
    assert balance.points_available == 300
    assert balance.rewards_available_mru == Decimal("1000.00")
    assert acquisition_cost(settings_row, "driver") == Decimal("100.00")
    assert acquisition_cost(settings_row, "rider") == Decimal("25.00")
    assert acquisition_cost(settings_row, "courier") == Decimal("100.00")


@pytest.mark.django_db
def test_levels_use_lifetime_points_and_do_not_pay_extra():
    assert achievement_level(999) == ""
    assert achievement_level(1000) == "Bronze Ambassador"
    assert achievement_level(5000) == "Silver Ambassador"
    assert achievement_level(10000) == "Gold Ambassador"
    assert achievement_level(25000) == "Diamond Ambassador"
    assert achievement_level(50000) == "YALA Elite Ambassador"


@pytest.mark.django_db
def test_withdrawal_is_separate_idempotent_and_electronic_only():
    user = make_user()
    balance, _ = AmbassadorBalance.objects.get_or_create(user=user, category="courier")
    balance.rewards_available_mru = Decimal("1000.00")
    balance.save()
    with pytest.raises(AmbassadorError):
        request_withdrawal(user, "cash", "222000", "1000", "cash-1")
    item = request_withdrawal(user, "bankily", "22245000000", "1000.00", "wd-1")
    assert item.status == "pending"
    again = request_withdrawal(user, "bankily", "22245000000", "1000.00", "wd-1")
    assert item.id == again.id
    assert AmbassadorWithdrawal.objects.count() == 1
    balance.refresh_from_db()
    assert balance.rewards_available_mru == 0
    with pytest.raises(AmbassadorError):
        request_withdrawal(user, "sedad", "22245000000", "1", "wd-2")


@pytest.mark.django_db
def test_disabling_the_program_blocks_new_referrals_and_keeps_rewards():
    referrer = make_user()
    code = ensure_identity(referrer).code
    balance, _ = AmbassadorBalance.objects.get_or_create(user=referrer, category="rider")
    balance.rewards_available_mru = Decimal("500.00")
    balance.save()
    settings_row = get_settings()
    settings_row.enabled = False
    settings_row.save()
    referee = make_user()
    with pytest.raises(AmbassadorError) as caught:
        attribute_referral(referee, code, app_type="rider")
    assert caught.value.code == "disabled"
    balance.refresh_from_db()
    assert balance.rewards_available_mru == Decimal("500.00")


@pytest.mark.django_db
def test_refund_reverses_unredeemed_points_and_flags_redeemed_ones():
    referrer = make_user()
    code = ensure_identity(referrer).code
    referee = make_user()
    attribute_referral(referee, code, app_type="rider")
    ride = paid_ride(referee)
    try_validate_user(referee)
    reverse_source(f"ride:{ride.id}")
    balance = AmbassadorBalance.objects.get(user=referrer, category="rider")
    assert balance.points_available == 0

    referrer2 = make_user()
    code2 = ensure_identity(referrer2).code
    settings_row = get_settings()
    settings_row.point_threshold = 50
    settings_row.save()
    referee2 = make_user()
    attribute_referral(referee2, code2, app_type="rider")
    ride2 = paid_ride(referee2)
    try_validate_user(referee2)
    flagged = reverse_source(f"ride:{ride2.id}")
    assert flagged.status == "flagged"
    kept = AmbassadorBalance.objects.get(user=referrer2, category="rider")
    assert kept.rewards_available_mru == Decimal("500.00")


@pytest.mark.django_db
def test_approved_driver_and_courier_referrals_validate_on_paid_work():
    referrer = make_user()
    code = ensure_identity(referrer).code
    driver = make_user("driver")
    from taxi.drivers.models import DriverProfile

    DriverProfile.objects.create(
        user=driver,
        status="approved",
        plate_number="1234AB",
        vehicle_plate="1234AB",
        vehicle_make="Toyota",
        vehicle_model="Corolla",
        vehicle_color="White",
        phone_number=driver.phone_number,
        car_type="regular",
    )
    attribute_referral(driver, code, app_type="driver")
    assert try_validate_user(driver) is None
    paid_ride(make_user(), driver=driver)
    assert try_validate_user(driver).category == "driver"

    courier = make_user("driver")
    from deliveries.models import Delivery, DriverDeliverySettings

    DriverDeliverySettings.objects.create(driver=courier, courier_status="approved")
    customer = make_user()
    attribute_referral(courier, code, app_type="delivery")
    Delivery.objects.create(
        customer=customer,
        driver=courier,
        pickup="Market",
        destination="Home",
        recipient_name="Fatimetou",
        recipient_phone="+22236000000",
        recipient_code_hash="hash",
        status="delivered",
        payment_status="paid",
        courier_type_required="walking",
    )
    assert try_validate_user(courier).category == "courier"


@pytest.mark.django_db
def test_identity_is_created_at_registration_and_is_not_replaced():
    user = make_user()
    identity = user.ambassador_identity
    assert identity.code
    user.first_name = "Updated"
    user.save()
    user.refresh_from_db()
    assert user.ambassador_identity.code == identity.code
    assert ensure_identity(user).code == identity.code


@pytest.mark.django_db
def test_admin_can_approve_a_flagged_referral_once():
    referrer = make_user()
    code = ensure_identity(referrer).code
    referee = make_user()
    referral = attribute_referral(referee, code, app_type="rider")
    referral.suspicious = True
    referral.status = "flagged"
    referral.suspicious_reason = "Device already used for another referral."
    referral.save()
    paid_ride(referee)
    assert try_validate_user(referee) is None
    admin = make_user()
    approved = review_referral(admin, referral.id, "approve", "Documents and device check passed.")
    assert approved.status == "validated"
    assert approved.points_awarded == 50
    with pytest.raises(AmbassadorError) as caught:
        review_referral(admin, referral.id, "approve", "Approve again")
    assert caught.value.code == "already_paid"
    balance = AmbassadorBalance.objects.get(user=referrer, category="rider")
    assert balance.points_available == 50


@pytest.mark.django_db
def test_admin_rejection_requires_a_reason_and_pays_nothing():
    referrer = make_user()
    code = ensure_identity(referrer).code
    referee = make_user()
    referral = attribute_referral(referee, code, app_type="rider")
    admin = make_user()
    with pytest.raises(AmbassadorError):
        review_referral(admin, referral.id, "reject", "")
    rejected = review_referral(admin, referral.id, "reject", "Duplicate identity documents.")
    assert rejected.status == "rejected"
    paid_ride(referee)
    assert try_validate_user(referee) is None
    assert not AmbassadorBalance.objects.filter(user=referrer, points_available__gt=0).exists()


@pytest.mark.django_db
def test_payout_workflow_is_dry_run_and_does_not_touch_earnings():
    from payments.models import WalletAccount

    user = make_user("driver")
    wallets_before = WalletAccount.objects.count()
    balance, _ = AmbassadorBalance.objects.get_or_create(user=user, category="driver")
    balance.rewards_available_mru = Decimal("1000.00")
    balance.save()
    admin = make_user()
    item = request_withdrawal(user, "bankily", "22245000000", "1000.00", "payout-1")
    assert item.status == "pending"
    item = approve_withdrawal(admin, item.id, "Finance approved")
    assert item.status == "approved"
    item = process_withdrawal(admin, item.id)
    assert item.status == "processing"
    assert item.provider_mode == "dry-run"
    assert item.provider_reference == f"AMB-{item.id}"
    item = record_withdrawal_result(admin, item.id, "paid", "BANKILY-REF-1001")
    assert item.status == "paid"
    assert item.transaction_reference == "BANKILY-REF-1001"
    again = record_withdrawal_result(admin, item.id, "paid", "BANKILY-REF-1001")
    assert again.id == item.id
    with pytest.raises(AmbassadorError) as caught:
        record_withdrawal_result(admin, item.id, "paid", "BANKILY-REF-1002")
    assert caught.value.code == "already_paid"
    balance.refresh_from_db()
    assert balance.rewards_available_mru == 0
    assert WalletAccount.objects.count() == wallets_before

    sedad_user = make_user()
    sedad_balance, _ = AmbassadorBalance.objects.get_or_create(user=sedad_user, category="courier")
    sedad_balance.rewards_available_mru = Decimal("1000.00")
    sedad_balance.save()
    sedad = request_withdrawal(sedad_user, "sedad", "22245000001", "1000.00", "sedad-1")
    sedad = approve_withdrawal(admin, sedad.id)
    sedad = process_withdrawal(admin, sedad.id)
    assert sedad.status == "processing"
    assert sedad.provider_mode == "manual"
    failed = record_withdrawal_result(admin, sedad.id, "failed", "", "Bank rejected the account")
    assert failed.status == "failed"
    sedad_balance.refresh_from_db()
    assert sedad_balance.rewards_available_mru == Decimal("1000.00")


@pytest.mark.django_db
def test_legacy_credit_blocks_a_second_ambassador_reward():
    from datetime import timedelta

    from django.utils import timezone

    from referrals.models import RideCredit, RiderReferral, RiderReferralCode
    from referrals.services.rider_referral_service import RiderReferralService

    referrer = make_user()
    referee = make_user()
    legacy_code = RiderReferralCode.objects.get(rider=referrer)
    legacy = RiderReferral.objects.create(referral_code=legacy_code, referee=referee, status="completed")
    RideCredit.objects.create(
        rider=referrer,
        referral=legacy,
        original_amount=Decimal("100.00"),
        remaining_amount=Decimal("100.00"),
        status="active",
        credit_type="referrer",
        expires_at=timezone.now() + timedelta(days=30),
    )
    code = ensure_identity(referrer).code
    attribute_referral(referee, code, app_type="rider")
    paid_ride(referee)
    flagged = try_validate_user(referee)
    assert flagged.status == "flagged"
    assert flagged.points_awarded == 0
    assert RideCredit.objects.filter(referral=legacy).count() == 1

    second_referrer = make_user()
    second_referee = make_user()
    ambassador = attribute_referral(second_referee, ensure_identity(second_referrer).code, app_type="rider")
    paid_ride(second_referee)
    try_validate_user(second_referee)
    ambassador.refresh_from_db()
    assert ambassador.status == "validated"
    legacy_code_2 = RiderReferralCode.objects.get(rider=second_referrer)
    RiderReferral.objects.create(referral_code=legacy_code_2, referee=second_referee)
    legacy_result = RiderReferralService().process_first_ride_credit(paid_ride(second_referee))
    assert legacy_result.success is False
    assert "Ambassador reward" in legacy_result.reason
    assert RideCredit.objects.filter(referral__referee=second_referee).count() == 0


@pytest.mark.django_db
def test_unverified_results_cannot_mark_paid_and_sedad_needs_an_external_reference():
    from django.test.utils import override_settings

    import payments.providers.registry as provider_registry
    from ambassadors.models import AmbassadorAudit
    from payments.providers.base import ProviderCapabilities, ProviderResult

    user = make_user()
    balance, _ = AmbassadorBalance.objects.get_or_create(user=user, category="courier")
    balance.rewards_available_mru = Decimal("1000.00")
    balance.save()
    admin = make_user()
    item = request_withdrawal(user, "bankily", "22245000000", "1000.00", "unverified-1")
    item = approve_withdrawal(admin, item.id)

    class UnverifiedProvider:
        is_mock = False
        capabilities = ProviderCapabilities(payouts=True)

        def is_configured(self):
            return True

        def create_payout(self, **kwargs):
            return ProviderResult(
                provider="bankily",
                reference="SANDBOX-OK",
                status="succeeded",
                verified=False,
                mode="sandbox",
                amount="1000.00",
                currency="MRU",
            )

    original_provider = provider_registry.get_provider
    provider_registry.get_provider = lambda code: UnverifiedProvider()
    try:
        with override_settings(PAYMENTS_LIVE_MODE=True):
            item = process_withdrawal(admin, item.id)
    finally:
        provider_registry.get_provider = original_provider
    assert item.status == "processing"
    assert item.status != "paid"
    with pytest.raises(AmbassadorError) as caught:
        record_withdrawal_result(admin, item.id, "paid", "SANDBOX-OK")
    assert caught.value.code == "reference"

    sedad_user = make_user()
    sedad_balance, _ = AmbassadorBalance.objects.get_or_create(user=sedad_user, category="rider")
    sedad_balance.rewards_available_mru = Decimal("500.00")
    sedad_balance.save()
    sedad = request_withdrawal(sedad_user, "sedad", "22245000999", "500.00", "sedad-ext")
    sedad = approve_withdrawal(admin, sedad.id)
    sedad = process_withdrawal(admin, sedad.id)
    assert sedad.provider_mode == "manual"
    assert sedad.status == "processing"
    with pytest.raises(AmbassadorError):
        record_withdrawal_result(admin, sedad.id, "paid", f"AMB-{sedad.id}")
    paid = record_withdrawal_result(admin, sedad.id, "paid", "SEDAD-BANK-88421", "Bank receipt checked")
    assert paid.status == "paid"
    assert paid.transaction_reference == "SEDAD-BANK-88421"
    assert AmbassadorAudit.objects.filter(action="withdrawal_paid", payload__withdrawal=sedad.id).exists()
    assert AmbassadorAudit.objects.filter(action="withdrawal_manual_processing").exists()


@pytest.mark.django_db
def test_admin_summary_lists_every_operating_city():
    summary = admin_summary()
    names = [row["city"] for row in summary["by_city"]]
    assert names[: len(APPROVED_OPERATING_CITIES)] == [spec["name"] for spec in APPROVED_OPERATING_CITIES]
    assert "Toulel" in names
    assert isinstance(summary["by_category"], list)
    assert len(summary["by_category"]) == 3
