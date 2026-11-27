# Cline Audit Response — YALA Rider iOS 1.0 Preparation

**Date:** 2026-11-27
**Branch:** `release/ios-rider-1.0-clean` (clean release branch from origin; content source `0f966769` + `8cb27d8e` on `release/ios-rider-1.0-prep`)
**Scope:** controlled iOS preparation. No TestFlight upload, no App Store submission, no backend deploy.

## 1. Cline blocker disposition

| Cline finding | Status | Resolution / evidence |
|---|---|---|
| P0-1 Clean checkout cannot compile | **Fixed** | Added the missing public Academy module and two missing repository modules/exports; clean web build passes |
| P0-2 36 local commits unpushed | **Open by policy** | Branch intentionally **not pushed**; synchronization requires approval |
| P0-3 Xcode 26 / macOS runner | **Fixed in workflow; run pending** | `runs-on: macos-26`, `latest-stable` Xcode selection, hard fail if Xcode major < 26 |
| P0-4 iOS push uses APNs token but backend is FCM-only | **Open (planned)** | `release/ios/APNS_INTEGRATION_PLAN.md`; backend untouched |
| P0-5 Invalid marketing version / constant build number | **Fixed** | Tag/input parser + numeric validation; build number = `github.run_number`; no `rider-v1.0.0` in the bundle |
| Cancellation fix missing from committed source | **Fixed** | v37 hook + RiderHome changes + tests committed; 9/9 tests pass |
| Unapproved working-tree changes would ship | **Fixed** | Registration/OTP, city-list, SEO, legal and backend changes excluded |
| Push entitlement | **Fixed (project); Apple portal open** | `$(APS_ENVIRONMENT)`, Debug development / Release production, Push capability metadata, CI entitlement checks |
| Privacy manifest | **Verified** | `PrivacyInfo.xcprivacy` present and in Resources; required-reason APIs declared |
| Encryption declaration | **Verified** | `ITSAppUsesNonExemptEncryption=false`; CI verifies archived app |
| Account deletion on iOS | **Improved; device test open** | Native Settings now uses `_system` so Safari opens the deletion page; `_blank` was unreliable in WKWebView |
| iPhone/iPad support | **Open decision** | Universal target retained; iPad QA/screenshots still required or iPhone-only decision needed |
| FR/EN/AR compatibility | **Partly fixed** | In-app i18n verified; `CFBundleLocalizations` added; permission-string localization still open |
| App Store assets | **Open** | Screenshots, French metadata, demo account, review notes |
| Backend / Driver / Delivery / Admin / Android / payments untouched | **Confirmed** | No behavior change; see §9 |

## 2. Repository-integrity root cause (minimum safe correction)

The clean build failed for three independent reasons:

1. **`frontend/src/academy/`** was untracked while `App.js` and `AcademyCenter.js` imported
   `CertificateVerifyPage`, `EmployeeCertificateVerifyPage` and `CertificateView`.
2. Those public pages imported `verifyCertificate` / `verifyEmployeeCertificate` from Admin API
   modules where the functions existed only in the working tree.
3. `frontend/src/driver/DriverDashboardNew.js` imported an untracked `driverCityGuidance.js`, and
   `EmployeeRecognitionCenter` imported four employee-certificate API functions that existed only in
   the working tree.

**Correction chosen:** add the five public Academy files, a **new public API module**
(`frontend/src/academy/publicCertificateApi.js`) so the public pages do **not** depend on Admin code,
add the untracked Driver guidance module **unchanged**, and add four **additive** exports to the
Employee API used by the already-committed recognition screen.

No existing Driver/Admin component logic, route, pricing, commission or backend endpoint was changed.

## 3. Exact changed files

**Workflow / iOS configuration**
- `.github/workflows/ios-rider.yml`
- `rider-app/ios/App/App.xcodeproj/project.pbxproj`
- `rider-app/ios/App/App/App.entitlements`
- `rider-app/ios/App/App/Info.plist`
- `rider-app/ios/ExportOptions.plist`

**Rider functionality (Android v37 parity)**
- `frontend/src/rider/hooks/useRideCancellationNotice.js` (new)
- `frontend/src/rider/hooks/useRideCancellationNotice.test.js` (new)
- `frontend/src/rider/components/RiderCancellationNotification.test.js` (new)
- `frontend/src/rider/components/RiderHome.js` (cancellation dedupe only)

**Apple compliance**
- `frontend/src/settings/SettingsPage.js` (external links use `_system` on native)

