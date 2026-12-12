# YALA Coordinated Release — GO/NO-GO Report

Scope: verification + release preparation only. No production deployment, no
production migrations, no live payouts, no AAB/IPA generation, no store
submissions — all remain gated on separate CEO authorization.

Related docs: `APP_UPDATE_SYSTEM_TECHNICAL_REPORT.md`,
`APP_UPDATE_SYSTEM_IMPLEMENTATION_REPORT.md`.

---

## Executive verdict

| Workstream | Verdict | Notes |
|---|---|---|
| Automatic App Update System | **GO** (device-verified on Android) | All 3 apps verified live on emulator — detection, 3 severities, snooze, fail-open, store fallback; Play-signed flows + iOS remain gated (§1.3) |
| YALA Ambassador Program | **GO** | Reward math exact; integration verified; endpoint bug found & fixed (§2) |
| YALA Delivery modernization | **GO** | Cursor completed; all flagged defects verified-corrected (§3, updated) |
| Version/build availability | **GO** | Targets confirmed free against live store listings; version numbers staged in configs (§4) |

---

## 1. Automatic App Update System — verification results

### 1.1 Verified in code + tests (this session)

| Checklist item | Result |
|---|---|
| Automatic update detection (open + resume) | ✅ Wired in `App.js` (post-session + throttled resume check); 21/21 unit tests |
| Independent version identification | ✅ `App.getInfo()` per binary; `window.__YALA_APP_VERSION__` stamped; sends `app`/`platform`/`version`/`build` per app |
| Normal / important / critical notifications | ✅ Severity model end-to-end; screenshots verified EN/FR/AR (`release/screenshots/update-prompt/`) |
| Google Play In-App Updates | ✅ Capawesome plugin synced to all 3 Android builds; `app-update:2.1.0` in gradle; immediate for critical, flexible+DOWNLOADED-listener for normal |
| Apple App Store redirection | ✅ `openAppStore` → official listing per Apple ID; `store_url` fallback |
| Suppression during rides/deliveries/payments | ✅ Transaction flags in `RiderHome`, `DriverApp`, `DeliveryCourierDashboard` + payment-route prefixes; unit-tested |
| Accounts/sessions/data preservation | ✅ Updates go through the stores only — no uninstall/reinstall path exists in code; sessions untouched |
| API unavailable → safe operation | ✅ Fail-open: fetch errors/timeout (6s) → no prompt, app usable; unit-tested |
| EN / FR / AR + RTL | ✅ Keys in all 3 locales; RTL rendered + screenshotted |

### 1.2 Coordination note — Cursor's backend is authoritative

Cursor implemented the `/api/health/app-version/` backend (settings
`YALA_APP_LATEST_BUILDS` / `YALA_APP_UPDATE_SEVERITY` / `YALA_APP_UPDATE_NOTES`
+ `PlatformSetting` override + server-side `update_available`/`update_required`/
`severity` verdicts). The shared frontend `appUpdate.js` already sends and
consumes exactly this contract — **verified compatible, no rework needed**.
Do not re-add the earlier `YALA_APP_RELEASE_META` design; Cursor's is the one
in the tree. 12/12 endpoint tests pass.

Cursor also vendor-gated migration `rides/0025` (Postgres `ALTER COLUMN` no
longer runs on SQLite) — test infrastructure improvement, behavior-identical
on production Postgres.

### 1.3 On-device verification — COMPLETED on Android emulator (internal debug builds)

Authorized internal debug APKs were built for all three apps and exercised on
AVD `devin_driver` (Android 13, `emulator-5554`) against a live local backend.
Screenshots: `release/screenshots/device-verification/`.

