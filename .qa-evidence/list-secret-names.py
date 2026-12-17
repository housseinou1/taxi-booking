import json
import subprocess
import urllib.request

proc = subprocess.run(
    ["git", "credential", "fill"],
    input="protocol=https\nhost=github.com\n\n",
    text=True,
    capture_output=True,
)
token = next(line.split("=", 1)[1] for line in proc.stdout.splitlines() if line.startswith("password="))
req = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/secrets?per_page=100",
    headers={
        "Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json",
        "User-Agent": "yala-release",
    },
)
with urllib.request.urlopen(req, timeout=30) as response:
    data = json.loads(response.read().decode())
for item in data.get("secrets", []):
    print(item.get("name"))
