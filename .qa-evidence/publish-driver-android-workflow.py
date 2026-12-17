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
token = ""
for line in proc.stdout.splitlines():
    if line.startswith("password="):
        token = line.split("=", 1)[1]
if not token:
    raise SystemExit("AUTH=missing")

content = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.github\workflows\android-driver-release.yml").read_bytes()
body = {
    "message": "Add the YALA Driver Android release workflow.\n\nDriver signed bundles need the same Actions path Rider and Delivery already use.",
    "content": base64.b64encode(content).decode(),
    "branch": "main",
}
req = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/contents/.github/workflows/android-driver-release.yml",
    data=json.dumps(body).encode(),
    headers={
        "Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json",
        "User-Agent": "yala-release",
        "Content-Type": "application/json",
    },
    method="PUT",
)
try:
    with urllib.request.urlopen(req, timeout=30) as response:
        data = json.loads(response.read().decode())
        commit = data.get("commit", {}).get("sha", "")
        print("CREATED", response.status, commit[:12])
except urllib.error.HTTPError as error:
    print("FAILED", error.code, error.read().decode("utf-8", "replace")[:400])
