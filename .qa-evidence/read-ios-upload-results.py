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
runs = ["49195797340", "49195799532", "49195802091"]
for run_id in runs:
    req = urllib.request.Request(
        f"https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/{run_id}/jobs",
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        jobs = json.loads(response.read().decode())["jobs"]
    print("RUN", run_id, [(job["name"], job["conclusion"]) for job in jobs])
    for job in jobs:
        log_req = urllib.request.Request(
            f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job['id']}/logs",
            headers=headers,
        )
        with opener.open(log_req, timeout=120) as response:
            lines = response.read().decode("utf-8", "replace").splitlines()
        for line in lines:
            text = line.split("Z ", 1)[-1]
            if any(token in text for token in ("CFBundle", "Upload", "No errors", "altool", "ERROR", "error:", "uploaded", "1.4.4", "1.4.3", "1.0.5", "build_number")):
                low = text.lower()
                if "password" in low or "private key" in low or "begin " in low or "profile" in low and "base64" in low:
                    continue
                if text.startswith("##[group]") or text.startswith("echo ") or "PlistBuddy -c" in text:
                    continue
                print(text[-240:])
    print("====")
