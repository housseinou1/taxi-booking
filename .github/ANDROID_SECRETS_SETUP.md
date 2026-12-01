# Android CI – GitHub Secrets Setup Guide (Rider)

All secrets go to: **GitHub → housseinou1/taxi-booking → Settings → Secrets and variables → Actions → New repository secret**

Direct URL: https://github.com/housseinou1/taxi-booking/settings/secrets/actions

---

## The four required secrets (Yala Rider)

| Secret name | Value | Where to get it |
|---|---|---|
| `YALA_ANDROID_KEYSTORE_BASE64` | Base64 of `yala-release.keystore` | Ready-made single-line file: `signing/yala-rider-keystore-base64.txt` (gitignored). Or regenerate: `base64 -w 0 yala-release.keystore` |
| `YALA_ANDROID_STORE_PASSWORD` | Keystore store password | `rider-app/android/rider-signing.properties` → `YALA_ANDROID_STORE_PASSWORD` (also `signing/credentials.env` → `YALA_RIDER_STORE_PASSWORD`) |
| `YALA_ANDROID_KEY_ALIAS` | `yala-key` | Fixed alias — do not change |
| `YALA_ANDROID_KEY_PASSWORD` | Key password | `rider-app/android/rider-signing.properties` → `YALA_ANDROID_KEY_PASSWORD` (also `signing/credentials.env` → `YALA_RIDER_KEY_PASSWORD`) |

**Do not** create a new keystore. `rider-app/android/app/build.gradle` hard-fails any
release build that does not use the original Play upload keystore
(`yala-release.keystore`, cert SHA-256 `2C:24:6D:5F:…:28:56:B1`, alias `yala-key`).

---

## Trigger a signed AAB build

```bash
git tag rider-android-v1.3.4
git push origin rider-android-v1.3.4
```

Or manually: GitHub → Actions → "Android – Yala Rider" → Run workflow.

The workflow (`android-rider-release.yml`) builds on `windows-latest`, decodes the
keystore to the enforced repo-root path, signs, verifies the SHA-256 fingerprint
against the known Play upload cert, and uploads `Yala-Rider-<tag>.aab` as an
artifact (30-day retention). It does **not** publish to Play — upload the AAB in
Play Console manually.
