# YALA Rider iOS 1.0 — Release Manifest & Proposed Commits

**Prepared:** 2026-11-27
**Base:** `584064b3` (`release/rider-ios-1.0`)
**Isolated branch:** `release/ios-rider-1.0-prep`
**Status:** prepared locally, **not pushed**, no signing build, no upload.

## 1. Proposed commits

| Commit | Subject | Content | State |
|---|---|---|---|
| A | `0f966769` — `feat(ios): v1.0 release prep - clean build, v37 cancellation fix, Xcode 26 CI, APNs plan` | 22 files: workflow, iOS config, v37 cancellation fix, repository-integrity repairs, APNs/compliance/runbook docs | Local only |
| B | `docs(ios): Apple signing setup and release manifest` | `release/ios/APPLE_SIGNING_SETUP.md`, `release/ios/RELEASE_MANIFEST.md` | Local only (this commit) |

**Push policy:** do **not** push either commit until the CEO approves. The branch is
**2 commits ahead of `584064b3`** after commit B and **39 commits ahead of the old origin branch**
(37 inherited local commits + `584064b3` + A + B). Pushing publishes the inherited history too.

## 2. Minimum source set for Android Rider v37 parity

The verified v37 build was isolated from `git archive HEAD` (`cad2b029`) plus exactly these rider
files (see `release/YALA_RIDER_v37_CANCELLATION_FIX_BUILD_2026-11-23.md`):

- `frontend/src/rider/hooks/useRideCancellationNotice.js`
- `frontend/src/rider/components/RiderHome.js` (cancellation wiring only)
- `frontend/src/rider/hooks/useRideCancellationNotice.test.js`
- `frontend/src/rider/components/RiderCancellationNotification.test.js`

This branch preserves those files and adds only the minimum missing dependencies needed for a clean
checkout:

- `frontend/src/academy/` public verification pages and assets
- `frontend/src/academy/publicCertificateApi.js` (public, unauthenticated verification; no Admin dependency)
- `frontend/src/driver/driverCityGuidance.js` (untracked missing module, copied unchanged)
- `frontend/src/admin/employees/employeesApi.js` (four additive certificate API exports required by
  the already-committed `EmployeeRecognitionCenter`; no dashboard logic changed)

## 3. Explicitly excluded changes

- Registration/OTP changes in `frontend/src/auth/Register.js`
- City-list/display changes in `RiderProfileEditPage.js`, `SavedPlaces.js`, `RiderDashboardNew.js`,
  `mauritaniaWilayaCities.js`
- Website/SEO/legal-copy changes
- All 80 modified backend files and any backend deployment
- Android `versionCode`/`versionName`, published AAB, Driver/Delivery/Admin components, payments,
  commissions and wallet configuration

## 4. Workflow and iOS configuration changes (commit A)

**Workflow corrections (`.github/workflows/ios-rider.yml`)**

- Clean-tree guard: a release build must come from a committed snapshot.
- `runs-on: macos-26`, Xcode `latest-stable`, hard failure if Xcode major < 26; iOS SDK printed.
- Added `frontend/npm ci` and uses portable `rider-app/scripts/build-web.sh`
  (the Windows-only `npm run build` script is no longer used in CI).
- Version parser: `rider-v1.0` → `1.0`, `rider-v1.0.0` → `1.0.0`, `ios-rider-v1.0` → `1.0`;
  non-numeric tags such as `rider-v1.2.3-rc1` are rejected. Build number = `github.run_number`.
- `APPLE_TEAM_ID` must equal `9W9SYFZ94S`; profile name and profile
  `aps-environment=production` are validated before archiving.
- Archive verification: bundle ID, marketing version, build number,
  `ITSAppUsesNonExemptEncryption=false`, `PrivacyInfo.xcprivacy`, signed `aps-environment=production`.
- TestFlight validation/upload only on manual runs with `upload_testflight=true`; `|| true` removed.
- `xcpretty` dependency removed so failures are not masked.

**iOS configuration**

- `rider-app/ios/App/App.xcodeproj/project.pbxproj` — Push capability metadata,
  `APS_ENVIRONMENT` Debug/Release, `CODE_SIGN_ENTITLEMENTS`.
- `rider-app/ios/App/App/App.entitlements` — `aps-environment = $(APS_ENVIRONMENT)`.
- `rider-app/ios/App/App/Info.plist` — `CFBundleLocalizations = [en, fr, ar]`
  (encryption key and privacy manifest were already present at base `075da96b`).
- `rider-app/ios/ExportOptions.plist` — `app-store-connect`.

## 5. Clean build verification (commit A)

| Check | Result |
|---|---|
| Portable pipeline (`frontend npm ci` + `build-web.sh` build/copy/stamp) | **PASS** — `Compiled successfully` |
| Bundle | `main.8ffe3be3.js` · 3,318,055 bytes |
| Rider stamp | `window.__YALA_APP_TYPE__="rider"` |
| Cancellation marker | `active-ride` fallback key present |
| Cancellation tests | **9/9 PASS** (2 suites) |
| Workflow YAML | 25 steps, `runs-on: macos-26` |
| Info.plist / entitlements / privacy manifest / ExportOptions | Parsed successfully; expected values present |
| pbxproj | Braces balanced; `APS_ENVIRONMENT` and Push capability present |

**Not executed:** Xcode archive/export. Windows workstation; macOS 26 CI must perform it. No IPA,
TestFlight upload or App Store submission was made.

## 6. Apple signing requirements

Nine GitHub Actions secrets are required; values must never enter Git or chat. See
`APPLE_SIGNING_SETUP.md` for creation steps.

`APPLE_TEAM_ID`, `IOS_DISTRIBUTION_CERT_BASE64`, `IOS_DISTRIBUTION_CERT_PASSWORD`,
`IOS_KEYCHAIN_PASSWORD`, `IOS_RIDER_PROVISIONING_PROFILE_BASE64`, `IOS_RIDER_PROFILE_NAME`,
`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY_BASE64`.

## 7. Remaining blockers

1. APNs server delivery (backend intentionally unchanged; plan only).
2. App ID Push capability + App Store profile with `aps-environment=production`.
3. CEO approval to push the branch and run a **no-upload** macOS 26 CI build.
4. Full Xcode archive/export verification on macOS.
5. App Store screenshots (iPhone 6.9", iPad 13"), French metadata, demo account, review notes.
6. iPad support decision/QA.
7. Localized permission strings and App Privacy labels.
8. Physical-device QA (account deletion, maps, payments, permissions, RTL, push).
9. Validate Xcode 26 `altool` or switch the authorized upload step to Transporter/iTMSTransporter.

## 8. GO / NO-GO

- **GO:** review commits A and B, approve pushing the isolated branch, run the no-upload CI build.
- **NO-GO:** TestFlight upload, App Store submission, production backend deployment, or pushing
  inherited local history without approval.
