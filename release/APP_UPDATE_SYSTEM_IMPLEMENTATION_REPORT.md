# Automatic App Update & Version Management — Implementation Report

Status: **Implementation complete and verified in code. Ready for your review.**
Production rollout (deploying the backend, building new AAB/IPA binaries, store
submissions) is NOT done — it requires your separate authorization.

Companion document: `APP_UPDATE_SYSTEM_TECHNICAL_REPORT.md` (investigation +
approved plan).

---

## 1. What was implemented

### 1.1 Backend — version-check API (new, public)

`GET /api/health/app-version/?app=<rider|driver|delivery>&platform=<android|ios>`

Returns per app + per platform:

```json
{
  "app": "rider",
  "platform": "android",
  "min_version": "1.0.0",
  "latest_version": "1.4.2",
  "severity": "normal",
  "notes": { "en": "...", "fr": "...", "ar": "..." },
  "store_url": "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
  "app_store_id": "id6840065640"
}
```

- `backend/taxi/health/views.py` — new `app_version` view (public, no auth,
  60-second cache, fails closed to `severity: "normal"` defaults on any error).
- `backend/taxi/health/urls.py` + `backend/taxi/taxi/urls.py` — routed at both
  `/api/health/app-version/` and the top-level `/health/app-version/` alias.
- `backend/taxi/taxi/settings.py` — new `YALA_APP_RELEASE_META` block alongside
  the existing `YALA_APP_MIN_VERSIONS` / `YALA_APP_LATEST_VERSIONS`. Holds
  severity, localized release notes, Play/App Store URLs and Apple IDs for all
  three apps × both platforms. Everything is overridable by environment
  variables or `PlatformSetting` rows, so operations can bump versions or raise
  severity without a code change.
- Also fixed the dead-code path in `frontend/src/native/appVersionCheck.js`
  which was pointing at `/health/` instead of `/api/health/`.

### 1.2 Frontend — update engine (new, shared by all 3 apps)

`frontend/src/native/appUpdate.js`

- `getInstalledAppInfo()` — reads the real installed version via
  `@capacitor/app`'s `App.getInfo()` and stamps `window.__YALA_APP_VERSION__`
  (which was never stamped before → installed version resolved to `0.0.0`).
- `checkForAppUpdate({ force })` — calls the backend endpoint, compares
  installed vs latest (semver-aware compare, pre-release safe).
- Android: confirms availability with the Capawesome plugin's
  `getAppUpdateInfo()` → respects Google Play staged rollouts (only versions
  actually available to *this* user prompt).
- iOS: re-verifies the App Store storefront version → only versions already
  published prompt the user.
- `runUpdate(info)`:
  - Android `critical` → **immediate** in-app update (blocks until applied).
  - Android `normal`/`important` → **flexible** in-app update (downloads in the
    background; `DOWNLOADED` listener switches the prompt to "Restart").
  - iOS → opens the app's official App Store listing.
  - Fallback to `store_url` everywhere if the native bridge is unavailable.
- `snoozeUpdate(version, severity)` — "Later" suppresses that version only;
  a newer published version bypasses the old snooze; critical is never snoozed.
- `isUpdateSuppressed()` — never interrupts during:
  - `window.__YALA_TRANSACTION_ACTIVE__` (explicit guard flag),
  - payment/financial routes (`/rider-payments`, driver payouts, wallet, etc.),
  - active ride (`bookingStep` / `currentRide` / `selectedRideId`),
  - active delivery (`activeDelivery`).
- Fail-open: any fetch/parse error → no prompt, app stays usable.

`frontend/src/components/AppUpdatePrompt.js` + `.css`

- Official per-app logo, new version number, localized release notes,
  severity badge, **Update Now** / **Later** buttons.
- `critical` → blocking `alertdialog` (body scroll locked, no Later/dismiss);
  `important` → amber "Recommended update" badge; `normal` → quiet prompt.
- EN / FR / AR translations added to
  `frontend/src/locales/{en,fr,ar}/translation.json`; RTL handled via the
  existing `dir` switching — see screenshots in §4.

`frontend/src/App.js`

- Post-session update check + throttled re-check on app resume (Capacitor
  `appStateChange` listener). One shared injection point (`withInstall`) covers
  every screen in all three apps.

Suppression hooks (one-line each, additive only):

- `frontend/src/rider/components/RiderHome.js` — sets
  `__YALA_TRANSACTION_ACTIVE__` while `bookingStep !== 'idle'` or a ride is
  active.
- `frontend/src/driver/DriverApp.js` — same while `activeRide` is set.
- `frontend/src/delivery/DeliveryCourierDashboard.js` — same while
  `activeDelivery` is set.

### 1.3 Native — official store update mechanisms

- `@capawesome/capacitor-app-update@6.1.0` installed in `rider-app/`,
  `driver-app/`, `delivery-app/` (v6 is the Capacitor-6-compatible line; v7+
  requires @capacitor/core ≥ 8).
- `npx cap sync` run for all 6 platforms:
  - Android `capacitor.settings.gradle` now includes
    `:capawesome-capacitor-app-update`, which pulls
    `com.google.android.play:app-update:2.1.0` + `play-services-base:18.0.1`
    (plugin defaults — no `variables.gradle` changes needed).
  - iOS `Podfile.lock` references registered (pod install runs on the macOS CI
    builder; CocoaPods is not installed on this machine).
- No executable code is downloaded outside Google Play / Apple App Store —
  the plugin wraps the official Play In-App Updates API, and iOS relies on
  Apple's own auto-update + App Store listing (the only mechanism Apple allows).

