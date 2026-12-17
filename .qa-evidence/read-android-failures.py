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


class DropAuthOnRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return urllib.request.Request(newurl, method="GET")


headers = {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "User-Agent": "yala-release",
}
runs = ["49140645750", "49140647791", "49140649658"]
opener = urllib.request.build_opener(DropAuthOnRedirect)
for run_id in runs:
    req = urllib.request.Request(
        f"https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/{run_id}/jobs",
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        jobs = json.loads(response.read().decode())["jobs"]
    print("RUN", run_id)
    for job in jobs:
        print(" JOB", job.get("name"), job.get("conclusion"))
        for step in job.get("steps", []):
            if step.get("conclusion") in {"failure", "cancelled"}:
                print("  STEP", step.get("number"), step.get("name"))
        if job.get("conclusion") != "failure":
            continue
        log_req = urllib.request.Request(
            f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job['id']}/logs",
            headers=headers,
        )
        with opener.open(log_req, timeout=90) as response:
            lines = response.read().decode("utf-8", "replace").splitlines()
        needles = (
            "What went wrong",
            "Execution failed",
            "BUILD FAILED",
            "mismatch",
            "Certificate",
            "SHA256",
            "filename",
            "keystore",
            "GradleException",
            "must use the original",
            "error:",
            "##[error]",
        )
        shown = 0
        for index, line in enumerate(lines):
            low = line.lower()
            if "password" in low or "begin " in low or "keystore_base64" in low:
                continue
            if any(mark in line for mark in needles):
                for extra in lines[index:index + 6]:
                    if "password" in extra.lower():
                        print("[redacted]")
                    else:
                        print(extra[-420:])
                print("---")
                shown += 1
                if shown >= 8:
                    break
