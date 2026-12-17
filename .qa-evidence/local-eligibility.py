import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "taxi.settings")
os.environ["DJANGO_DEBUG"] = "True"

import django

django.setup()

from django.contrib.auth import get_user_model

from taxi.drivers.models import DriverProfile

User = get_user_model()
print("USERS", User.objects.count())
print("DRIVER_PROFILES", DriverProfile.objects.count())

for email in ("driver001@pilot.yala.test", "rider001@pilot.yala.test"):
    user = User.objects.filter(email=email).first()
    if user is None:
        print(email, "MISSING")
        continue
    profile = DriverProfile.objects.filter(user=user).first()
    print(
        email,
        "type",
        user.user_type,
        "active",
        user.is_active,
        "phone_verified",
        bool(getattr(user, "phone_verified_at", None)),
        "rider_status",
        getattr(user, "rider_status", ""),
    )
    if profile is not None:
        print(
            "profile",
            profile.status,
            "available",
            profile.is_available,
            "terms",
            bool(profile.driver_terms_accepted),
            "version",
            profile.driver_terms_version or "",
            "driver_sig",
            bool(profile.driver_signature_image),
            "courier_sig",
            bool(profile.signature_image),
            "suspended",
            bool(profile.suspension_active),
        )

approved = DriverProfile.objects.filter(status="approved").count()
print("APPROVED_PROFILES", approved)
print("WITH_DRIVER_TERMS", DriverProfile.objects.filter(driver_terms_accepted=True).count())
courier = User.objects.filter(email="courier001@pilot.yala.test").first()
print("COURIER001", "present" if courier else "absent", "joined", getattr(courier, "date_joined", None))
print("USER_COUNT", User.objects.count())
