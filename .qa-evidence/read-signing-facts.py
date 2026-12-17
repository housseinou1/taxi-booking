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
runs = {
    "rider": "49192432749",
    "driver": "49192435017",
    "delivery": "49192438102",
}
for name, run_id in runs.items():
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
    with opener.open(log_req, timeout=120) as response:
        lines = response.read().decode("utf-8", "replace").splitlines()
    print("APP", name)
    for line in lines:
        text = line.split("Z ", 1)[-1]
        if "KEY_ALIAS:" in text or "STORE_PASSWORD:" in text or "KEY_PASSWORD:" in text:
            key = text.strip().split(":", 1)[0].strip()
            value = text.split(":", 1)[-1].strip()
            state = "empty" if value in ("", "***") and not value else ("masked" if value == "***" or set(value) <= {"*"} else "present-unmasked")
            if value == "":
                state = "empty"
            elif set(value) <= {"*"}:
                state = "masked-nonempty"
            else:
                state = "present"
            print(key, state)
        if "signReleaseBundle" in text or "Failed to read" in text or "incorrect" in text.lower() or "not signed" in text.lower():
            safe = re.sub(r"\*\*\*", "***", text)
            safe = re.sub(r"(?i)(password|keystore)[^\n]{0,80}", r"\1 [redacted]", safe)
            print(safe[-300:])
    print("====")
