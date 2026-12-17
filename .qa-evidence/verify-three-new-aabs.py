import shutil
import subprocess
import zipfile
from pathlib import Path

root = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking")
keytool = r"C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot\bin\keytool.exe"
dest_dir = root / "release" / "store-builds" / "2026-12-13-signed"
apps = [
    ("rider", root / "rider-app/android/app/build/outputs/bundle/release/app-release.aab", "YalaRider-1.4.4-vc46.aab", "com.yala.rider.mr", "1.4.4", "46", "2C246D5FF2FC21A18D439F7FA89347621FF5DE0ABE5046EABE6294246C2856B1"),
    ("driver", root / "driver-app/android/app/build/outputs/bundle/release/app-release.aab", "YalaDriver-1.4.3-vc60.aab", "com.yala.driver.mr", "1.4.3", "60", "2C246D5FF2FC21A18D439F7FA89347621FF5DE0ABE5046EABE6294246C2856B1"),
    ("delivery", root / "delivery-app/android/app/build/outputs/bundle/release/app-release.aab", "YalaDelivery-1.1.9-vc19.aab", "com.yala.delivery.mr", "1.1.9", "19", None),
]
needles = [b"GO ONLINE", b"GO OFFLINE", b"BCI Pay", b"BMC Pay", b"Provider Token", b"bci_pay", b"Pending integration", b"Electronic recharge is not operational"]
for label, src, filename, package, version_name, version_code, expected in apps:
    print("APP", label, src.stat().st_size)
    with zipfile.ZipFile(src) as bundle:
        binary = bundle.read("base/manifest/AndroidManifest.xml")
        certs = [name for name in bundle.namelist() if name.upper().startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC"))]
        hits = {needle.decode(): 0 for needle in needles}
        for name in bundle.namelist():
            if not name.endswith((".js", ".json", ".html")):
                continue
            data = bundle.read(name)
            for needle in needles:
                if needle in data:
                    hits[needle.decode()] += 1
        cert_path = root / ".qa-evidence" / "aab-certs" / f"{label}-new-release.rsa"
        cert_path.write_bytes(bundle.read(certs[0]))
    code_at = binary.find(b"versionCode")
    name_at = binary.find(b"versionName")
    print("VERSION_CODE", binary[code_at:code_at + 24])
    print("VERSION_NAME", binary[name_at:name_at + 28])
    print("PACKAGE", package.encode() in binary)
    print("STRINGS", hits)
    result = subprocess.run([keytool, "-printcert", "-file", str(cert_path)], capture_output=True, text=True)
    sha = ""
    for line in result.stdout.splitlines():
        if "SHA256:" in line:
            sha = line.split("SHA256:", 1)[1].strip().replace(":", "").upper()
            print(line.strip())
    if expected:
        print("CERT_MATCH", sha == expected)
    else:
        print("DELIVERY_SHA", sha)
    copied = dest_dir / filename
    shutil.copy2(src, copied)
    print("COPIED", copied.name, copied.stat().st_size)
    print("====")
