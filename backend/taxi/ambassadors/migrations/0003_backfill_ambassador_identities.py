"""Give every existing account a permanent ambassador code.

Codes already stored are left unchanged. New codes avoid the older rider and
driver referral codes so one string cannot belong to both programs.
"""

import secrets

from django.db import migrations

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def backfill_identities(apps, schema_editor):
    User = apps.get_model("authapp", "User")
    Identity = apps.get_model("ambassadors", "AmbassadorIdentity")
    RiderCode = apps.get_model("referrals", "RiderReferralCode")
    DriverCode = apps.get_model("referrals", "DriverReferralCode")
    taken = {code.upper() for code in Identity.objects.values_list("code", flat=True)}
    taken.update(code.upper() for code in RiderCode.objects.values_list("code", flat=True))
    taken.update(code.upper() for code in DriverCode.objects.values_list("code", flat=True))
    existing_users = set(Identity.objects.values_list("user_id", flat=True))
    for user_id in User.objects.exclude(pk__in=existing_users).values_list("pk", flat=True):
        for _ in range(30):
            code = "".join(secrets.choice(ALPHABET) for _ in range(8))
            if code in taken:
                continue
            taken.add(code)
            Identity.objects.create(user_id=user_id, code=code)
            break


def noop_reverse(apps, schema_editor):
    """Do not delete codes on rollback. Existing identities must be preserved."""


class Migration(migrations.Migration):

    dependencies = [
        ("ambassadors", "0002_withdrawal_workflow_and_identity"),
        ("referrals", "0002_merchant_referrals_phase33"),
        ("authapp", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(backfill_identities, noop_reverse),
    ]
