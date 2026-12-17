import subprocess
import zipfile
from pathlib import Path

path = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\rider-app\android\app\build\outputs\bundle\release\app-release.aab")
keytool = r"C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot\bin\keytool.exe"
needles = [
    b"GO ONLINE",
    b"GO OFFLINE",
    b"BCI Pay",
    b"BMC Pay",
    b"Provider Token",
    b"bci_pay",
    b"Electronic recharge is not operational",
    b"Pending integration",
]
print("SIZE", path.stat().st_size)
with zipfile.ZipFile(path) as bundle:
    names = bundle.namelist()
    certs = [name for name in names if name.upper().startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC"))]
    print("CERTS", certs)
    hits = {needle.decode(): 0 for needle in needles}
    for name in names:
        if not name.endswith((".js", ".json", ".html")):
            continue
        data = bundle.read(name)
        for needle in needles:
            if needle in data:
                hits[needle.decode()] += 1
    print("STRINGS", hits)
    cert_path = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\aab-certs\rider-new.rsa")
    cert_path.write_bytes(bundle.read(certs[0]))
result = subprocess.run([keytool, "-printcert", "-file", str(cert_path)], capture_output=True, text=True)
for line in result.stdout.splitlines():
    if "SHA256:" in line or "Owner:" in line:
        print(line.strip())