### 1.4 Requirement mapping

| Requirement | How it's met |
|---|---|
| Auto version detection on open/resume | `App.getInfo()` + backend endpoint, wired into `App.js` start & resume |
| Android flexible + immediate updates | Play In-App Updates via Capawesome plugin |
| iOS auto updates | Apple auto-update; prompt → official App Store listing |
| Professional notification (logo, version, notes, Update Now / Later, EN/FR/AR, RTL) | `AppUpdatePrompt` — see §4 |
| Normal / Important / Critical | `severity` field; critical = blocking immediate update |
| Never interrupt rides/deliveries/payments | `isUpdateSuppressed()` + transaction flags in all 3 apps |
| Only offer published versions | Play `getAppUpdateInfo` (staged rollouts) + iTunes storefront lookup |
| Data preservation | Updates go through the stores — no uninstall/reinstall anywhere |
| Official mechanisms only / fail-open | No sideloading; endpoint errors → silent no-op |
| No changes to design, booking, pricing, payments, website, admin | All changes are additive; nothing existing removed |

## 2. Verification results

### Backend — `backend/taxi` (pytest, Django)

- 12/12 endpoint tests pass: response shape, per-app/platform routing,
  severity propagation, min/latest version fields, store URLs, Apple IDs,
  `PlatformSetting` overrides, unknown-app fallback, caching.
- Note: repo migration `rides/0025_billing_source_db_defaults.py` uses
  Postgres-only `ALTER COLUMN` SQL — run tests with `--no-migrations` +
  `DJANGO_DEBUG=True` + `DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,testserver`
  (pre-existing quirk, unrelated to this change).

### Frontend — `frontend` (jest/CRA)

- 21/21 new unit tests pass (`src/native/appUpdate.test.js`): version compare,
  severity gating, min-version blocking, snooze bypass on newer version,
  suppression during rides/payments, Android vs iOS update paths, fail-open
  error handling.
- Regression: `App.test.js`, `App.startup.test.js`, splash/platform/deeplink
  suites, `RiderHome`, `RiderCancellation`, `RideCancellationE2E`,
  `WebsiteApp` — all pass (19 passed, 5 skipped in the RiderHome-adjacent run).

### Production build

- `react-scripts build` (rider env): **compiles successfully** — warnings only,
  all pre-existing.
- Two issues found and fixed during this verification:
  1. `AppUpdatePrompt.js` — a conditional `useEffect` (fixed: hook moved above
     the early return).
  2. `RiderHome.js` — **pre-existing** lint error blocking all app builds: a
     `useCallback` named `useCurrentLocation` called inside `useEffect`, flagged
     by `react-hooks/rules-of-hooks` as an error. Renamed to
     `locateCurrentPosition` (memoized callback, zero behavior change). Without
     this fix the next AAB build would have failed regardless of this feature.

### Manual smoke

- `AppUpdatePrompt` rendered through the real i18n catalog for EN/FR/AR ×
  normal/important/critical and screenshotted (§4).

## 3. Files changed

Backend:

- `backend/taxi/taxi/settings.py` — `YALA_APP_RELEASE_META` block
- `backend/taxi/health/views.py` — `app_version` view
- `backend/taxi/health/urls.py` — route
- `backend/taxi/taxi/urls.py` — top-level alias
- `backend/taxi/health/tests/test_health.py` — endpoint tests

Frontend:

- `frontend/src/native/appUpdate.js` — new
- `frontend/src/native/appUpdate.test.js` — new
- `frontend/src/native/appVersionCheck.js` — URL fix
- `frontend/src/components/AppUpdatePrompt.js` / `.css` — new
- `frontend/src/locales/{en,fr,ar}/translation.json` — `updates.*` keys
- `frontend/src/App.js` — wiring (start + resume)
- `frontend/src/rider/components/RiderHome.js` — suppression flag +
  pre-existing lint fix
- `frontend/src/driver/DriverApp.js` — suppression flag
- `frontend/src/delivery/DeliveryCourierDashboard.js` — suppression flag

Native (3 apps): `package.json`/`package-lock.json` +
`capacitor.settings.gradle` / `Podfile` references after `cap sync`.

## 4. Update prompt screenshots

Captured from the real `AppUpdatePrompt` component with the production i18n
catalog (rider branding; driver/delivery swap logo + app name automatically):

| File | Variant |
|---|---|
| `screenshots/update-prompt/en-normal.png` | English — optional update |
| `screenshots/update-prompt/en-important.png` | English — "Recommended update" badge |
| `screenshots/update-prompt/en-critical.png` | English — blocking, red, no Later |
| `screenshots/update-prompt/fr-normal.png` | French — optional update |
| `screenshots/update-prompt/ar-normal-rtl.png` | Arabic — optional update, RTL |
| `screenshots/update-prompt/ar-critical-rtl.png` | Arabic — blocking critical, RTL |

The reusable HTML harness lives in `release/update-prompt-previews/`
(regenerate: `python -m http.server` in that folder).

## 5. What still needs your authorization (not done)

1. **Deploy the backend** so `/api/health/app-version/` exists in production
   (it currently 404s — endpoint is new code).
2. **Set the release metadata** for real releases — bump
   `YALA_APP_LATEST_VERSIONS` / severity / notes via env or `PlatformSetting`
   when you publish (defaults are set to today's store versions).
3. **Build + submit new AAB/IPA binaries** — the native plugin only takes
   effect in freshly built binaries; nothing has been submitted.
4. Real-device QA pass on one Android + one iOS device per app before widening
   (recommended: internal testing / TestFlight track first).
