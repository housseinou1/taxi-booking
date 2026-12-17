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
runs = ["49192432749", "49192435017", "49192438102"]
opener = urllib.request.build_opener(DropAuthOnRedirect)
needles = (
    "BUILD",
    "FAILED",
    "FAILURE",
    "error",
    "Error",
    "keystore",
    "signed",
    "SHA256",
    "META-INF",
    "password",
    "alias",
    "What went wrong",
    "Execution failed",
    "not signed",
    "fingerprint",
    "Certificate",
)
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
    print("LINES", len(lines))
    shown = 0
    for line in lines:
        low = line.lower()
        if "begin " in low or "keystore_base64" in low:
            continue
        text = line.split("Z ", 1)[-1]
        if "password" in low:
            print("[password line redacted]")
            shown += 1
            continue
        if any(needle.lower() in text.lower() for needle in needles):
            print(text[-420:])
            shown += 1
    print("SHOWN", shown)
    print("====")
