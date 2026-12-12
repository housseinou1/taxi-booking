# YALA Automatic App Update & Version Management — Technical Report

**Date:** 2026-12-09
**Scope:** YALA Rider, YALA Driver, YALA Delivery — Android + iOS
**Status:** INVESTIGATION COMPLETE — awaiting approval before implementation/builds

---

## 1. Architecture summary

All three apps are **Capacitor 6 shells over one shared React codebase** (`frontend/` built into each app's `www/`). One implementation in `frontend/src` serves all three apps on both platforms.

| App | Package / Bundle ID | Android versionName (code) | iOS MARKETING_VERSION (build) | Apple ID |
|---|---|---|---|---|
| YALA Rider | `com.yala.rider.mr` | 1.4.2 (43) | 1.4.2 (47) | id6840065640 |
| YALA Driver | `com.yala.driver.mr` | 1.4.1 (57) | 1.4.1 (23) | id6840620880 |
| YALA Delivery | `com.yala.delivery.mr` | 1.1.7 (17) | 1.0 (1) | id6841044720 |

## 2. What ALREADY exists — do not redevelop

| Component | Location | State |
|---|---|---|
| App-type & platform detection (`getAppType`, `isNative`, `getPlatform`) | `frontend/src/native/platform.js` | Working. Maps package id → app type. |
| Native installed version via `App.getInfo()` (`@capacitor/app` v6) | dependency in all 3 `package.json` | Available, returns `version` + `build` natively. |
| Version compare + min-version gate + offline cache | `frontend/src/native/appVersionCheck.js` | **Dead code — never imported/called.** Logic is sound and reusable. |
| Backend version settings | `backend/taxi/taxi/settings.py` (L684-693) | `YALA_APP_MIN_VERSIONS` / `YALA_APP_LATEST_VERSIONS` env-driven per app. |
| Admin release info | `backend/taxi/operations/system_admin_service.py` (`build_release_info`) | Exposes min/latest to Admin Dashboard already. |
| Store URLs (Play + App Store) & `isApprovedAppStoreUrl()` | `frontend/src/website/AppDownloadSections.js` | Verified Apple IDs and Play URLs already centralized. |
| i18n EN/FR/AR + RTL (`dir` switching) | `frontend/src/i18n.js`, `frontend/src/locales/{en,fr,ar}` | Working. |
| Startup gate + splash handshake | `frontend/src/auth/startupGate.js`, `App.js` L713-829 | Natural, safe hook point for the update check. |
| Build pipelines | `.github/workflows/android-{rider,delivery}-release.yml`, `ios-*.yml` | Tag-triggered signed AAB / TestFlight IPA builds. |

## 3. What is MISSING or BROKEN

1. **No version check ever runs.** `checkAppVersionRequired()` has zero call sites.
2. **`GET /api/health/app-version/` does not exist** — not in `backend/taxi/health/urls.py` (only `live/`, `ready/`, `status/`), and returns **404 in production** (verified live on api.yalataxi.live and www.yalataxi.live). Earlier certification docs described it, but it was never shipped.
3. **Installed version is never stamped.** `window.__YALA_APP_VERSION__` is read in 3 places but set nowhere; `REACT_APP_BUILD_VERSION` is not in any `.env.*` → version resolves to `0.0.0`. (Fix: use `App.getInfo()` natively — no stamping needed.)
4. **No Google Play In-App Updates** — no `com.google.android.play:app-update` dependency or `AppUpdateManager` code in any Android project.
5. **No iOS store-version check** — no iTunes lookup, no Siren/Harpy-style prompt.
6. **No update UI** — no localized "Update Now / Later" dialog; the dead `showVersionBlockScreen()` is English-only, unstyled, and has no store link.
7. **No severity model** (normal / important / critical) and **no anti-interruption guard** for active rides/deliveries/payments.
8. **Stale defaults**: `YALA_*_LATEST_VERSION` env defaults (rider 1.2.7, driver 1.2.23, delivery 1.0.4) lag the real store versions; no env overrides are set in `.env`/`docker-compose`.

## 4. Design decisions

- **Installed version:** `App.getInfo()` → `version` (versionName / CFBundleShortVersionString) + `build` (versionCode / CFBundleVersion). No stamping required.
- **Latest version source of truth:** the YALA backend endpoint (ops-controlled — guarantees "only approved, published versions are offered"). On Android, Play's `getAppUpdateInfo().updateAvailability` is additionally authoritative per-user (respects staged rollouts automatically).
- **Android:** `@capawesome/capacitor-app-update@6.1.0` — wraps the official Play `app-update` library, supports Capacitor 6, exposes `getAppUpdateInfo`, `performImmediateUpdate`, `startFlexibleUpdate`, `completeFlexibleUpdate`, `openAppStore`. Mature (v6.1.0 is >7 days old). Reuses the official mechanism — no APK downloads.
- **iOS:** Apple permits no programmatic install. Flow = Apple automatic updates (primary) + our localized prompt → open official App Store listing via `openAppStore()` / `itms-apps` link. Latest version detected from backend (+ optional iTunes Lookup cross-check).
- **Severity mapping:** `installed < min_supported` → **critical/mandatory** (blocking); server `update_type=recommended` → **important** (strong prompt, Later allowed); `installed < latest` → **normal** (optional, snoozable).
- **Non-interruption:** prompt shown only after startup verdict on idle screens and on app-resume (throttled); suppressed during active ride (RideContext `currentRide`), driver on-trip, courier active delivery, and on payment/checkout routes — including for critical updates until the transaction finishes.
- **Fail-open:** endpoint/network failure → no prompt, app usable (existing cache logic pattern retained).
- **Config:** env vars (`YALA_{APP}_{MIN,LATEST}_VERSION`, severity, notes) with optional `PlatformSetting` override for notes/severity without redeploy — reuses existing mechanism, no schema or Admin Dashboard changes.
- **Data preservation:** store-updates preserve app data/Keychain/Keystore inherently — verification item only, no code needed. No uninstall/reinstall anywhere.

## 5. Implementation plan

**Phase 1 — Backend (deployable independently, harmless to old apps)**
- Add `app_version` view + route `app-version/` under `health/` (public, AllowAny, short cache, ≤50 ms): returns `min_version`, `latest_version`, `severity`, `notes{en,fr,ar}`, `store_url` per `app`+`platform`.
- Env defaults + optional `PlatformSetting` key `app_release_meta` for notes/severity overrides.
- Correct stale latest-version defaults to current store versions.
- Unit tests: per-app response, missing app → 400, failure → sane defaults.

**Phase 2 — Shared frontend (one change → all three apps)**
- `frontend/src/native/appUpdate.js`: resolve installed version via `App.getInfo()`; call backend; on Android merge Play `getAppUpdateInfo()` (updateAvailability, immediate/flexible allowed, priority); compute severity; snooze state in Capacitor Preferences; expose `runUpdate()` (immediate / flexible+complete / open App Store).
- Rework `appVersionCheck.js` to consume it (reuse parse/compare/cache — no duplication).
- `frontend/src/components/AppUpdatePrompt.js` + CSS: app logo, "A new update is available", version, notes, Update Now / Later; blocking critical variant; localized EN/FR/AR, RTL-safe.
- Wire into `App.js`: check after `sessionChecked`, re-check on `appStateChange→active` (throttled), suppress on active-ride/delivery/payment states and routes.
- i18n keys in all three `translation.json` files.

**Phase 3 — Native glue (×3 apps)**
- `npm i @capawesome/capacitor-app-update@6.1.0` + `npx cap sync` in rider-app, driver-app, delivery-app. No manifest/plist changes needed.

**Phase 4 — Production builds (only after your approval)**
- Bump versionCode/versionName + MARKETING_VERSION/CURRENT_PROJECT_VERSION; rebuild `www`; build signed AABs / IPAs via existing workflows or local tooling; set env vars on the server.
- **Nothing is submitted to either store without explicit approval.** iOS Rider has a pending rejection-response situation (build 44 prepared, not resubmitted) — untouched.

**Phase 5 — QA**
- Unit tests (version compare, severity, snooze, fail-open); device checks: old build → prompt, flexible + immediate flows, iOS listing open, AR/RTL layout, suppression during active ride, endpoint-down fail-open, data/session preserved across update.

## 6. Explicitly NOT changed

Booking, pricing, commissions, payments, website, Admin Dashboard, existing splash/session flow, and all three store listings/review states.
