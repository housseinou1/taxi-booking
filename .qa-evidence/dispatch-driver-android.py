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
body = {"ref": "release/website-three-apps"}
req = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/workflows/android-driver-release.yml/dispatches",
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
        print("android-driver-release.yml", response.status)
except urllib.error.HTTPError as error:
    print("FAILED", error.code, error.read().decode("utf-8", "replace")[:300])