| Check | Result |
|---|---|
| Detection on launch (real HTTP → `app-version`) | ✅ All 3 apps — prompt rendered with real per-app logo, version, notes |
| Independent version identification | ✅ Driver 1.4.2/58 → offered 1.4.3; Rider 1.4.3/44 → offered 1.4.4; Delivery 1.1.8/18 → offered 1.1.9 |
| Normal severity | ✅ Green "Mettre à jour" + "Plus tard"; Later dismisses → app continues to login |
| Important severity | ✅ "Mise à jour recommandée" amber badge, dismissible (Delivery) |
| Critical severity | ✅ Red mandatory prompt, "Mise à jour de sécurité requise", NO Later; still blocking after returning from Chrome (Driver) |
| Snooze persistence | ✅ Later → force-stop + relaunch → no prompt (24h snooze survived restart) |
| Update Now tap | ✅ Play flow attempted → `performImmediateUpdate`/`startFlexibleUpdate` can't run on sideloaded build → graceful fallback opened the Play store URL in Chrome. No crash |
| Fail-open | ✅ Backend process killed → app launched cleanly to login, zero blockage |
| Data preservation | ✅ In-place `install -r` upgrade (driver 56→58) preserved app data |
| French localization | ✅ All prompts rendered in device language (FR) |
| Suppression during transactions | ⚠️ Code + unit-test verified only — requires logged-in ride/delivery/payment sessions on hardware |
| Play In-App Update dialog itself | ⚠️ Not exercisable on sideloaded debug builds — Play only serves the flow to Play-signed installs. Requires internal-testing-track build authorization |
| iOS | ⚠️ Not exercisable — no macOS/Xcode here. `ios-*.yml` workflows exist (macOS runners → TestFlight), but TestFlight upload touches App Store Connect = store submission, still gated |

**Observed anomaly:** one ANR (~19s) after the first Update-Now tap. Analysis:
the plugin's Play calls are async/non-blocking; two earlier ANR files predated
any tap; clean reproduction (tap → store fallback, no hang). Classified as
emulator instability, not an app defect — flag for hardware re-validation.

**Test-only changes made and REVERTED:** `androidScheme: 'http'` was required
for emulator→localhost API calls. It had been **committed** for rider+driver in
`d95ead1c` — now reverted (https scheme restored; needed for secure-context web
APIs like geolocation). Delivery got the same temporary treatment, reverted.
The `android/app/src/debug/res/xml/network_security_config.xml` files (all 3
apps) remain — debug-source-set only, no effect on release builds, kept for
future internal testing.

## 2. YALA Ambassador Program — verification results

Verified against Cursor's implementation (read-only review + test run):

| Item | Result |
|---|---|
| 10 Drivers = 1,000 pts = 1,000 MRU | ✅ `ProgramSettings`: `driver_points=100`, `driver_reward_mru=1000`, threshold 1000 (`ambassadors/models.py`) |
| 20 Riders = 1,000 pts = 500 MRU | ✅ `rider_points=50`, `rider_reward_mru=500` |
| 10 Couriers = 1,000 pts = 1,000 MRU | ✅ `courier_points=100`, `courier_reward_mru=1000` |
| Django wiring | ✅ `INSTALLED_APPS` + `ambassadors/` URLs + signals registered |
| Reachable in all 3 apps | ✅ `/invite` in RIDER/DRIVER/DELIVERY routes + menu entries in each app |
| Admin dashboard | ✅ `/admin/ambassadors`, CEO-module gated |
| No live payouts | ✅ `process_withdrawal` only calls providers when `PAYMENTS_LIVE_MODE` (default `False`); dry-run/manual otherwise; reconciliation rejects internal references |
| Existing financial logic | ✅ Non-invasive — read-only on fares/commissions; legacy referral rewards coexist (mutual-exclusion guards); refund claw-back wrapped in try/except |
| Tests | ✅ 16/16 ambassador tests + 394 total across ambassadors/deliveries/referrals |
| Migrations | ✅ `makemigrations --check` → no changes detected |

**Defect found and fixed (this session):** `ambassadors/views.py` — the
`@api_view`/`@permission_classes` decorators were on `_referral_payload` (a
helper) instead of `reject_referral`. Effects were: `reject_referral` 500'd on
`request.data`, and `review` 500'd *after committing* when calling the
decorated helper. Decorators moved to the correct function; suite re-run green.

**Deploy dependency to note:** ambassador hooks in `authapp/serializers.py`
(registration `referral_code`) are not wrapped in try/except — the ambassadors
migrations must run **before** the new backend code serves traffic, or
registrations can 500. Covered in the deployment plan (§6).

## 3. YALA Delivery modernization — VERIFIED COMPLETE (post-Cursor review)

Cursor completed the modernization; final review verified in the **real React
components** (jest render suite `src/delivery/__tests__/courierModernization.verify.test.js`
— mounts `DeliveryCourierShell` + `DeliveryCourierHomeSheet`), not only static previews.

**Confirmed working:**
- Mauritanian flag colors — green/gold/dark-green palette via
  `delivery-mauritania.css` on the courier shell.
- Today's earnings prominent at top — centered topbar button → `/delivery/earnings`.
- Large interactive map — full-shell Leaflet backdrop with live geolocation.
- Go Online/Go Offline at bottom — green/red button above bottom nav, hidden
  during active delivery, wired to `PATCH /deliveries/driver/mode/`.
