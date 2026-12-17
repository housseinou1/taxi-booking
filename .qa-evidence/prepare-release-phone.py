from pathlib import Path

src = Path(r"C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi\authapp\phone_views.py")
raw = src.read_text(encoding="utf-8")
kept = []
removed = 0
skip_blank = False
for line in raw.splitlines(keepends=True):
    if "rider_auto_approval" in line or "maybe_auto_approve_rider" in line:
        removed += 1
        skip_blank = True
        continue
    if skip_blank and line.strip() == "":
        skip_blank = False
        continue
    skip_blank = False
    kept.append(line)
text = "".join(kept)
if removed != 4 or "maybe_auto_approve" in text or "phone_otp_message" not in text:
    raise SystemExit(f"strip failed removed={removed}")
out = Path(r"C:\Users\Housseinou\Projects\Django\taxi-booking\.qa-evidence\phone_views.release.py")
out.write_text(text, encoding="utf-8", newline="\n")
print("STRIPPED", count)
