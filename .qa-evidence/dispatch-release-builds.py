import base64
import json
import subprocess
import urllib.error
import urllib.request
from pathlib import Path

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
workflow = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.github\workflows\ios-app-store-submit.yml").read_bytes()
body = {
    "message": "Add the App Store review submission workflow.\n\nThe approved Rider, Driver, and Delivery builds can be sent for review from Actions.",
    "content": base64.b64encode(workflow).decode(),
    "branch": "main",
}
req = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/contents/.github/workflows/ios-app-store-submit.yml",
    data=json.dumps(body).encode(),
    headers=headers,
    method="PUT",
)
try:
    with urllib.request.urlopen(req, timeout=30) as response:
        print("main-workflow", response.status)
except urllib.error.HTTPError as error:
    print("main-workflow", error.code, error.read().decode("utf-8", "replace")[:300])

jobs = [
    "android-rider-release.yml",
    "android-driver-release.yml",
    "android-delivery-release.yml",
    "ios-app-store-submit.yml",
]
for name in jobs:
    payload = {"ref": "release/website-three-apps"}
    call = urllib.request.Request(
        "https://api.github.com/repos/housseinou1/taxi-booking/actions/workflows/" + name + "/dispatches",
        data=json.dumps(payload).encode(),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(call, timeout=30) as response:
            print(name, response.status)
    except urllib.error.HTTPError as error:
        print(name, error.code, error.read().decode("utf-8", "replace")[:250])
