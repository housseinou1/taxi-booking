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
opener = urllib.request.build_opener(DropAuthOnRedirect)
run_id = "49209919059"
req = urllib.request.Request(
    f"https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/{run_id}/jobs",
    headers=headers,
)
with urllib.request.urlopen(req, timeout=30) as response:
    job = json.loads(response.read().decode())["jobs"][0]
print("JOB", job["id"], job["conclusion"])
log_req = urllib.request.Request(
    f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job['id']}/logs",
    headers=headers,
)
with opener.open(log_req, timeout=90) as response:
    lines = response.read().decode("utf-8", "replace").splitlines()
print("LINES", len(lines))
for line in lines:
    low = line.lower()
    if any(word in low for word in ("password", "private key", "begin ", "bearer", "asc_")):
        print("[redacted]")
        continue
    text = line.split("Z ", 1)[-1]
    if any(word in text for word in ("APP", "RESULT", "BUILD", "VERSION", "ERROR", "Error", "error", "Traceback", "exit", "Apple", "submitted", "status", "detail")):
        print(text[-500:])
