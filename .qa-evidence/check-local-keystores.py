import subprocess
from pathlib import Path

KEYTOOL = r"C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot\bin\keytool.exe"
ROOT = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking")


def load_props(path):
    props = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        props[key.strip()] = value.strip()
    return props


checks = [
    ("rider", ROOT / "rider-app" / "android" / "rider-signing.properties"),
    ("driver", ROOT / "driver-app" / "android" / "driver-signing.properties"),
    ("delivery", ROOT / "delivery-app" / "android" / "delivery-signing.properties"),
]
for label, prop_path in checks:
    props = load_props(prop_path)
    keystore = Path(props.get("YALA_ANDROID_KEYSTORE", ""))
    alias = props.get("YALA_ANDROID_KEY_ALIAS", "")
    store_pass = props.get("YALA_ANDROID_STORE_PASSWORD", "")
    print(label, "keystore", keystore.name, "exists", keystore.exists(), "alias", alias)
    if not keystore.exists() or not store_pass:
        print(label, "SKIP")
        continue
    result = subprocess.run(
        [KEYTOOL, "-list", "-keystore", str(keystore), "-storepass", store_pass, "-alias", alias],
        capture_output=True,
        text=True,
    )
    print(label, "keytool", result.returncode)
    for line in (result.stdout + result.stderr).splitlines():
        if "Alias name" in line or "SHA256" in line or "password" in line.lower() or "Exception" in line or "error" in line.lower():
            if "password" in line.lower() and "incorrect" not in line.lower() and "Exception" not in line:
                continue
            print(" ", line[:240])