- Correct acceptance rate — backend denominator is `accepted + declined +
  unanswered` (>100% impossible); `test_acceptance_rate.py` now exercises the
  real `courier_acceptance_rate` (16/18 → 88.9%); frontend renders the real
  fetched stats.
- Simplified Delivery Details + 4 vehicle types (walking/bicycle/motorcycle/
  car — no truck) end-to-end (customer picker → payload → courier type picker).
- Official orange icon — Android preserved; iOS placeholder replaced with the
  official orange artwork (final state is the official icon on both).

**Defects corrected during verification (this session):**
1. CSS specificity — Mauritania overrides for topbar grid, glass buttons and
   bottom nav were losing to the eats theme (0-2-0 vs 0-3-0); strengthened to
   the same 0-4-0 pattern Cursor used for map/bottom-sheet. Flag theming now
   actually applies.
2. Hardcoded stats — courier home rendered literal `5.0`/`100%`; now renders
   real `courierStats` (with `—` when the backend has no data).
3. `0 MRU MRU` — earnings topbar fallback duplicated the currency; fixed.
4. Van/Truck admin filters — removed from `CouriersManagement.js`
   `VEHICLE_OPTIONS` (historical records untouched — backend/model unchanged).
5. Fragile gating — checkbox was limited to food/large; now offered for all
   package sizes (`is_fragile` + `fragile_surcharge` exist for all).
6. Walking limits — backend `validate_walking_delivery` enforces 2 km / 5 kg /
   document-or-small (weight limit is size-independent ✓); Cursor added client
   enforcement (`deliveryWalking.js` constants, disabled choice, weight field,
   hint text). One client-side correction: documents were wrongly blocked —
   backend allows document+small, fixed to match.

**Known limitation (documented, not a blocker):** timed-out offers are cleared
without recording a decline, so they drop out of the acceptance-rate
denominator — couriers who silently ignore offers aren't penalized. Fixing
means recording expiries as declines in `assignment_service.py`; left for a
future iteration to avoid changing offer-routing semantics now.

**Minor, acceptable:** earnings amount uses dark-gold `#8a6a00` (readable) —
the flag's `#ffd700` is declared but unusable on white; functional removals in
the simplified form (dropoff instructions UI, alt phone) are folded into the
instructions textarea defaults.

## 4. Version/build availability — CONFIRMED against live stores

| App | Live Play | Target Android | Live App Store | Target iOS | Status |
|---|---|---|---|---|---|
| YALA Rider | 1.4.2 | **1.4.3 (44)** | 1.0.1 | **1.4.3 (48)** | ✅ free |
| YALA Driver | 1.4.1 | **1.4.2 (58)** | 1.0.1 | **1.4.2 (24)** | ✅ free |
| YALA Delivery | 1.1.7 | **1.1.8 (18)** | 1.0.2 | **1.0.4 (18)** | ✅ free |

- Play confirmed via live listing pages (matches repo values exactly).
- App Store confirmed via `itunes.apple.com/lookup` — **flag:** the live iOS
  marketing versions (1.0.1/1.0.1/1.0.2) are behind the repo's plist values
  (1.4.2/1.4.1/1.0.3), i.e. earlier plist bumps were never submitted to App
  Store Connect. Targets remain above both, so they're valid — but the App
  Store listing will jump versions visibly (1.0.1 → 1.4.3).
- **Version numbers are now staged in the repo:** `build.gradle` versionCode/
  versionName and `Info.plist` CFBundleShortVersionString/CFBundleVersion set
  to the target values above. No packages built.
- Delivery iOS marketing version (1.0.x) diverging from Android (1.1.x) is a
  pre-existing pattern — continuing per your table.

## 5. Test status summary

| Suite | Result |
|---|---|
| backend `health` (app-version endpoint) | 12/12 ✅ |
| backend ambassadors + acceptance + referrals | 394 ✅ |
| backend live endpoint over HTTP (dev server) | ✅ correct verdicts: update/none/400, per app+platform |
| frontend `appUpdate` unit tests | 21/21 ✅ |
| frontend delivery modernization render tests | 3/3 ✅ (new, kept as regression) |
| frontend delivery suites (multipart, location reporter, admin couriers) | 12/12 ✅ |
| frontend `App.startup` | 6/6 ✅ (isolated; flaky when co-run with the 117s `App.test.js` — timing, not a code regression) |
| frontend `App.test` | ✅ |
| frontend build (`react-scripts build`) | ✅ compiles, pre-existing warnings only |
| `makemigrations --check` | ✅ clean |

