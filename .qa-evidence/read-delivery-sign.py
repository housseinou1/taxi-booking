import json
import re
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
req = urllib.request.Request(
    "https://api.github.com/repos/housseinou1/taxi-booking/actions/runs/49140649658/jobs",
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

def scrub(text):
    text = re.sub(r"(?i)(password\s*[:=]\s*)\S+", r"\1[redacted]", text)
    text = re.sub(r"(?i)(storePassword|keyPassword)\s*[:=].*", r"\1=[redacted]", text)
    return text

for index, line in enumerate(lines):
    if "signReleaseBundle FAILED" in line or "FinalizeBundle" in line or "Failed to read" in line or "tampered" in line or "Unrecoverable" in line:
        for extra in lines[max(0, index - 2):index + 8]:
            print(scrub(extra.split("Z ", 1)[-1])[-500:])
        print("---")
