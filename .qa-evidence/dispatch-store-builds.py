import json
import subprocess
import urllib.error
import urllib.request

proc = subprocess.run(
    ["git", "credential", "fill"],
    input="protocol=https\nhost=github.com\n\n",
    text=True,
    capture_output=True,
)
token = ""
for line in proc.stdout.splitlines():
    if line.startswith("password="):
        token = line.split("=", 1)[1]
if not token:
    raise SystemExit("AUTH=missing")

jobs = [
    ("ios-rider.yml", {"version": "1.4.3", "build_number": "50", "upload_testflight": True}),
    ("ios-driver.yml", {"version": "1.4.2", "build_number": "30", "upload_testflight": True}),
    ("ios-delivery.yml", {"version": "1.0.4", "build_number": "18", "upload_testflight": True}),
    ("android-rider-release.yml", {}),
    ("android-driver-release.yml", {}),
    ("android-delivery-release.yml", {"version": "1.1.8"}),
]
for name, inputs in jobs:
    body = {"ref": "release/website-three-apps"}
    if inputs:
        body["inputs"] = inputs
    req = urllib.request.Request(
        "https://api.github.com/repos/housseinou1/taxi-booking/actions/workflows/" + name + "/dispatches",
        data=json.dumps(body).encode(),
        headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.github+json",
            "User-Agent": "yala-release",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            print(name, response.status)
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:300]
        print(name, error.code, detail)