**Repository integrity (additive, no behavior change)**
- `frontend/src/academy/publicCertificateApi.js` (new)
- `frontend/src/academy/CertificateVerifyPage.js` (new; import points to public API)
- `frontend/src/academy/CertificateVerifyPage.css` (new)
- `frontend/src/academy/EmployeeCertificateVerifyPage.js` (new; import points to public API)
- `frontend/src/academy/CertificateView.js` (new)
- `frontend/src/academy/CertificateView.css` (new)
- `frontend/src/driver/driverCityGuidance.js` (new; copied unchanged)
- `frontend/src/admin/employees/employeesApi.js` (four additive certificate functions only)

**Documentation**
- `release/ios/APNS_INTEGRATION_PLAN.md`
- `release/ios/APPLE_COMPLIANCE_CHECKLIST.md`
- `release/ios/IOS_RELEASE_RUNBOOK.md`
- `release/ios/CLINE_AUDIT_RESPONSE.md`

## 4. Clean-build verification

This branch is rebased onto the concurrent `release/rider-ios-1.0` commit `584064b3`
(portable `build-web.sh` + frontend `npm ci`). That commit’s macOS 14 / Xcode 15.4
selection is intentionally superseded here by macOS 26 / Xcode 26, as required by
App Store Connect since 28 April 2026.

Executed from the clean worktree (no working-tree changes other than this branch’s commit):

| Check | Result |
|---|---|
| Web build (`npm run build` from `rider-app`) | **PASS** — `Compiled successfully` |
| Bundle | `main.8ffe3be3.js` · 3,318,055 bytes |
| Rider stamp | `window.__YALA_APP_TYPE__="rider"` |
| Cancellation marker | `active-ride` fallback key found in the bundle |
| Cancellation tests | **9/9 PASS** (2 suites, 6.8 s) |
| Info.plist parse | PASS — encryption false, localizations `[en, fr, ar]` |
| Entitlements parse | PASS — `aps-environment=$(APS_ENVIRONMENT)` |
| Privacy manifest parse | PASS |
| ExportOptions parse | PASS — `app-store-connect`, profile key `com.yala.rider.mr` |
| Workflow YAML parse | PASS — 25 steps, runner `macos-26` |
| Portable web build | `rider-app/scripts/build-web.sh` + `frontend npm ci` adopted from concurrent commit `584064b3`; Windows-only build script no longer used in CI |

**Not executed here:** Xcode archive/export. This workstation is Windows; an iOS archive requires
macOS/Xcode and has not been run. No IPA was created, uploaded or submitted.

## 5. APNs status

- **Plan prepared:** `release/ios/APNS_INTEGRATION_PLAN.md` (direct APNs recommended; Firebase iOS SDK alternative).
- **iOS side ready for push:** entitlement file, capability metadata, production build setting, CI checks.
- **Server side:** unchanged. iOS push remains **non-functional** until an APNs sender (or Firebase iOS
  SDK) is approved and implemented. This is a release blocker for notification-dependent acceptance,
  but in-app WebSocket/polling still works.

## 6. Apple signing readiness

| Item | Status |
|---|---|
| Team ID | Workflow requires `9W9SYFZ94S` and fails otherwise |
| Certificate/profile secrets | Workflow validates presence; profile must be uploaded to secrets |
| Profile push entitlement | Workflow fails if profile lacks `aps-environment=production` |
| Signed app entitlement | Workflow verifies after archive |
| App ID Push capability | **Manual Apple Developer action required** |
| `altool` upload | Gated off; Xcode 26 JWT regression documented; Transporter/iTMSTransporter fallback in the runbook |

## 7. Remaining blockers

1. APNs backend delivery (P0 for push acceptance).
2. App ID Push capability + regenerated App Store profile with push.
3. Push branch to origin and run the macOS 26 workflow (no upload) — **requires approval**.
4. App Store screenshots (iPhone 6.9", iPad 13"), French metadata, demo account, review notes.
5. iPad support decision/QA.
6. Localized permission strings (`InfoPlist.strings` fr/ar) and App Privacy labels.
7. Full Xcode archive/export verification on macOS.
8. Device testing of account deletion, maps, payments, permissions, RTL and push.

## 8. GO / NO-GO

- **GO** to review this branch and run a no-upload macOS 26 CI build after pushing is approved.
- **NO-GO** for TestFlight upload or App Store submission until the remaining blockers are closed and
  separate authorization is provided.

## 9. Protection confirmation

- No backend file, migration, setting or deployment was changed.
- No payment, commission, pricing or wallet configuration was changed.
- No existing YALA Driver component logic was changed; only the missing `driverCityGuidance.js` module
  was restored unchanged.
- No YALA Delivery, Admin dashboard component, or published Android Rider artifact was changed.
- Android `versionCode`/`versionName` were not modified.
- No signing credential, private key or `.p8` was added to the repository.
