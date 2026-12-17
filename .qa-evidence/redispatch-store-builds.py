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
token = next(line.split("=", 1)[1] for line in proc.stdout.splitlines() if line.startswith("password="))
headers = {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "User-Agent": "yala-release",
    "Content-Type": "application/json",
}
cancel = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/49140085872/cancel",
    data=b"{}",
    headers=headers,
    method="POST",
)
try:
    with urllib.request.urlopen(cancel, timeout=30) as response:
        print("cancel-driver-android", response.status)
except urllib.error.HTTPError as error:
    print("cancel-driver-android", error.code, error.read().decode("utf-8", "replace")[:200])

jobs = [
    ("android-rider-release.yml", {}),
    ("android-driver-release.yml", {}),
    ("android-delivery-release.yml", {"version": "1.1.8"}),
    ("ios-delivery.yml", {"version": "1.0.4", "build_number": "19", "upload_testflight": True}),
]
for name, inputs in jobs:
    body = {"ref": "release/website-three-apps"}
    if inputs:
        body["inputs"] = inputs
    req = urllib.request.Request(
        "https://api.github.com/repos/housseinou1/taxi-booking/actions/workflows/" + name + "/dispatches",
        data=json.dumps(body).encode(),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            print(name, response.status)
    except urllib.error.HTTPError as error:
        print(name, error.code, error.read().decode("utf-8", "replace")[:250])
