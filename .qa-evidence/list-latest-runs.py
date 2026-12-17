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
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/runs?per_page=8",
    headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json", "User-Agent": "yala-release"},
)
with urllib.request.urlopen(req, timeout=30) as response:
    for run in json.load(response)["workflow_runs"]:
        print(run["id"], run["name"], run["status"], run["conclusion"], run["head_sha"][:8], run["html_url"])
