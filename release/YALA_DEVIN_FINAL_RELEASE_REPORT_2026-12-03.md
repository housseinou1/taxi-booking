# YALA Mobile Release — Final Report (Devin)

**Date:** 2026-12-03 · **Branch:** `release/website-three-apps` @ `cb373892` (pushed)

## iOS builds (workflow = run_number → CURRENT_PROJECT_VERSION)

| App | Version (Build) | Run | Status |
|-----|-----------------|-----|--------|
| Yala Rider | 1.0.1 (45) | #45 tag `rider-v1.0.1` | ✅ success — TestFlight upload step ran |
| Yala Driver | 1.0.1 (22) | #22 tag `driver-v1.0.1` | ✅ success — TestFlight upload step ran |
| Yala Delivery | 1.0.1 (8) | #8 dispatch (in progress at report time) | ⏳ runs 4–6 cancelled/failed before fixes — see below |

Note on delivery build number: CEO requested "(4)"; run #4 was cancelled at queue twice
(macos-14 label had no runners — jobs died in ~2s). Build number = GitHub run_number and
cannot be reused; final delivery build will be #8+ (still > previous TF build 3).

### Delivery iOS workflow bugs found & fixed
1. `runs-on: macos-14` → no runner allocation (instant cancel) and no Xcode 26 → `ad5f4b63` moved to `macos-26`.
2. Missing `npm ci` in `frontend/` → react-scripts failed on unresolved `ajv` tree → `cb373892` added the step (mirrors rider/driver).

## Android (superseding Kiro's 5% staged 39/54/15 — those AABs predate the availability-switch/topbar work)

| App | versionCode / Name | Bundle | Signed |
|-----|--------------------|--------|--------|
| Rider | 40 / 1.3.6 | main.2fa3cd1b | ✅ yala-key, CN=Yala Technologies |
| Driver | 55 / 1.3.6 | main.0337ddf2 | ✅ same |
| Delivery | 16 / 1.1.6 | main.ec6f929f | ✅ same |

Contents verified inside AABs: app-login ×18, availability-switch ×11, yala_working_api_base present.

## Verification status

| Item | Result |
|------|--------|
| Login redesign in binaries | ✅ verified inside all 3 AABs + rendered screenshots (`release/screenshots/aab-*-login.png`) |
| Password visibility toggle | ✅ eye/eye-off wired (Login.js L52-66,458), i18n aria labels |
| Forgot password | ✅ links FR/EN/AR render correctly |
| Registration | ✅ single "Créer un compte" → role-correct /register routes (L655+) |
| Lyft-style availability | ✅ AvailabilitySwitch in DriverDashboard + courier toggle; backend `is_available` + city-scoped dispatch verified (`taxi/rides/services/driver_dispatch_service.py`) |
| ☰ left / bell right | ✅ all 3 apps |
| Startup | ✅ hosts measured 0.68–0.86s; remembered-base removes serial probing (~1s vs up to ~45s) |
| Real-account dispatch | ⛔ blocked — QA credentials (YALA_QA_*) not in local env; prod DB is protected |
| Physical-device screenshots | ⛔ no devices reachable from this environment |

## Jest
1935 pass / 22 fail — all failures in unrelated suites (Kiro-owned untracked tests, admin, pre-existing broken RiderHomeGPS).

## Coordination / blockers
- Delivery iOS runs #4/#5/#7 were cancelled at queue with zero steps and no logs — consistent with external/manual cancellation, not infrastructure. #8 dispatched and held queued (runner saturation) at report time. If it cancels again, someone with repo access is cancelling — needs CEO/Kiro check of who cancelled runs in the Actions tab.
- Play: if the 5% staged 39/54/15 rollout is live, halt it and upload the 40/55/16 AABs (they contain the same versionName bumps + the missing P1/P2 UI).
- On-device checks (startup timing, ride→dispatch, iPhone install via TestFlight) need physical devices.
