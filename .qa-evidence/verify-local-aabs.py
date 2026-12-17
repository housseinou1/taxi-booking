import subprocess
import zipfile
from pathlib import Path

root = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking")
files = [
    root / "release" / "store-builds" / "YalaRider-v1.4.3-b44.aab",
    root / "release" / "store-builds" / "YalaDriver-v1.4.2-b58.aab",
    root / "release" / "store-builds" / "YalaDelivery-v1.1.8-b18.aab",
]
keytool = r"C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot\bin\keytool.exe"
out_dir = root / ".qa-evidence" / "aab-certs"
out_dir.mkdir(parents=True, exist_ok=True)
needles = [b"GO ONLINE", b"GO OFFLINE", b"BCI Pay", b"BMC Pay", b"Provider Token", b"bci_pay"]
for path in files:
    print("FILE", path.name, path.stat().st_size, path.stat().st_mtime)
    with zipfile.ZipFile(path) as bundle:
        names = bundle.namelist()
        certs = [name for name in names if name.upper().startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC"))]
        print("CERTS", certs or "NONE")
        print("ENTRIES", len(names))
        js_hits = {needle.decode(): 0 for needle in needles}
        version_hits = []
        for name in names:
            if not name.endswith((".js", ".xml", ".json")):
                continue
            if "build.gradle" in name:
                continue
            data = bundle.read(name)
            for needle in needles:
                if needle in data:
                    js_hits[needle.decode()] += 1
            if b"versionName" in data or b"versionCode" in data:
                version_hits.append(name)
        print("STRINGS", js_hits)
        if certs:
            cert_path = out_dir / (path.stem + ".rsa")
            cert_path.write_bytes(bundle.read(certs[0]))
            result = subprocess.run([keytool, "-printcert", "-file", str(cert_path)], capture_output=True, text=True)
            for line in result.stdout.splitlines():
                if "Owner:" in line or "SHA256:" in line or "SHA1:" in line:
                    print(line.strip())
            if result.returncode != 0:
                print("keytool", result.returncode, result.stderr[-200:])
    print("====")
