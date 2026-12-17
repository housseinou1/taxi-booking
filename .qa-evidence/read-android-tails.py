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
        job = json.loads(response.read().decode())["jobs"][0]
    log_req = urllib.request.Request(
        f"https://api.github.com/repos/housseinou1/taxi-booking/actions/jobs/{job['id']}/logs",
        headers=headers,
    )
    with opener.open(log_req, timeout=90) as response:
        lines = response.read().decode("utf-8", "replace").splitlines()
    print("RUN", run_id, "LINES", len(lines))
    for line in lines[-60:]:
        low = line.lower()
        if "password" in low or "keystore_base64" in low or "begin " in low:
            print("[redacted]")
            continue
        # Drop the timestamp prefix for readability.
        text = line.split("Z ", 1)[-1]
        print(text[-360:])
    print("====")
