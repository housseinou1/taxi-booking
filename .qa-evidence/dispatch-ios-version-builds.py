import json
import subprocess
import urllib.error
import urllib.request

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
    "Content-Type": "application/json",
}
jobs = [
    ("ios-rider.yml", {"version": "1.4.4", "build_number": "51", "upload_testflight": True}),
    ("ios-driver.yml", {"version": "1.4.3", "build_number": "31", "upload_testflight": True}),
    ("ios-delivery.yml", {"version": "1.0.5", "build_number": "20", "upload_testflight": True}),
]
for name, inputs in jobs:
    payload = {"ref": "release/website-three-apps", "inputs": inputs}
    call = urllib.request.Request(
        "https://api.github.com/repos/housseinou1/taxi-booking/actions/workflows/" + name + "/dispatches",
        data=json.dumps(payload).encode(),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(call, timeout=30) as response:
            print(name, response.status)
    except urllib.error.HTTPError as error:
        print(name, error.code, error.read().decode("utf-8", "replace")[:250])
