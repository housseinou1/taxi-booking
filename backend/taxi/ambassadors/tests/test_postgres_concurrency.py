"""Financial concurrency checks. These run only against PostgreSQL."""

from decimal import Decimal

import pytest
from django.db import connection

from ambassadors.models import AmbassadorBalance, AmbassadorLedger, AmbassadorWithdrawal
from ambassadors.services import (
    AmbassadorError,
    attribute_referral,
    ensure_identity,
    request_withdrawal,
    try_validate_user,
)
from ambassadors.tests.test_ambassador_program import make_user, paid_ride


def _require_postgres():
    if connection.vendor != "postgresql":
        pytest.skip("PostgreSQL is required for ambassador concurrency checks")


@pytest.mark.django_db(transaction=True)
def test_concurrent_withdrawals_cannot_overdraw_promotional_balance():
    _require_postgres()
    import threading

    user = make_user()
    balance, _ = AmbassadorBalance.objects.get_or_create(user=user, category="rider")
    balance.rewards_available_mru = Decimal("1000.00")
    balance.save()
    errors = []
    created = []

    def worker(key):
        from django.db import close_old_connections

        close_old_connections()
        try:
            created.append(request_withdrawal(user, "masrvi", "22245000099", "1000.00", key))
        except AmbassadorError as exc:
            errors.append(exc.code)
        finally:
            connection.close()

    threads = [
        threading.Thread(target=worker, args=(f"race-{index}",))
        for index in range(2)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    balance.refresh_from_db()
    reserved = AmbassadorWithdrawal.objects.filter(user=user, status="pending").count()
    assert reserved == 1
    assert errors == ["insufficient"]
    assert len(created) == 1
    assert balance.rewards_available_mru == Decimal("0.00")


@pytest.mark.django_db(transaction=True)
def test_concurrent_validation_awards_points_once():
    _require_postgres()
    import threading

    referrer = make_user()
    code = ensure_identity(referrer).code
    referee = make_user()
    attribute_referral(referee, code, app_type="rider")
    paid_ride(referee)
    results = []

    def worker():
        from django.db import close_old_connections

        close_old_connections()
        try:
            results.append(try_validate_user(referee))
        finally:
            connection.close()

    threads = [threading.Thread(target=worker) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert AmbassadorLedger.objects.filter(idempotency_key__startswith="earn:").count() == 1
    balance = AmbassadorBalance.objects.get(user=referrer, category="rider")
    assert balance.points_available == 50
    assert balance.points_lifetime == 50


@pytest.mark.django_db(transaction=True)
def test_legacy_and_ambassador_rewards_cannot_both_pay():
    """One completed ride must not pay both programs for the same account."""
    _require_postgres()
    import threading

    from referrals.models import RideCredit, RiderReferral, RiderReferralCode
    from referrals.services.rider_referral_service import RiderReferralService

    referrer = make_user()
    referee = make_user()
    code = ensure_identity(referrer).code
    attribute_referral(referee, code, app_type="rider")
    legacy_code = RiderReferralCode.objects.get(rider=referrer)
    RiderReferral.objects.create(referral_code=legacy_code, referee=referee)
    ride = paid_ride(referee)
    errors = []

    def ambassador_side():
        from django.db import close_old_connections

        close_old_connections()
        try:
            try_validate_user(referee)
        except Exception as exc:  # surface a real failure instead of hiding it
            errors.append(f"ambassador:{exc}")
        finally:
            connection.close()

    def legacy_side():
        from django.db import close_old_connections

        close_old_connections()
        try:
            RiderReferralService().process_first_ride_credit(ride)
        except Exception as exc:
            errors.append(f"legacy:{exc}")
        finally:
            connection.close()

    threads = [
        threading.Thread(target=ambassador_side),
        threading.Thread(target=legacy_side),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert errors == []
    ambassador_paid = AmbassadorLedger.objects.filter(idempotency_key__startswith="earn:").count()
    legacy_paid = RideCredit.objects.filter(
        referral__referee=referee, status__in=["active", "used"]
    ).count()
    assert ambassador_paid + (1 if legacy_paid else 0) == 1
