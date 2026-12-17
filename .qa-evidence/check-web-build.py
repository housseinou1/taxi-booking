from pathlib import Path

cands = [
    Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\web-release-build\static\js"),
    Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\frontend\web-release-build\static\js"),
    Path(r"c:\Users\Housseinou\Projects\Django\taxi-booking\frontend\build\static\js"),
]
needles = [
    'REACT_APP_TYPE:"web"',
    'REACT_APP_TYPE:"admin"',
    'REACT_APP_TYPE:"delivery"',
    "GO ONLINE",
    "BCI Pay",
    "BMC Pay",
    "Provider Token",
    "bci_pay",
]
for folder in cands:
    print("DIR", folder, folder.exists())
    if not folder.exists():
        continue
    for path in folder.glob("main.*.js"):
        text = path.read_text(encoding="utf-8", errors="replace")
        print("FILE", path, "bytes", path.stat().st_size)
        for needle in needles:
            print(" ", needle, needle in text)
