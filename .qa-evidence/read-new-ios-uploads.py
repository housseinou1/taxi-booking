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
runs = ["49208964638", "49208967129", "49208969511"]
for run_id in runs:
    req = urllib.request.Request(
        f"https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/{run_id}/jobs",
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        job = json.loads(response.read().decode())["jobs"][0]
    print("RUN", run_id, job["name"], job["conclusion"])
    log_req = urllib.request.Request(
        f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job['id']}/logs",
        headers=headers,
    )
    with opener.open(log_req, timeout=120) as response:
        lines = response.read().decode("utf-8", "replace").splitlines()
    for line in lines:
        text = line.split("Z ", 1)[-1]
        if "CURRENT_PROJECT_VERSION=" in text or text.strip() in {"1.4.5", "1.4.4", "1.0.6", "52", "32", "21"} or "No errors" in text:
            if "PlistBuddy" in text or text.startswith("echo"):
                continue
            print(text[-220:])
    print("====")