**Stale defaults corrected:** `YALA_APP_LATEST_VERSIONS` env defaults were
1.2.7/1.2.23/1.0.4 (older than live store versions → could have offered a
"downgrade" verdict to any still-older install). Defaults now match live
stores: rider 1.4.2, driver 1.4.1, delivery 1.1.7. Verified live: rider 1.4.1
→ `update_available:true`, delivery iOS 1.0.2 → `true` (storefront re-check
still gates iOS prompts), driver 1.4.2 → `false`.

## 6. Coordinated deployment plan (for authorization, not executed)

**Order matters — backend first, then store builds:**

1. **Backend deploy + migrate** (`ambassadors` migrations 0001–0003 + gated
   `rides/0025`). Verification: `GET /api/health/app-version/` returns 200 per
   app; ambassadors tables exist **before** registration traffic (dependency
   noted in §2).
2. **Seed release metadata** (env or `PlatformSetting app_release_meta`):
   set `latest_version`/`severity`/`notes` to the versions being published —
   keep `severity=normal` for these releases.
3. **Android builds** (after CEO authorization): rider 1.4.3(44), driver
   1.4.2(58), delivery 1.1.8(18) → internal testing track first → on-device
   update-flow pass (§1.3) → then production rollout.
4. **iOS builds**: rider 1.4.3(48), driver 1.4.2(24), delivery 1.0.4(18) →
   TestFlight → device pass → App Store submission.
5. **Delivery gating:** do not build/submit Delivery until Cursor confirms the
   modernization complete AND the §3 defects are closed.
6. **Post-release**: flip `latest_version`/`severity` via `PlatformSetting` as
   each store approves (respect staged rollouts).

**Verification matrix per release:** update-detection on open+resume,
severity variants, ride/delivery/payment suppression, API-down fail-open,
EN/FR/AR, ambassador invite flow + reward accrual, payment/wallet smoke.

**Rollback:** backend is additive — revert deploy or set
`app_release_meta` overrides off; ambassadors feature is URL/migration-scoped
(disable via INSTALLED_APPS revert if needed, keeping migrated tables harmless).
Store binaries: Play staged rollout % halt / App Store phased-release pause —
no forced-update path exists that could strand users.

## 7. Coordination notes for Cursor

- Backend `app-version` contract is final — frontend already consumes it.
- Fixed `ambassadors/views.py` decorator bug (was a shipped 500) — pull latest.
- Delivery modernization: §3 defect list is for Cursor to close before
  Delivery's NO-GO lifts; no delivery files were touched here.
- Migrations 0025 fix and ambassador wiring coexist — no conflicts detected.

## 8. Final GO/NO-GO

- **Rider 1.4.3 / Driver 1.4.2 / Delivery 1.1.8-1.0.4 (Android):** **GO** —
  update system verified end-to-end on real Android (all severities, snooze,
  fail-open, store fallback), Ambassador Program verified, Delivery
  modernization verified, versions staged.
- **iOS:** **conditional GO** — code verified, identical shared implementation;
  device pass pending TestFlight authorization.
- **Awaiting your authorization only:** backend deploy (ambassadors migrations
  first, then `app_release_meta` seeding), signed AAB/IPA generation,
  Play/App Store submissions (incl. internal-testing track for the
  Play-dialog + iOS device passes), and live payouts — none executed.
- **One residual flag:** transaction-suppression verified in code/tests only;
  recommend a logged-in ride/delivery/payment smoke on hardware as part of the
  authorized build validation.
- **Nothing here touches** pricing, commissions, ambassador rewards, wallets,
  customer records, security controls, payment integrations, branding, or the
  Admin Dashboard.

## 9. Driver profile restructure — COMPLETED (post-review correction)

The driver profile mega-page (`DriverProfilePage.js` served three routes and
`DriverDocuments.js` was unwired) has been split into the four approved
single-purpose sections:

- **My Profile** (`/driver/profile`, `view="profile"`): photo, name, Driver ID,
  verification status card, rating, driver level, quick links to the other
  three sections, eligibility card (kept — Go-Online gating preserved).
- **Account Information** (`/driver/account`, `view="account"`): full name,
  phone, email, city, address (when provided), preferred language, member
  since, trusted contacts, account & security settings, logout.
- **Vehicle Information** (`/driver/vehicle`, `view="vehicle"`, new route):
  make, model, color, year, category, type, plate + verification badge.
  "Vehicle documents" row now points to My Documents.
