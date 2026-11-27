# YALA Rider iOS — Release Runbook (v1.0 preparation)

**Policy:** no TestFlight upload and no App Store submission until separate written authorization.
The workflow defaults `upload_testflight` to **false**.

## 1. Source snapshot rules

- Build only from a **committed, clean checkout**. The workflow fails if `git status --porcelain` is non-empty.
- Release branch: `release/ios-rider-1.0-clean` (clean branch from origin; pushed to GitHub).
- Baseline: Android Rider **v37 (1.3.3)** behaviour + the verified cancellation notification fix.
- Excluded from this branch: uncommitted registration/OTP changes, city-list changes, website/SEO edits,
  legal-copy edits, backend changes, Android version changes, Driver/Delivery/Admin changes.
- The Academy repair is limited to `frontend/src/academy/` (public pages + a new public API module).
  No Admin API or Admin component was modified.

## 2. Versioning

| Field | Source |
|---|---|
| `CFBundleShortVersionString` (`MARKETING_VERSION`) | Tag `rider-v1.0` / `ios-rider-v1.0` or manual input `1.0` |
| `CFBundleVersion` (`CURRENT_PROJECT_VERSION`) | `github.run_number` (monotonic per workflow) |

The workflow rejects non-numeric tag names instead of writing `rider-v1.0.0` into the bundle.
Recommended tag for iOS 1.0:

```bash
git tag rider-v1.0
```

## 3. Signing configuration (manual, App Store)

Required repository secrets:

| Secret | Value / note |
|---|---|
| `APPLE_TEAM_ID` | `9W9SYFZ94S` (workflow fails if different) |
| `IOS_DISTRIBUTION_CERT_BASE64` | Base64 `.p12` Apple Distribution certificate |
| `IOS_DISTRIBUTION_CERT_PASSWORD` | `.p12` password |
| `IOS_KEYCHAIN_PASSWORD` | Temporary CI keychain password |
| `IOS_RIDER_PROVISIONING_PROFILE_BASE64` | App Store profile for `com.yala.rider.mr` |
| `IOS_RIDER_PROFILE_NAME` | Exact profile name; must match the installed profile |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY_BASE64` | Only needed for an authorized upload |

Manual Apple Developer actions (not performed by this branch):

1. Enable **Push Notifications** on App ID `com.yala.rider.mr`.
2. Create/regenerate the App Store provisioning profile so it contains
   `aps-environment = production`.
3. Download the profile and store it in `IOS_RIDER_PROVISIONING_PROFILE_BASE64`.
4. Keep all credentials out of Git, tickets, screenshots and CI logs.

The workflow validates the profile name and push entitlement **before** archiving, and verifies the
signed app’s `aps-environment` **after** archiving.

## 4. Build flow (CI: macOS 26 / Xcode 26)

```text
checkout (clean) -> Xcode >= 26 check
-> npm ci (rider-app) -> npm ci (frontend) -> bash scripts/build-web.sh
-> npx cap sync ios -> pod install -> signing import/profile checks
-> xcodebuild archive (Release, manual signing, APS_ENVIRONMENT=production)
-> verify bundle id/version/build/encryption/privacy manifest/entitlement
-> xcodebuild -exportArchive (app-store-connect)
-> upload IPA artifact (no upload unless authorized)
```

The portable `rider-app/scripts/build-web.sh` replaces the Windows-only
`npm run build` script on macOS. `frontend/npm ci` is required because the build
now starts from a clean checkout with no pre-existing `frontend/node_modules`.

Local macOS equivalent:

```bash
cd frontend && npm ci && cd ..
cd rider-app
npm ci
bash scripts/build-web.sh
npx cap sync ios
cd ios/App && pod install
cd ../..
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath /tmp/Rider.xcarchive \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="Apple Distribution" \
  DEVELOPMENT_TEAM=9W9SYFZ94S PROVISIONING_PROFILE_SPECIFIER="Yala Rider Distribution" \
  MARKETING_VERSION=1.0 CURRENT_PROJECT_VERSION=1 APS_ENVIRONMENT=production clean archive
```

## 5. Verification gates

- Web build: `Compiled successfully`, `index.html` stamped `window.__YALA_APP_TYPE__="rider"`.
- Cancellation suites: `useRideCancellationNotice.test.js` and
  `RiderCancellationNotification.test.js` pass.
- iOS archive checks (CI): bundle id, marketing version, build number,
  `ITSAppUsesNonExemptEncryption=false`, `PrivacyInfo.xcprivacy` present,
  `aps-environment=production`.
- No TestFlight upload unless the manual `upload_testflight` input is true.

## 6. Known tooling limitations

- An iOS archive cannot be produced on this Windows workstation; CI/macOS is required.
- Xcode 26’s `altool` has a known App Store Connect JWT regression. The upload steps remain gated off.
  Before the first authorized upload, validate with `altool --validate-app`; if JWT generation fails,
  use Transporter/iTMSTransporter (or fastlane with
  `FASTLANE_ITUNES_TRANSPORTER_USE_SHELL_SCRIPT=true`) instead. Do not re-enable `|| true`.
- `xcpretty` was removed from the pipeline to avoid an uninstalled dependency masking failures.

## 7. Rollback

- Cancel the workflow run; no upload occurs by default.
- If an authorized TestFlight build is bad, expire the build in App Store Connect and rebuild from the
  previous commit/tag. Android v37 remains unaffected.
- Do not force-push or rewrite the release branch; create a revert commit.
