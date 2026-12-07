"""E2E waiting-fee verification against local daphne (device + API hybrid).

Creates a real dispatched ride, accepts/arrives/starts/completes it via the
real REST surface, backdates driver_arrived_at to simulate a >3 min wait, and
prints the resulting fee/fare/commission for verification.
"""
import json
import os
import sys
import urllib.request
from datetime import timedelta

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "taxi.settings")
import django

django.setup()

from django.utils import timezone
from taxi.rides.models import Ride

BASE = "http://localhost:8000"


def req(method, path, token=None, body=None):
    r = urllib.request.Request(
        BASE + path,
        method=method,
        headers={
            "Content-Type": "application/json",
            **({"Authorization": f"Bearer {token}"} if token else {}),
        },
        data=json.dumps(body).encode() if body is not None else None,
    )
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        raw = e.read() or b"{}"
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {"detail": raw.decode(errors="replace")[:200]}


def login(email, passwords):
    for pw in passwords:
        code, data = req("POST", "/auth/login/", body={"email": email, "password": pw})
        if code == 200 and data.get("access"):
            return data["access"]
    raise RuntimeError(f"login failed for {email}")


driver_tok = login(
    "driver001@pilot.yala.test", ["TestDriver2026!", "TestRider2026!", "TestPass2026!"]
)
rider_tok = login(
    "rider001@pilot.yala.test", ["TestRider2026!", "TestDriver2026!", "TestPass2026!"]
)
print("logged in: driver001 + rider001")

# Cancel any stale open rider requests so dispatch isn't blocked.
code, hist = req("GET", "/rides/history/", token=rider_tok)
for r in hist if isinstance(hist, list) else hist.get("results", []):
    if r.get("status") in ("requested", "assigned", "driver_arriving", "driver_arrived"):
        c, _ = req("POST", f"/rides/cancel/{r['id']}/", token=rider_tok, body={})
        print("cancelled stale ride", r["id"], c)

code, ride = req(
    "POST",
    "/rides/request/",
    token=rider_tok,
    body={
        "pickup": "Sebkha",
        "destination": "Toujounine",
        "pickup_lat": 18.0735,
        "pickup_lng": -15.9582,
        "destination_lat": 18.1500,
        "destination_lng": -15.8200,
        "distance_km": 8.5,
        "ride_type": "regular",
        "payment_method": "cash",
        "ride_terms_accepted": True,
        "privacy_accepted": True,
    },
)
print("request:", code, ride.get("id"), ride.get("status"), "fare:", ride.get("fare"), "pin:", ride.get("pickup_pin"))
ride_id = ride["id"]

# Driver accepts.
code, acc = req("POST", f"/rides/accept/{ride_id}/", token=driver_tok, body={})
print("accept:", code, acc.get("status", acc))

# Driver arrives (location already geo-fixed near pickup on the emulator).
code, arr = req("POST", f"/rides/arrived/{ride_id}/", token=driver_tok, body={"lat": 18.0735, "lng": -15.9582})
print("arrived:", code, arr.get("status", arr))

# Backdate arrival by ~5 minutes (same code path as a real 5-min wait).
r = Ride.objects.get(id=ride_id)
r.driver_arrived_at = timezone.now() - timedelta(minutes=5)
r.save(update_fields=["driver_arrived_at"])
pin = r.pickup_pin
print("backdated arrival 5min; pin:", pin)

code, ver = req("POST", f"/rides/verify-pin/{ride_id}/", token=driver_tok, body={"pickup_pin": pin})
print("verify-pin:", code, ver.get("status", ver))

code, started = req("POST", f"/rides/start/{ride_id}/", token=driver_tok, body={})
print("start:", code, "status:", started.get("status"),
      "| waiting_fee:", started.get("waiting_fee"),
      "| fare:", started.get("fare"),
      "| app_fee:", started.get("app_fee"),
      "| driver_earning:", started.get("driver_earning"))

# Duplicate-start guard: fee must not double.
code, again = req("POST", f"/rides/start/{ride_id}/", token=driver_tok, body={})
r.refresh_from_db()
print("start-again:", code, "| waiting_fee still:", r.waiting_fee, "| fare still:", r.fare)

code, done = req("POST", f"/rides/complete/{ride_id}/", token=driver_tok, body={})
r.refresh_from_db()
print("complete:", code, "status:", r.status,
      "| total:", r.fare,
      "| waiting_fee:", r.waiting_fee,
      "| app_fee:", r.app_fee,
      "| driver_earning:", r.driver_earning)

code, ws = req("GET", f"/rides/{ride_id}/", token=rider_tok)
print("rider view waiting_status:", json.dumps(ws.get("waiting_status", {})))
print("DONE ride", ride_id)