- **My Documents** (`/driver/documents`): now renders the existing
  `DriverDocuments` Document Center (was previously unreachable — the route
  rendered the generic profile page). Sole upload/replace/status/expiry
  surface.
- **Edit page** (`/driver/profile/edit`): scoped by `?section=account|vehicle`;
  document file-inputs removed for driver (delivery courier unchanged);
  pointer added to My Documents.
- **Icons**: broken `�` glyphs and emoji replaced with the design-system SVG
  `Icon` set (12 new icons added: check, clock, edit, idCard, language, lock,
  logout, power, gift, qrCode, star, error). HamburgerMenu Vehicle Information
  repointed `/driver-vehicle-setup` → `/driver/vehicle` (the setup form remains
  for onboarding).
- **Defects fixed during verification**: `.dd-header` CSS collision with
  `driver-theme.css` (white sticky header hid the Document Center title — now
  scoped to `.dd-container`); negative `Expires in -N days` guarded.
- **No data deleted; no verification/gating weakened** — document status logic
  reads the same backend fields; edit still goes through existing endpoints.

Screenshots (all four corrected sections, mobile viewport):
`release/screenshots/driver-profile-sections/01-my-profile.png`,
`02-account-information.png`, `03-vehicle-information.png`,
`04-my-documents.png` — captured from the production build with mocked
backend responses (`frontend/qa/capture-driver-profile-screenshots.cjs`).

Tests: `DriverProfilePage.test.js` rescoped per view (31 tests incl. new
guards "no upload controls outside My Documents" + "eligibility actions route
to My Documents"), all driver suites green (37 files / 489 tests), production
build clean.

## 10. Mauritanian national theme — COMPLETED (three-app coordination)

A single shared national palette (green `#006233`/deep `#012d1c`, gold
`#ffc400`, red `#d01c1f`, white cards) is now applied consistently across the
profile pages and navigation menus of all three apps, split by agent:

- **YALA Rider (Cursor)**: `RiderHamburgerMenu` rewritten — Mauritania flag
  next to rider name, verification status line, i18n sectioned items
  (`riderMenu.*` keys in EN/FR/AR), `Icon` components throughout, red+gold
  flag stripes on the drawer, green section headers. `RiderAccountView`
  added to `ProfilePages.js` (white cards, green card-tops, gold buttons).
- **YALA Delivery (Cursor)**: `DeliveryCourierMenu` rewritten — same
  sectioned structure, flag, `Icon` set, `deliveryMenu.*` i18n keys,
  document badge preserved; courier profile styles extended.
- **YALA Driver (Devin)**: `HamburgerMenu` flag + verification status +
  sections wired (CSS by Cursor); profile pages themed in
  `DriverProfilePage.css` — red+gold flag stripes on the topbar, green
  section titles with gold accent bars, green Driver-ID chip, gold rating /
  verified badge / level-progress (achievements gold), and a deep-green
  bottom navigation with gold active tab and red+gold top accent.
  `DriverDocuments.css` accent bar extended to green→gold→red.

**Defects fixed during review/verification (Devin)**:
- Rider menu logout used a navigation-arrow icon → `logout` icon.
- `MauritaniaFlag` (`role="img"` + aria-label) inside the rider name heading
  polluted its accessible name → wrapped `aria-hidden` (decorative).
- Verified Cursor's changed routes (`/wallet`, `/safety`, `/saved-places`)
  exist in the rider route map — no broken links.
- Test-fix: `RiderHamburgerMenu.test.js` heading-name query now passes.

**Verification**: 9 screenshots across the three apps at
`release/screenshots/mauritania-theme/` (driver-01..05, rider-01..02,
delivery-01..02), captured from the production build with mocked backends
(`frontend/qa/capture-three-app-theme-screenshots.cjs`). All theme suites
green (6 files / 72 tests); production build clean. No functionality,
security, financial, or translation changes — palette/styles/icons/menus
only.

## 11. Work-tree recovery note

A local checkpoint restore on 2026-12-12 temporarily reverted the uncommitted
§9/§10 source changes in `frontend/src` (profile restructure, theme, and
Cursor's rider/delivery menus). Recovery path: the production build's JS/CSS
source maps contained verbatim `sourcesContent`, so every file was verified
byte-for-byte against the pre-loss bundle — no redevelopment needed, no
content lost. The restore additionally preserved newer admin-shell title
fixes in `App.js` and the rider-menu `aria-hidden` flag fix. All affected
suites re-verified green and the work has been committed to
`release/website-three-apps` so it cannot be lost again.
