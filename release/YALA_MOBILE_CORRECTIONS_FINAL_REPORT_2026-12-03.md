# YALA Mobile Corrections — Consolidated Verification & Release Report

**Date:** 2026-12-03 · **Branch:** `release/website-three-apps` · **Scope:** CEO directive (5 priorities) — YALA Rider / Driver / Delivery, Android + iOS

**Status: corrections implemented, built, signed, and bundle-verified locally. AABs ready for Play Console upload. Nothing submitted to a store yet.**

---

## 1. Problems identified and root causes

| # | Problem | Root cause |
|---|---------|-----------|
| 1 | Old login pages still visible on devices | The redesign (`Login.js`, `AppLoginBackdrop.js`, `appLogin.css`) was **uncommitted** and was wiped by a `git stash` run mid-build (Dec 2, 14:15:36). Delivery `www` had never been rebuilt with the redesign. Play was still serving older versionCodes. |
| 2 | Confusing/duplicated Driver Online/Offline controls | Three separate controls existed: `OnlineStatus` pill, large `GoOnlineButton`, and the topbar had no hamburger. Backend sync was already correct; the UI was the defect. |
| 3 | No ☰ top-left / bell top-right consistency | Driver topbar had avatar+name left and bell+gear right; Delivery badge sat on the menu button with no visible bell; Rider had an avatar overlapping the global floating bell area. |
| 4 | ~1 min cold startup | `apiFallback` tried `www → api → apex` **serially with 10–15 s timeouts per host on every request**, and every full-page WebView reload re-probed dead hosts. The session-restore `await` inherited that cost. |
| 5 | Repo safety / lost work | Uncommitted release-critical files + concurrent agents (one `git stash` at 14:15 reverted 125 files mid-session). |

## 2. Corrections implemented

### P1 — Online/Offline control (driver + courier)
- New `frontend/src/driver/components/AvailabilitySwitch.{js,css}` — single segmented **Offline | Online** pill (Lyft-style interaction, own design): busy spinner while toggling, `toggleError` text, disabled while `documentsBlockOnline`, never optimistic — state comes only from the backend `is_online` response.
- `DriverDashboardContent.js` — removed `OnlineStatus` pill + `GoOnlineButton` + duplicated status chip; one `AvailabilitySwitch` in the bottom sheet. Offline drivers receive no dispatches (city-scoped, backend-enforced — unchanged, verified).
- Delivery `DeliveryCourierDashboard.js` — `toggleMode` stale-`previousValue` fix; existing `cce-online-toggle` retained.

### P2 — ☰ top-left + bell top-right (all three apps)
- `Icon.js` — new `menu` glyph (3-line SVG).
- **Driver:** topbar = ☰ (`onOpenMenu`) left, embedded `NotificationCenter` (`variant="inline"`, `onCountChange` badge) right. Settings gear removed from topbar — now inside drawer.
- `HamburgerMenu.js` — reordered to the CEO list: My Profile, Account Info, Vehicle Info, My Documents, Trip History, Earnings & Payments, Working City, Settings, Help & Support, Logout. Removed wallet duplicate and misleading "Safety/SOS → support" item.
- **Delivery:** `DeliveryUberLayout.js` + `delivery-courier-eats.css` — new visible `.cce-notify-btn` bell top-right; unread badge moved off the ☰ button (`.cce-menu-btn__badge` positioned parent fixed).
- **Rider:** `RiderHome.js` — removed avatar colliding with the global floating `NotificationCenter` (mounted in `withInstall` for all authenticated pages).

### P3 — Login redesign actually inside the builds
- `d87f29bd` committed the previously-untracked `appLogin.css` / `AppLoginBackdrop.js` / `Login.test.js` that committed `Login.js` imports — clean-checkout builds can no longer silently drop the redesign.
- All three `www` rebuilt + `npx cap sync` → verified in Android assets **and inside the signed AABs**: `app-login` markers ×18, per-app accents (rider `#7c3aed`, driver green, delivery `#f58220`), single register control, readable forgot-password, FR/AR/EN + RTL.

### P4 — Startup fix
- `apiConfig.js` `yala_working_api_base` (`rememberWorkingApiBase` / `getProductionApiBases`): last-answering host is tried first — reorder-only, can never inject an endpoint. `apiFallback.js`/`nativeHttp.js` record it on every success.
- Session restore (`App.js` ~L687): secure-storage hydration before clearing, cached-user fast-path, 12 s failsafe cap — no StrictMode deadlock.
- **Measured:** all 3 hosts respond in **0.68–0.86 s**. Before: worst case 3×10–15 s stacked timeouts per call × repeated probing → the ~60 s startup. After: one ~0.9 s first call, then remembered host on every subsequent call and every WebView reload — consistent with the 3–5 s target (secure-storage read + ~1 network call).

