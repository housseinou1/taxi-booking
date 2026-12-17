import json
import subprocess
import urllib.request


class DropAuthOnRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return urllib.request.Request(newurl, method="GET")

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
}
runs = [
    "49139558051",
    "49139560675",
    "49139555822",
    "49139551130",
    "49139553222",
    "49140085872",
]
for run_id in runs:
    req = urllib.request.Request(
        f"https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/{run_id}/jobs",
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        data = json.loads(response.read().decode())
    print("RUN", run_id)
    for job in data.get("jobs", []):
        print(" JOB", job.get("name"), job.get("conclusion"))
        for step in job.get("steps", []):
            if step.get("conclusion") in {"failure", "cancelled"} or "TestFlight" in (step.get("name") or "") or "certificate" in (step.get("name") or "").lower():
                print("  STEP", step.get("number"), step.get("name"), step.get("conclusion"))
        if job.get("conclusion") == "failure":
            log_req = urllib.request.Request(
                f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job['id']}/logs",
                headers=headers,
            )
            opener = urllib.request.build_opener(DropAuthOnRedirect)
            with opener.open(log_req, timeout=60) as log_response:
                text = log_response.read().decode("utf-8", "replace")
            interesting = []
            for line in text.splitlines():
                low = line.lower()
                if any(secret in low for secret in ("password", "keystore_base64", "private key", "begin certificate", "authorization:")):
                    continue
                if any(mark in line for mark in ("error", "Error", "ERROR", "FAILURE", "throw", "mismatch", "What went wrong", "BUILD FAILED", "altool", "Could not", "A failure")):
                    interesting.append(line[-400:])
            print("  LOG")
            for line in interesting[-25:]:
                print("   ", line)
