# YALA Rider iOS — Apple Signing Setup (instructions only)

**App:** Yala Rider · Bundle ID `com.yala.rider.mr` · Team ID `9W9SYFZ94S` · App ID `6840065640`
**Policy:** never place private keys, `.p12`, `.p8`, passwords or base64 blobs in Git, chat, tickets,
screenshots or documentation. Store them only in the GitHub Actions secret store and a password manager.

## 1. Prerequisites

- Apple Developer Program membership with Account Holder/Admin access.
- App ID `com.yala.rider.mr` exists in Certificates, IDs & Profiles.
- **Push Notifications capability enabled** on that App ID.
- App Store Connect app record `6840065640` exists (primary language French).
- A macOS machine with Keychain Access (certificate creation) or access to the Developer portal.

## 2. Apple Distribution certificate

1. On macOS: Keychain Access → Certificate Assistant → **Request a Certificate From a Certificate
   Authority** → save the CSR to disk.
2. developer.apple.com → Certificates, IDs & Profiles → **Certificates** → **+** →
   **Apple Distribution** → upload the CSR.
3. Download the `.cer`, double-click to install it in the login keychain.
4. In Keychain Access, export the certificate **with its private key** as a password-protected `.p12`.
5. Store the `.p12` password in the company password manager — never in this repository.
6. Base64-encode the `.p12` locally (macOS):
   ```bash
   base64 -i distribution.p12 | pbcopy
   ```
   Windows PowerShell alternative:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\secure\distribution.p12")) | Set-Clipboard
   ```
7. Add the result to GitHub secret **`IOS_DISTRIBUTION_CERT_BASE64`** and the password to
   **`IOS_DISTRIBUTION_CERT_PASSWORD`**.
8. Delete temporary files and clear the clipboard after upload.

## 3. App Store provisioning profile

1. Confirm the App ID has **Push Notifications** enabled before creating the profile.
2. developer.apple.com → **Profiles** → **+** → **App Store** (Distribution).
3. Select App ID `com.yala.rider.mr`, select the Apple Distribution certificate above.
4. Name it clearly (example: `Yala Rider App Store`) and download the `.mobileprovision`.
5. Verify the profile contains the production push entitlement:
   ```bash
   security cms -D -i Yala_Rider_App_Store.mobileprovision > profile.plist
   /usr/libexec/PlistBuddy -c 'Print :Entitlements:aps-environment' profile.plist
   # must print: production
   ```
6. Base64-encode the profile:
   ```bash
   base64 -i Yala_Rider_App_Store.mobileprovision | pbcopy
   ```
7. Add it to **`IOS_RIDER_PROVISIONING_PROFILE_BASE64`** and its **exact name** to
   **`IOS_RIDER_PROFILE_NAME`** (the CI compares the installed profile name with this value).

## 4. App Store Connect API key (uploads only)

1. App Store Connect → **Users and Access** → **Integrations** → **App Store Connect API** →
   **Team Keys** → **+**.
2. Name the key, choose **App Manager** role (minimum needed for TestFlight upload).
3. Download the `.p8` file **once**; record the **Key ID** and **Issuer ID**.
4. Base64-encode the `.p8`:
   ```bash
   base64 -i AuthKey_XXXXXXXXXX.p8 | pbcopy
   ```
5. Add:
   - `ASC_KEY_ID` = Key ID
   - `ASC_ISSUER_ID` = Issuer ID
   - `ASC_PRIVATE_KEY_BASE64` = base64 of the `.p8`
6. Store the `.p8` in the password manager/secret vault; never re-download it from Apple.

## 5. The nine GitHub Actions secrets

Repository → Settings → Secrets and variables → Actions → **New repository secret**.

| # | Secret | Source | Notes |
|---|---|---|---|
| 1 | `APPLE_TEAM_ID` | Apple Developer → Membership | Must be `9W9SYFZ94S`; CI fails otherwise |
| 2 | `IOS_DISTRIBUTION_CERT_BASE64` | Exported `.p12` | Base64, no line breaks |
| 3 | `IOS_DISTRIBUTION_CERT_PASSWORD` | `.p12` export password | Password manager only |
| 4 | `IOS_KEYCHAIN_PASSWORD` | Generated random value | Temporary CI keychain only |
| 5 | `IOS_RIDER_PROVISIONING_PROFILE_BASE64` | `.mobileprovision` | Base64 |
| 6 | `IOS_RIDER_PROFILE_NAME` | Profile name | Exact match required |
| 7 | `ASC_KEY_ID` | App Store Connect API key | App Manager role |
| 8 | `ASC_ISSUER_ID` | App Store Connect API key | Team issuer UUID |
| 9 | `ASC_PRIVATE_KEY_BASE64` | `.p8` file | Base64; never commit |

Add secrets without exposing values in shell history where possible (for example
`gh secret set NAME < secret-file.txt`, then delete the file). Never pass a private key as a
command-line argument that is logged.

## 6. Verification without an upload

After the secrets are configured, run the workflow manually with
**`upload_testflight = false`**. The workflow will:

1. Select Xcode 26+ and fail if unavailable.
2. Verify `APPLE_TEAM_ID` equals `9W9SYFZ94S`.
3. Validate the profile name and `aps-environment=production`.
4. Archive with manual App Store signing and `APS_ENVIRONMENT=production`.
5. Verify bundle ID, version, build number, `ITSAppUsesNonExemptEncryption=false`,
   `PrivacyInfo.xcprivacy` and the signed `aps-environment`.
6. Export the IPA and upload it only as a build artifact.

No TestFlight or App Store upload occurs unless `upload_testflight=true` is explicitly selected.

## 7. Security rules

- Never paste a `.p12`, `.p8`, password or base64 secret into chat, email, tickets or source.
- Keep the repository private; require 2FA and least-privilege access.
- Rotate the distribution certificate and profile before expiry; revoke compromised keys immediately.
- Enable GitHub secret scanning and push protection.
- The CI must never print secrets; the workflow only checks for their presence and validates metadata.
- Do not reuse the Android keystore or any YALA Driver/Delivery credential.
