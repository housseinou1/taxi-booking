"""Keep the older referral-credit program from paying the same referral twice.

Historical RideCredit and DriverBonus rows are never modified here.
"""

from django.contrib.auth import get_user_model
from django.db import transaction


def legacy_reward_already_issued(user) -> bool:
    """True when the older program already created a credit or bonus for this account."""
    from referrals.models import DriverBonus, RideCredit

    if RideCredit.objects.filter(
        referral__referee=user,
        status__in=["active", "used", "withheld"],
    ).exists():
        return True
    return DriverBonus.objects.filter(
        referral__referee=user,
        status__in=["issued", "withheld", "released"],
    ).exists()


def ambassador_reward_already_issued(user) -> bool:
    from ambassadors.models import AmbassadorReferral

    return AmbassadorReferral.objects.filter(referee=user, status="validated").exists()


def lock_user(user):
    """Serialize ambassador and legacy award decisions for one account."""
    get_user_model().objects.select_for_update().get(pk=user.pk)


@transaction.atomic
def legacy_should_withhold(user) -> bool:
    lock_user(user)
    return ambassador_reward_already_issued(user)
