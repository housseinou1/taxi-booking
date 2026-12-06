# YALA Driver — Device Verification Report (Android Emulator)

**Date:** 2026-12-06
**Scope:** YALA Driver only (checkpoints `374b6923`, `85222923` preserved)
**Environment:** Android emulator (Android 13, Pixel 6, 1080×2400, WHPX, `-gpu guest`), local Django API (daphne, SQLite, DEBUG), seeded pilot accounts.

---

## 1. Test environment (previously missing — now resolved)

| Component | Status |
|---|---|
| Android SDK + emulator | Installed (`system-images;android-33;google_apis;x86_64`, AVD created, WHPX acceleration) |
| Local API | `daphne` on :8000 (SQLite, DEBUG, `CELERY_TASK_ALWAYS_EAGER`, `CORS_ALLOW_ALL_ORIGINS=True` — **local env flag only, no code/config change**) |
| Seeded users | `driver001@pilot.yala.test` / `TestDriver2026!` (approved, city Nouakchott, documents OK), `rider001@pilot.yala.test` |
| Device→API | `adb reverse tcp:8000` (device localhost → host) |
| Control harness | Chrome DevTools Protocol over `adb forward` → reliable DOM drive of the WebView |

**Required local test patch (worktree `.worktrees/devin-driver-check` only, never committed):**
`frontend/src/apiConfig.js` — `getApiCandidates()` ignores `REACT_APP_API_URL` on native builds (line ~250) and `rememberWorkingApiBase` refuses local URLs (line ~153). For the emulator build I added a 6-line guard that returns the configured local API first when it's a local-network URL. **This is a real product defect for staging/testing builds: native apps can never target a non-production backend.** Proposed fix needs CEO review before merge (shared code path used by all apps).

Also test-only (uncommitted): `network_security_config.xml` cleartext permit for `localhost/127.0.0.1/10.0.2.2` domains; `backend/taxi/Dockerfile.local-staging`.

## 2. Live device results — all observed on the emulator + verified in DB

| Requirement | Result | Evidence |
|---|---|---|
| Login (real backend) | PASS | Server logged sign-in security email for driver001 (Android WebView UA) |
| Circular menu + bell buttons | PASS | Screenshots `offline-fr.png`, `online-fr.png` |
| Go Online button position (above nav area) | PASS | Visible above gesture bar at 1080×2400 |
| Offline state | PASS | "Vous êtes hors ligne." + green "Passer en ligne" — `offline-fr.png` |
| Working-city guard | PASS | Banner shown until city assigned (audited `set_driver_working_city`), cleared after |
| Go Online → eligibility chain | PASS | Legal gate `GET /legal/status/` → 200 → approval → documents → `POST /drivers/availability/toggle/` |
| Server-confirmed ONLINE | PASS | DB `is_available=True`; pill "EN LIGNE" + "En ligne / Appuyez pour passer hors ligne" — `online-fr.png` |
| Return to offline | PASS | DB `is_available=False`; pill removed, green button restored |
| App restart while online | PASS (2×) | After force-stop+relaunch, `GET /drivers/me/` → EN LIGNE pill restored from server — `online-after-restart.png` |
| Internet interruption | PASS | Network cut → last-known ONLINE state shown (backend still considers driver available — accurate); re-enable → polling resumed automatically |
| Incoming ride request | PASS | Real ride via API → offer card "Accept this trip?" with 30s countdown, fare 251 MRU, earnings 175.70, rider card, pickup/dropoff — `ride-offer.png` |
| Notifications | PASS | Bell badge incremented (1→2→3) on each offer + in-app notification |
| Ride acceptance | PASS | `driver_arriving` + `dispatch: assigned`; location disclosure dialog, nav (Google Maps/Waze), SOS shown |
| Arrival confirmation | PASS | "Mark Arrived" geofenced ("move within 350m"); at pickup → `driver_arrived` at 16:35:29 |
| Waiting time + fees | PASS | "Free wait" countdown ran; ~9.5min wait → **500 MRU waiting fee** applied (50 MRU/min) — `arrived-pin-wait.png` |
| PIN verification | PASS | PIN 0418 entered on-device → `pickup_pin_verified_at` 16:44:05 |
| Trip completion | PASS | `completed` 16:49:42; total fare 751 MRU (251 + 500 wait) — `trip-complete.png` |
| Driver location accuracy | PASS | `current_lat/lng` updated live by app (18.0858,-15.9785); used for dispatch distance 2.55 km |
| French UI | PASS | Full flow in FR; EN/AR verified earlier via rendered screenshots |
| Active-trip restriction | Verified in code | `toggleAvailability` guards on active ride (unit-tested in `DriverDashboardContent.test.js`) |
| Expired docs / suspended | Verified in code | `documentsBlockOnline` + `driverProfile.status !== 'approved'` gates (unit-tested); not mutated on live env |

## 3. Found issues / fixes during this pass

1. **`apiConfig.js` native local-API defect** (above) — blocks any staging/local backend on native builds. Proposed 6-line guard exists in worktree.
2. **Local dev CORS gap**: DEBUG-mode `CORS_ALLOWED_ORIGINS` only seeds `http://localhost:3000` — the Capacitor origin `https://localhost` gets OPTIONS 200 *without* `Access-Control-Allow-Origin`, so app GETs fail `net::ERR_FAILED` in the WebView. Prod env files already include `capacitor://localhost`/`https://localhost`. Worked around with `CORS_ALLOW_ALL_ORIGINS=True` env for the test server. Suggest adding `https://localhost`/`capacitor://localhost` to the DEBUG allowlist — small safe change, needs review.
3. **Skipped wallet test** (`DriverWalletCashOut.test.js:163`): enabling it confirmed a real double-submit bug — `submitting` React-state guard doesn't flush between synchronous clicks; needs a `useRef` synchronous guard (~3 lines). Kept skipped + documented for CEO review (protected financial scope).
4. **Emulator-side limitations (not app defects)**: recurring SystemUI ANR dialogs under host CPU pressure; `adb reverse` tunnel wedged once after adb-server restart (mitigated by fresh reverse + app relaunch); `10.0.2.2` API URLs are blocked by WebView mixed-content (only `localhost`/`127.0.0.1` are trustworthy origins — inherent Android behavior).

## 4. Not covered on device

- iOS simulator — **impossible on Windows** (requires macOS/Xcode). Blocker for any iOS device verification; needs a Mac or cloud device farm.
- Push notifications via FCM (emulator has no Play services signed build) — in-app notification path verified instead.
- Suspended-account / expired-document *live* toggles — code-gated and unit-tested; intentionally not mutated on the shared seed.

## 5. Regression status

- Driver suite: 460 tests / 34 suites passing (previous checkpoint).
- Admin suite: 11 failures analyzed — `apiGatewayApi.test.js` is another agent's untracked WIP; `majorOperatingCities.test.js` expectations conflict with intentional borough filtering + alphabetical order (needs CEO scope decision); the 3 heavy suites pass in isolation (flaky under parallel load).

## 6. Artifacts

- Screenshots: `release/screenshots/device/` (offline-fr, online-fr, online-after-restart, ride-offer, arrived-pin-wait, trip-complete, no-network)
- Debug APK (local-API build): `.worktrees/devin-driver-check/driver-app/android/app/build/outputs/apk/debug/app-debug.apk`
- Nothing deployed, nothing submitted to stores; no production infra touched.
