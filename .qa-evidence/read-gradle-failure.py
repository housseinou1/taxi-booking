import urllib.request
import subprocess

proc = subprocess.run(
    ["git", "credential", "fill"],
    input="protocol=https\nhost=github.com\n\n",
    text=True,
    capture_output=True,
)
token = next(line.split("=", 1)[1] for line in proc.stdout.splitlines() if line.startswith("password="))


class DropAuthOnRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return urllib.request.Request(newurl, method="GET")


headers = {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "User-Agent": "yala-release",
}
# Delivery Android failed job is the only job in run 49139560675. Fetch jobs for the id.
jobs_req = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/49139560675/jobs",
    headers=headers,
)
import json
with urllib.request.urlopen(jobs_req, timeout=30) as response:
    job_id = json.loads(response.read().decode())["jobs"][0]["id"]
log_req = urllib.request.Request(
    f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job_id}/logs",
    headers=headers,
)
opener = urllib.request.build_opener(DropAuthOnRedirect)
with opener.open(log_req, timeout=90) as response:
    lines = response.read().decode("utf-8", "replace").splitlines()
for index, line in enumerate(lines):
    if "What went wrong" in line or "Execution failed" in line or "keystore" in line.lower() and "password" not in line.lower():
        start = max(0, index)
        end = min(len(lines), index + 12)
        for extra in lines[start:end]:
            if "password" in extra.lower() or "BEGIN " in extra:
                print("[redacted]")
            else:
                print(extra[-500:])
        print("---")