### P5 — Releases
- **Android AABs — built & signed 2026-12-03 ~00:11 UTC-5:**
  | App | versionCode / versionName | Bundle inside | Signed |
  |-----|--------------------------|----------------|--------|
  | Rider | 39 / 1.3.5 | `main.2fa3cd1b.js` | `signReleaseBundle`, CN=Yala Technologies, Nouakchott, MR |
  | Driver | 54 / 1.3.5 | `main.0337ddf2.js` | same |
  | Delivery | 15 / 1.1.5 | `main.ec6f929f.js` | same |
  - Verified inside each `.aab`: `app-login` ×18, `availability-switch` ×11, `yala_working_api_base` present.
- **iOS:** workflows `ios-{rider,driver,delivery}.yml` rebuild web + `cap sync ios` on macOS/Xcode 26 — the committed branch is the only input needed. Prior runs: rider build 44, driver build 21 @ 1.0.0. **Branch is 6 commits ahead of origin — push required before dispatch.** iOS versions/build numbers to bump at dispatch (`version:` input).

## 3. Test results

- `DriverDashboardContent.test.js`: **13/13** (topbar ☰/bell, single AvailabilitySwitch, doc-block disabled, error text).
- My regression found & fixed: apiConfig mocks missing `rememberWorkingApiBase` → `2ca14649` (22/22 now pass in `apiService`+`authenticatedApi`).
- Full Jest: **1935 passed / 22 failed / 1963** — all 22 failures are in unrelated suites: Kiro's untracked test files (`DeliveryCourierProfileSetup`, `DeliveryCourierLocationDisclosure`, `RiderCancellationNotification`, `staticHtmlSeo`), admin suites (`apiGatewayApi`, `majorOperatingCities`, `riderAccessAndDocument`), and pre-existing broken `RiderHomeGPS.test.js` (`userEvent.setup is not a function` — user-event version mismatch, untracked).
- Login/a11y suites: 34/34 earlier + all auth tests pass.

## 4. Screenshots (rendered from the actual AAB web bundles)

- `release/screenshots/aab-rider-login.png` — purple "YALA RIDER — APPLICATION CLIENT"
- `release/screenshots/aab-driver-login.png` — green "YALA DRIVER — APPLICATION CHAUFFEUR"
- `release/screenshots/aab-delivery-login.png` — orange "YALA DELIVERY — APPLICATION COURSIER"
- Device screenshots of the dashboard/switch require an installed build — recommend internal-track install for final capture.

## 5. Git commits (newest first)

| Commit | Content |
|--------|---------|
| `2ca14649` | test(rider): apiConfig mock fix |
| `ad7ffbbd` | P1+P2: AvailabilitySwitch, topbars, menus, delivery bell, rebuilt www ×3 |
| `d87f29bd` | fix(auth): commit missing login-redesign files |
| `3f0ab38d` | website: verified App Store downloads (deployed Dec 2) |
| `dee24d5a` | versions 1.3.5/1.1.5 |
| `26d6f268` | login redesign + API fallback + session fixes (Kiro) |

`stash@{0}` still holds the Dec-2 125-file backup — do not drop until Kiro confirms nothing of theirs is needed.

## 6. Store status

- Google Play: **nothing uploaded this round.** Signed AABs staged at `*-app/android/app/build/outputs/bundle/release/app-release.aab`. Recommended: internal/closed track first, physical-device pass, then production — do not promote the 15:51 builds (they predate P1/P2).
- App Store: listings live (verified Dec 2 — rider `id6840065640`, driver `id6840620880`, delivery `id6841044720`). New iOS builds need: push → `workflow_dispatch` per app → TestFlight → review.

## 7. Remaining blockers & rollback

- **Blocker:** 6 unpushed commits incl. Kiro's — coordinate push before iOS CI and Play upload.
- **Blocker:** on-device ride↔dispatch, expired-session and cold/warm-start timings need physical devices (§5/§6 of the directive).
- Rollback for Android: rebuild AAB from any earlier commit (`git checkout <sha> -- frontend/src` + rebuild). Live website rollback unchanged (`/home/yala/pre-deploy-applelinks-20261202-203448Z`).
- Protected systems untouched: Admin, DBs, payments, Academy, Zawaj, Telecom.
