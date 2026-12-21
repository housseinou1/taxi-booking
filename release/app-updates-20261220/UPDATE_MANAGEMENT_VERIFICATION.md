# Automatic Application Update Management — Verification Report

YALA TECHNOLOGIES – MAURITANIA SUARL · 2026-12-20
Scope: YALA Rider / Driver / Delivery × Android + iOS — automatic version detection, optional/mandatory prompts, official store flows, admin management, §8 investigation.

## §8 Root cause: why the apps were not updating

**Found and fixed — the management surface never existed at runtime.**

- The client pipeline (`frontend/src/native/appUpdate.js`) is fully functional and covered by 21 unit tests: installed version from the native binary → `/api/health/app-version/` → store-availability cross-check → prompt → official Play/App Store flow.
- The advertised "latest" versions are backend config constants (`YALA_APP_*` env/settings), intended to be refined at runtime by the `app_release_meta` PlatformSetting — **but the entire System Administration API that manages settings was never routed**: `operations/system_admin_views.py` and `system_admin_service.py` existed (dashboard, settings, feature flags, releases — all fully implemented and audited) yet `operations/urls.py` registered **zero** `admin/system/` paths. Every call from `systemAdminApi.js` returned 404.
- Consequence: no admin could publish a new latest version, mark a release mandatory, or write release notes without a backend redeploy. The advertised versions (rider 1.4.2, driver 1.4.1, delivery android 1.1.7 / ios 1.0.3) drifted behind the prepared store builds (rider 1.4.5/1.4.6, driver 1.4.4/1.4.5, delivery 1.2.0/1.0.7). Any user on ≥ the advertised version is correctly told "up to date" — so the apps appeared to never update.

**Fix applied this session:**
- `operations/urls.py` — registered all 13 `admin/system/*` routes (dashboard, health, users, security, audit, settings, backup, integrations, feature-flags, releases, disaster-recovery, **app-updates**). The existing System Admin dashboard now functions.
- New `PATCH /operations/admin/system/app-updates/` + `build_app_update_matrix()` / `update_app_release()` — manage each app×platform slot without redeploy.
- Secondary cause (dev/emulator only): native builds discarded local `REACT_APP_API_URL` — fixed in the emulator workstream (`apiConfig.js`); production unaffected.

## Spec compliance

| # | Requirement | Status |
|---|-------------|--------|
| 1 | Check on open + return to foreground; compare installed vs latest/min | `App.js` runs `checkForAppUpdate()` after session check + on `appStateChange` (30-min throttle); native `App.getInfo()` self-reports version/build |
| 2 | Optional prompt: "new version available" + UPDATE NOW / LATER | `AppUpdatePrompt.js` normal/important severities, Later snoozes (24h/6h) |
| 3 | Mandatory prompt: no Later, blocking; never interrupts rides/deliveries/payments | `critical` severity = `alertdialog` with no Later, body scroll-lock; suppressed during active trips via `setYalaTransactionActive` (driver-trip / rider-booking-or-ride / courier-delivery) + payment-route prefixes |
| 4 | Android official in-app updates, flexible + immediate | `@capawesome/capacitor-app-update` (official Play app-update lib) installed in all 3 apps; critical→`performImmediateUpdate`, else `startFlexibleUpdate` + `completeFlexibleUpdate` on DOWNLOADED |
| 5 | iOS detection + official App Store listing; no bypass | Store-check via plugin + `openAppStore()` with the numeric App Store ID; URL fallback |
| 6 | Admin dashboard under System Administration — all 6 slots, all spec fields, CEO-gated mandatory, never-unpublished guard | New **App Updates** tab in `SystemAdminDashboard` + dedicated route `/admin/app-updates` + sidebar entry; fields: published version, build, min supported, release date, update-live flag, optional/mandatory, notes EN/FR/AR, store URL. `severity=critical` rejected with 403 unless `can_ceo_actions(actor)`; validation refuses `latest < min`, bad platforms, negative builds |
| 7 | Mauritanian colors, EN/FR/AR, sessions/data preserved, no loops, network-failure handling, backward compat, audit | User prompt fully i18n'd (verified all 3 locales); snooze prevents loops; fail-open on any endpoint/store failure; old installs still work (prompt-only); every PATCH writes `PlatformSetting.updated_by` + `log_from_request` audit entry |
| 8 | Investigate non-updating; verify production versions/publication/rollout | Root cause above. Store-side publication/rollout % requires Play Console + App Store Connect access — ops action; the endpoint deliberately never blocks on store calls and the client cross-checks real per-user availability |

## Tests

- Backend `tests/operations/test_app_update_management.py` — **10/10 pass**: 6-slot matrix, per-platform merge, `latest ≥ min` enforcement, CEO gate on mandatory (service + endpoint 403), mandatory requires version/date, bad app/platform rejected, permission gating.
- Frontend `src/native/appUpdate.test.js` — **21/21 pass**: detection, severity resolution, store cross-check, Android immediate/flexible flows, iOS store open, suppression, snooze.
- New component parses clean under `babel-preset-react-app`; tab + route + nav wired.

## Deployment notes

- No migrations required (uses existing `PlatformSetting`).
- `IsSystemAdminStaff` = superuser or staff in CEO/Super Admin/Platform Admin groups — same gate as the rest of system admin.
- To advertise a release: App Updates tab → Edit → set published version/build + release date → Save (takes effect ≤60s via the meta cache). Setting severity to Mandatory requires a CEO account.
- To stop advertising an update: set published version = minimum supported version.
