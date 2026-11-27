# YALA Rider iOS — Apple Compliance Checklist

**App:** Yala Rider · `com.yala.rider.mr` · Team `9W9SYFZ94S` · App ID `6840065640`
**Target:** iOS 1.0 · Primary language French
**Status legend:** Verified · Fixed in this branch · Open (manual action or later release)

## 1. Push Notifications capability and entitlements

| Item | Status | Evidence / action |
|---|---|---|
| `aps-environment` entitlement | **Fixed** | `rider-app/ios/App/App/App.entitlements` now uses `$(APS_ENVIRONMENT)` |
| Debug vs Release environment | **Fixed** | `project.pbxproj`: Debug `development`, Release `production`; CI passes `APS_ENVIRONMENT=production` |
| Xcode capability metadata | **Fixed** | `SystemCapabilities → com.apple.Push = enabled` |
| Entitlement applied by signing | **Fixed (CI check)** | Workflow verifies signed app has `aps-environment=production` |
| App ID Push capability | **Open (Apple Developer portal)** | Enable Push Notifications on `com.yala.rider.mr` |
| Provisioning profile includes push | **Open (Apple Developer portal)** | Regenerate App Store profile; CI fails early if `aps-environment != production` |
| Server-side APNs delivery | **Open (blocked)** | See `APNS_INTEGRATION_PLAN.md`; backend intentionally unchanged |

## 2. Privacy manifest

| Item | Status | Evidence / action |
|---|---|---|
| `PrivacyInfo.xcprivacy` exists | **Verified** | `rider-app/ios/App/App/PrivacyInfo.xcprivacy`, in Resources phase |
| Required-reason APIs | **Verified** | UserDefaults `CA92.1`, FileTimestamp `C617.1`, SystemBootTime `35F9.1`, DiskSpace `E174.1` |
| Tracking declaration | **Verified** | `NSPrivacyTracking=false`, empty tracking domains |
| Collected data types in manifest | **Open (confirm)** | `NSPrivacyCollectedDataTypes` is empty; App Privacy answers in App Store Connect remain authoritative. Align both before submission. |
| Third-party SDK manifests | **Verified / monitor** | Capacitor plugins are bundled; no Firebase/analytics SDK. Re-audit if pods change. |

## 3. Encryption / export compliance

| Item | Status | Evidence |
|---|---|---|
| `ITSAppUsesNonExemptEncryption` | **Verified false** | `Info.plist`; CI checks the archived app value |
| Transport security | **Verified** | HTTPS/WSS only; default ATS (no exceptions) |
| OS-provided cryptography | **Verified** | Keychain via secure-storage, LocalAuthentication; no custom crypto |
| Documentation/CCATS | **Not required** | Encryption limited to Apple OS + standard TLS; see audit §6 |
| France distribution note | **Open if France is selected** | Bundled PDF.js contains standard AES; Apple’s table requires a French declaration only if distributing in France |

## 4. Account deletion (App Review 5.1.1(v))

| Item | Status | Evidence / action |
|---|---|---|
| Entry point exists | **Verified** | Settings → “Delete account” |
| iOS link is actionable | **Fixed** | `SettingsPage.js` uses `_system` on native so WKWebView hands the URL to Safari; `_blank` was unreliable |
| Deletion page online | **Verified** | `https://www.yalataxi.live/delete-account/` returns 200 |
| Fully native deletion flow | **Open (recommended for 1.1)** | Current flow opens the existing secure web form; a native confirmation screen calling the existing endpoints is lower risk |
| Device test | **Open** | Test Settings → Delete account → Safari → return to app |

## 5. App Store privacy requirements

Complete in App Store Connect → App Privacy. Recommended categories based on the inspected code:

- **Contact Info:** name, email, phone number (account, support).
- **Location:** precise location (pickup, trip tracking, safety).
- **User Content:** photos/documents uploaded for profile or support.
- **Identifiers:** user ID, device ID, push token.
- **Purchases:** ride/payment history (processed by the platform; no card data stored in the app).
- **Usage Data / Diagnostics:** only if production telemetry is enabled (none found in the Rider bundle).
- **Tracking:** none; no ATT prompt required.
- Privacy policy URL: `https://www.yalataxi.live/privacy` (200).
- Support URL: `https://www.yalataxi.live/support` (200).

## 6. iPhone and iPad support

| Item | Status | Action |
|---|---|---|
| Target device family | **Verified universal** | `TARGETED_DEVICE_FAMILY = "1,2"` |
| iPad layout QA | **Open** | No iPad device testing evidence found |
| iPad screenshots | **Open** | Required if universal; iPad 13" 2064×2752 |
| Decision | **Required** | Either complete iPad QA or ship iPhone-only for 1.0 (product approval needed) |

## 7. French, English and Arabic

| Item | Status | Evidence / action |
|---|---|---|
| In-app translations | **Verified** | `frontend/src/locales/{en,fr,ar}`; i18next; RTL handling |
| Declared localizations | **Fixed** | `CFBundleLocalizations = [en, fr, ar]` |
| System permission prompts | **Open** | `Info.plist` usage strings are English only; add `InfoPlist.strings` for fr/ar (and localize App Store metadata) |
| Primary language | **Open (App Store Connect)** | French metadata, screenshots and keywords required |
| RTL QA | **Open** | Arabic device test (layout, icons, map controls) |

## 8. App Store submission assets

| Item | Status | Detail |
|---|---|---|
| App icon | **Verified** | 1024×1024, 24bpp RGB, no alpha |
| Launch screen | **Verified** | `LaunchScreen.storyboard` + 2732×2732 splash |
| iPhone screenshots | **Open** | 6.9" 1320×2868 (or 6.5" 1284×2778 fallback); existing Play 1080×1920 images are not valid |
| iPad screenshots | **Open** | 13" 2064×2752 if universal |
| Demo account | **Open** | Required for App Review; use a production rider account with a completed ride |
| Review notes | **Open** | Explain native features, physical-service payments, account deletion, Mauritania availability, no background location |
| Age rating | **Open** | Complete the current App Store Connect questionnaire |
| EU distribution | **Open if applicable** | DSA trader status required for EU storefronts |

## 9. What must not change in this release

Pricing, commissions, payment configuration, backend services, Admin dashboard, Driver app,
Delivery app and the published Android Rider app are untouched by this preparation branch.
