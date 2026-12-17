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
payload = {"ref": "release/website-three-apps", "inputs": {"action": "submit"}}
call = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/workflows/ios-app-store-submit.yml/dispatches",
    data=json.dumps(payload).encode(),
    headers=headers,
    method="POST",
)
try:
    with urllib.request.urlopen(call, timeout=30) as response:
        print("dispatch", response.status)
except urllib.error.HTTPError as error:
    print("dispatch", error.code, error.read().decode("utf-8", "replace")[:300])
