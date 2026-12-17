import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "taxi.settings")
django.setup()

from django.contrib.auth import get_user_model
from taxi.drivers.models import DriverProfile

User = get_user_model()
profiles = DriverProfile.objects.select_related("user").all()
print(f"PROFILES {profiles.count()}")
for profile in profiles:
    user = profile.user
    email = user.email or ""
    if "pilot.yala.test" not in email and not email.endswith("@yala.test"):
        continue
    print(
        email,
        "status=" + str(profile.status),
        "driver_terms=" + str(bool(profile.driver_terms_accepted)),
        "driver_signature=" + str(bool(profile.driver_signature_image)),
        "courier_terms=" + str(bool(profile.terms_version)),
        "courier_signature=" + str(bool(profile.signature_image)),
        "phone_verified=" + str(bool(getattr(user, "phone_verified_at", None))),
    )
