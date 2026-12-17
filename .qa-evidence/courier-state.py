import os

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "taxi.settings")
os.environ["DJANGO_DEBUG"] = "True"

import django

django.setup()

from django.contrib.auth import get_user_model

from deliveries.courier_onboarding import build_courier_onboarding_state
from taxi.drivers.models import DriverDocument, DriverProfile

user = get_user_model().objects.get(email="courier001@pilot.yala.test")
profile = DriverProfile.objects.filter(user=user).first()
driver = get_user_model().objects.get(email="driver001@pilot.yala.test")
if user.city_id is None and driver.city_id:
    user.city_id = driver.city_id
    user.save(update_fields=["city"])
print(
    "FIELDS",
    "first",
    bool((user.first_name or "").strip()),
    "last",
    bool((user.last_name or "").strip()),
    "phone",
    bool((user.phone_number or "").strip()),
    "city",
    user.city_id,
)
print("STATUS", profile.status if profile else "missing")
print("DOCS", DriverDocument.objects.filter(driver=profile).count() if profile else 0)
print("SIG", bool(profile and profile.signature_image), "DRIVER_SIG", bool(profile and profile.driver_signature_image))
from deliveries.courier_onboarding import get_courier_approval_blockers

print("APPROVAL_BLOCKERS", get_courier_approval_blockers(profile))
state = build_courier_onboarding_state(user)
print("READY", state.get("ready"))
print("MESSAGE", str(state.get("message") or "")[:240])
from deliveries.models import DriverDeliverySettings

for settings in DriverDeliverySettings.objects.select_related("driver").order_by("id"):
    print(
        "SETTINGS",
        settings.driver.email if settings.driver.email.endswith("@pilot.yala.test") else "non-pilot",
        settings.courier_status,
        settings.delivery_vehicle_type,
        settings.delivery_mode_enabled,
        settings.is_suspended,
    )

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from deliveries.models import Delivery
from deliveries.walking import WALKING_DEFAULT_MAX_DISTANCE_KM, WALKING_DEFAULT_MAX_WEIGHT_KG
from payments.models import DriverPayoutMethod

print("WALKING_DEFAULTS", WALKING_DEFAULT_MAX_DISTANCE_KM, WALKING_DEFAULT_MAX_WEIGHT_KG)
if not DriverPayoutMethod.objects.filter(driver=user).exists():
    DriverPayoutMethod.objects.create(
        driver=user,
        payout_type="bank_account",
        account_holder_name="Aminata Diallo",
        bank_name="LOCAL TEST",
        account_reference="TEST-LOCAL-ONLY",
        is_verified=False,
    )
    print("PAYOUT local test record created")

courier_client = APIClient()
courier_client.force_authenticate(user=user)
submitted = courier_client.post(
    "/deliveries/courier/profile-setup/submit/",
    {"terms_accepted": True},
    format="json",
)
print("SUBMIT", submitted.status_code, str(submitted.data.get("detail") or submitted.data.get("courier_status") or "")[:180])

ceo = get_user_model().objects.filter(email="ceo@pilot.yala.test").first()
print("CEO_CAN_REVIEW", bool(ceo and (ceo.is_staff or ceo.is_superuser)))
if ceo and (ceo.is_staff or ceo.is_superuser):
    reviewer = APIClient()
    reviewer.force_authenticate(user=ceo)
    approved = reviewer.post(f"/admin/approvals/couriers/{user.id}/approve/", {}, format="json")
    print("APPROVE", approved.status_code, str(approved.data.get("detail") or "")[:180])

user.refresh_from_db()
print("READY_AFTER", build_courier_onboarding_state(user).get("ready"), build_courier_onboarding_state(user).get("message", "")[:180])

rider = get_user_model().objects.get(email="rider001@pilot.yala.test")
rider_client = APIClient()
rider_client.force_authenticate(user=rider)
terms = rider_client.post(
    "/deliveries/customer/terms/",
    {"delivery_terms_accepted": True, "privacy_policy_accepted": True},
    format="json",
)
print("RIDER_TERMS", terms.status_code, str(terms.data.get("detail") or "accepted")[:120])
online = courier_client.patch(
    "/deliveries/driver/mode/",
    {"delivery_mode_enabled": True, "delivery_vehicle_type": "motorcycle"},
    format="json",
)
print("COURIER_ONLINE", online.status_code, online.data.get("delivery_mode_enabled") if isinstance(online.data, dict) else str(online.data)[:180])

created = rider_client.post(
    "/deliveries/request/",
    {
        "pickup": "Tevragh Zeina",
        "destination": "Ksar",
        "pickup_lat": 18.086,
        "pickup_lng": -15.973,
        "destination_lat": 18.095,
        "destination_lng": -15.955,
        "recipient_name": "Local Test",
        "recipient_phone": "22334455",
        "package_type": "document",
        "courier_type_required": "motorcycle",
        "package_description": "Local verification parcel",
        "distance_km": "4.1",
        "payment_method": "bankily",
    },
    format="json",
)
print("DELIVERY_REQUEST", created.status_code, created.data.get("id") if created.status_code < 400 else str(created.data.get("detail") or created.data)[:180])
if created.status_code < 400:
    delivery_id = created.data["id"]
    pickup_pin = Delivery.objects.filter(id=delivery_id).values_list("pickup_pin", flat=True).first()
    recipient_code = created.data.get("recipient_code")
    for label, path, body in (
        ("DELIVERY_ACCEPT", f"/deliveries/{delivery_id}/accept/", {}),
        ("DELIVERY_ARRIVE", f"/deliveries/{delivery_id}/arrive/", {}),
        ("DELIVERY_PICKUP", f"/deliveries/{delivery_id}/pickup/", {"pickup_pin": pickup_pin}),
        ("DELIVERY_START", f"/deliveries/{delivery_id}/start/", {}),
    ):
        response = courier_client.post(path, body, format="json")
        print(label, response.status_code, response.data.get("status") if response.status_code < 400 else str(response.data.get("detail") or "")[:180])
    proof = SimpleUploadedFile("proof.png", PNG, content_type="image/png")
    completed = courier_client.post(
        f"/deliveries/{delivery_id}/confirm/",
        {"recipient_code": recipient_code or "", "proof_of_delivery": proof},
        format="multipart",
    )
    saved = Delivery.objects.filter(id=delivery_id).values("status", "fare", "platform_commission", "driver_earning", "payment_status").first()
    print("DELIVERY_COMPLETE", completed.status_code, saved["status"] if saved else str(completed.data)[:180], "payment", saved["payment_status"] if saved else "")
    if saved and saved["fare"]:
        fare = float(saved["fare"])
        print(
            "DELIVERY_MONEY",
            "fare",
            fare,
            "platform_fee",
            float(saved["platform_commission"] or 0),
            "earning",
            float(saved["driver_earning"] or 0),
            "earning_ratio",
            round(float(saved["driver_earning"] or 0) / fare, 4),
        )
offline = courier_client.patch("/deliveries/driver/mode/", {"delivery_mode_enabled": False}, format="json")
print("COURIER_OFFLINE", offline.status_code, offline.data.get("delivery_mode_enabled") if isinstance(offline.data, dict) else str(offline.data)[:180])
