# YALA Driver Home — Final Verification Report

**Date:** 2026-12-05 · **Checkpoint:** `374b6923` + follow-up `VERIF` commit · **Scope:** YALA Driver only · **Status:** local verification complete — nothing deployed, nothing submitted.

## 1. Screenshots (`release/screenshots/driver-home/`)

| File | What it shows |
|------|---------------|
| `before-offline.png` | Old segmented `Offline \| Online` switch + small topbar icons |
| `after-offline.png` | Circular 50px buttons + green **Go Online** pill button |
| `after-online.png` | Green **ONLINE** pill at top + white "Online / Tap to go offline" |
| `after-online-fr.png` | French: EN LIGNE pill, "Vous êtes en ligne." |
| `after-offline-ar.png` | Arabic RTL offline: menu right, bell left, "أنت غير متصل." |
| `after-online-ar.png` | Arabic RTL online: متصل pill + outlined button |
| `size-360-offline.png` / `size-360-online.png` | ~360px small-phone layout |
| `size-768-online.png` | ~768px tablet: sheet centered at max-width |
| `size-land-online.png` | Landscape: KPI row hidden in collapsed sheet to preserve fit |

All rendered from the real compiled component + real app CSS (React-rendered markup via jsdom → headless Chrome).

## 2. Button positioning — verified by DOM measurement

- Sheet `padding-bottom: env(safe-area-inset-bottom)` → content always sits **above** the Android gesture bar / iPhone home indicator.
- Measured (360×800 frame): sheet `[510–800]`, button bottom `725` → **75px clearance** above the frame edge; nothing clipped.
- Collapsed sheet is now 270–298px ≈ **32–35%** of an 844px screen (was 188px/22%). The map remains visible and interactive above it — deliberate tradeoff to keep the button inside the sheet, per your instruction to keep this implementation.

## 3. Reliability — code-traced (no emulator available)

This environment has no Android emulator (`emulator.exe` present but zero AVDs and no `sdkmanager` to install one) and no iOS simulator (Windows). Device-level items verified at code + test level instead; **a physical phone pass is still required** before release.

| Requirement | How it's enforced (unchanged code) |
|---|---|
| Go Online eligibility | `DriverDashboardNew.js` `toggleAvailability`: agreement → `status==="approved"` → `documentsBlockOnline` → POST `/drivers/availability/toggle/` |
| ONLINE reflects server state | `setIsOnline(response.data.is_available)` only; pill renders from the same prop — cannot show falsely |
| Toggle rejected | Rollback to previous state + `toggleError` shown + `fetchDriverStatus` reconcile |
| Connectivity loss / watchdog | `AVAILABILITY_TOGGLE_WATCHDOG_MS` reverts state and shows timeout error |
| App minimize / reopen | `visibilitychange`→visible and Capacitor `appStateChange`→active both call `refreshDashboard` → status resynced from server |
| Restart | `isOnline` initialized from `GET /drivers/me/` → `is_available`; 15s `setInterval(fetchDriverStatus)` keeps it honest |
| Expired documents | `driverDocumentsBlockOnline(profile)` → gate + "Upload documents" button replaces Go Online |
| Suspended/unapproved | `status !== "approved"` blocks online + shows notice banner |
| Incoming ride requests | `fetchAvailableRides` polls **only** when `isOnlineRef || serverOnlineRef` and not on active trip → offline drivers receive nothing |
| Active trip | Existing upstream restrictions untouched (double-tap dedupe via `availabilityMutationRef`) |

### Executable tests added (all passing — 21 tests in dashboard suite)
- offline→online transition (pill appears, button flips, aria-pressed)
- online→offline transition (simulates reconnection loss)
- remount/restart with server state (pill correct both ways)
- `toggleLoading` → disabled + "Connecting…"
- `documentsBlockOnline` → "Upload documents" instead of button
- `toggleError` → alert surfaced
- Both press directions call `onToggleAvailability`

## 4. Regression & build

- **Driver suites: 34/34 pass, 460 tests** (+7 new = 21 dashboard tests).
- `DriverStatusPanel` (also consumes `GoOnlineButton`) passes — same API, gets the new design.
- `npm run build` compiles cleanly; `driver-go-online`/`driverHome`/`online-pill` verified present in the production bundle + CSS.
- ESLint clean on changed files.
- No rider/delivery/website/admin/backend files touched; no version bumps, no store submissions, no deploy.

## 5. Remaining limitations (honest)

1. **No physical-device/emulator run** — safe-area insets, real nav-bar overlap, ride-request arrival, and network-cut/reconnect behavior are verified by code paths + tests, not hardware. Recommend one device pass on the next internal build.
2. `DriverStatusPanel` visually inherits the new button (intended, tested).
3. Collapsed sheet now covers ~⅓ of screen height — adjustable if you want it slimmer later.

## 6. Release readiness

**Ready for visual review and device QA.** The UI layer is complete, translated (EN/FR/AR+RTL), tested, and build-verified. Gate to production = one physical-device smoke pass + your approval. Nothing ships without it.
