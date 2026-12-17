import subprocess
import zipfile
from pathlib import Path

root = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking")
files = {
    "driver": root / "driver-app" / "android" / "app" / "build" / "outputs" / "bundle" / "release" / "app-release.aab",
    "delivery": root / "delivery-app" / "android" / "app" / "build" / "outputs" / "bundle" / "release" / "app-release.aab",
}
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
expected = {
    "driver": "2C246D5FF2FC21A18D439F7FA89347621FF5DE0ABE5046EABE6294246C2856B1",
}
out_dir = root / ".qa-evidence" / "aab-certs"
for label, path in files.items():
    print("FILE", label, path.stat().st_size)
    with zipfile.ZipFile(path) as bundle:
        certs = [name for name in bundle.namelist() if name.upper().startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC"))]
        print("CERTS", certs or "NONE")
        hits = {needle.decode(): 0 for needle in needles}
        for name in bundle.namelist():
            if not name.endswith((".js", ".json", ".html")):
                continue
            data = bundle.read(name)
            for needle in needles:
                if needle in data:
                    hits[needle.decode()] += 1
        print("STRINGS", hits)
        cert_path = out_dir / f"{label}-new.rsa"
        cert_path.write_bytes(bundle.read(certs[0]))
    result = subprocess.run([keytool, "-printcert", "-file", str(cert_path)], capture_output=True, text=True)
    sha = ""
    for line in result.stdout.splitlines():
        if "SHA256:" in line or "Owner:" in line:
            print(line.strip())
        if "SHA256:" in line:
            sha = line.split("SHA256:", 1)[1].strip().replace(":", "").upper()
    if label in expected:
        print("MATCH", sha == expected[label])
    print("====")
