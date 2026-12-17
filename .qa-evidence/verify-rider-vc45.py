import subprocess
import zipfile
from pathlib import Path

root = Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking")
aab = root / "rider-app" / "android" / "app" / "build" / "outputs" / "bundle" / "release" / "app-release.aab"
keytool = r"C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot\bin\keytool.exe"
expected = "2C246D5FF2FC21A18D439F7FA89347621FF5DE0ABE5046EABE6294246C2856B1"
needles = [
    b"GO ONLINE",
    b"GO OFFLINE",
    b"BCI Pay",
    b"BMC Pay",
    b"Provider Token",
    b"bci_pay",
    b"Electronic recharge is not operational",
    b"Pending integration",
    b"REACT_APP_TYPE",
    b'"rider"',
]
print("AAB", aab.exists(), aab.stat().st_size if aab.exists() else 0)
manifests = list((root / "rider-app" / "android" / "app" / "build").rglob("AndroidManifest.xml"))
for manifest in manifests:
    text = manifest.read_text(encoding="utf-8", errors="replace")
    if "versionCode" in text or "versionName" in text:
        print("MANIFEST", manifest.relative_to(root))
        for token in ("versionCode", "versionName", "com.yala.rider.mr"):
            if token in text:
                print(" ", token, "present")
        # Print only the manifest opening tag attributes that contain version.
        start = text.find("<manifest")
        end = text.find(">", start)
        if start >= 0 and end > start:
            print(text[start:end + 1])
with zipfile.ZipFile(aab) as bundle:
    names = bundle.namelist()
    certs = [name for name in names if name.upper().startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC"))]
    print("CERTS", certs)
    hits = {needle.decode(): 0 for needle in needles}
    version_hits = []
    for name in names:
        data = bundle.read(name)
        if b"1.4.4" in data or b"1.4.3" in data:
            version_hits.append(name)
        if name.endswith((".js", ".json", ".html")):
            for needle in needles:
                if needle in data:
                    hits[needle.decode()] += 1
    print("STRINGS", hits)
    print("VERSION_FILES", version_hits[:12])
    cert_path = root / ".qa-evidence" / "aab-certs" / "rider-vc45.rsa"
    cert_path.parent.mkdir(parents=True, exist_ok=True)
    cert_path.write_bytes(bundle.read(certs[0]))
result = subprocess.run([keytool, "-printcert", "-file", str(cert_path)], capture_output=True, text=True)
sha = ""
for line in result.stdout.splitlines():
    if "SHA256:" in line or "Owner:" in line:
        print(line.strip())
    if "SHA256:" in line:
        sha = line.split("SHA256:", 1)[1].strip().replace(":", "").upper()
print("CERT_MATCH", sha == expected)
# Package id from the binary manifest inside the bundle.
with zipfile.ZipFile(aab) as bundle:
    binary = bundle.read("base/manifest/AndroidManifest.xml")
print("PACKAGE", b"com.yala.rider.mr" in binary)
print("VERSION_NAME_IN_MANIFEST", b"1.4.4" in binary)
print("OLD_VERSION_NAME_IN_MANIFEST", b"1.4.3" in binary)
