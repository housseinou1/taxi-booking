# YALA Driver — Home Screen & "Go Online" Improvements

**Date:** 2026-12-05 · **Scope:** YALA Driver app only (web codebase `frontend/src/driver`) · **Status:** Implemented locally, NOT deployed, NOT submitted to any store.

## 1. What changed

### Menu & notification icons
- Hamburger and notification-bell icons are now larger (26px / 24px SVG, up from ~20/19px).
- Both sit inside **clearly visible 50px circular buttons** (white surface, subtle border, elevation shadow, press scale feedback). The bell keeps its unread-count badge and existing NotificationCenter wiring — functionality unchanged.

### ONLINE indicator (top of screen)
- When the backend confirms the driver is online, a green gradient **"ONLINE" pill** with a pulsing white dot appears centered in the top bar (`role="status"` for screen readers).
- Hidden entirely when offline — it can never show ONLINE optimistically because it renders only from the server-confirmed `isOnline` prop.

### Single Lyft-style Go Online button
- The old two-option `Offline | Online` segmented switch was **removed** (`AvailabilitySwitch.js/.css` deleted; it had no other consumers).
- Replaced by a single large button (`driver-go-online`, 62px min height, full width, YALA green `#00a651` gradient):
  - **Offline:** solid green pill — "Go Online" + navigation icon.
  - **Loading:** spinner + "Connecting…", button disabled.
  - **Online:** white pill with green ring + pulsing green dot — "Online" with a "Tap to go offline" sub-caption.
  - `aria-pressed` toggles; `disabled` while the backend request is in flight.
- Sits inside the bottom sheet summary, which rests on the device navigation area with `env(safe-area-inset-bottom)` padding — i.e. always visible **above the nav bar**, no scrolling needed.
- Collapsed sheet height increased 188→248px (and per breakpoint: 256/268/276, landscape 212, small 236) so status + KPIs + the large button all fit; KPI row is hidden in collapsed landscape to preserve fit.

### Status texts
- Offline: "You are offline." + "Go online to start accepting trips."
- Online: "You are online." + "You are receiving nearby ride requests."
- All other visible strings in the dashboard (doc alerts, KPI labels, sections, quick actions, aria-labels) are now translated — previously hardcoded English.

## 2. Backend availability — unchanged and verified

The component changes are **display-only**. `onToggleAvailability` still calls `DriverDashboardNew.js#toggleAvailability`, which in order:
1. Verifies driver agreement, `status === "approved"`, and `documentsBlockOnline` before going online.
2. POSTs `{is_available: target}` to `/drivers/availability/toggle/` with timeout + watchdog.
3. Sets `isOnline` **only** from `response.data.is_available`; on error/timeout it rolls back to the previous state and shows `toggleError`.
4. Refetches driver status; active-trip restrictions are enforced upstream.

So: connectivity loss, app restart, suspended accounts, expired documents, rejected requests — all handled by the existing backend logic; the UI cannot display a false ONLINE state.

## 3. i18n (EN / FR / AR + RTL)

- New `driverHome` namespace: **50 keys × 3 locales** (EN/FR/AR) covering every status, button label, aria-label and section title on the screen.
- Arabic uses a single `docsExpiresIn` key (i18next falls back to the base key for AR plurals).
- RTL verified visually — flex layout mirrors correctly (menu right, bell left, pill centered, right-aligned status text).

## 4. Regression results

- `DriverDashboardContent.test.js`: **14/14 pass** — updated 3 switch-era tests to the single-button contract (`aria-pressed`, ONLINE pill, both toggle directions).
- Full `src/driver` suite: **34 suites / 460 tests pass** (incl. `DriverStatusPanel`, which reuses `GoOnlineButton` — API-compatible, same Lyft-style upgrade).
- ESLint clean on both changed files.

## 5. Screenshots (390×844, real compiled component + real CSS)

In `release/screenshots/driver-home/`:

| File | State |
|------|-------|
| `before-offline.png` | Previous segmented toggle + small icons |
| `after-offline.png` | New circular buttons + green Go Online |
| `after-online.png` | ONLINE pill + outlined "Online / Tap to go offline" |
| `after-online-fr.png` | French |
| `after-offline-ar.png` | Arabic RTL, offline |
| `after-online-ar.png` | Arabic RTL, online |

## 6. Modified files

```
M  frontend/src/driver/dashboard/DriverDashboardContent.js
M  frontend/src/driver/dashboard/DriverDashboardContent.css
M  frontend/src/driver/dashboard/DriverDashboardContent.test.js
M  frontend/src/driver/components/GoOnlineButton.js   (pre-existing file upgraded)
A  frontend/src/driver/components/GoOnlineButton.css
D  frontend/src/driver/components/AvailabilitySwitch.js
D  frontend/src/driver/components/AvailabilitySwitch.css
M  frontend/src/locales/en/translation.json  (+driverHome block)
M  frontend/src/locales/fr/translation.json  (+driverHome block)
M  frontend/src/locales/ar/translation.json  (+driverHome block)
A  release/screenshots/driver-home/*.png
A  release/YALA_DRIVER_HOME_GOONLINE_2026-12-05.md
```

Note: `GoOnlineButton.js` existed from an older commit (used by `DriverStatusPanel`); it was upgraded rather than a duplicate created — same props, new design applies there too.

## 7. Outstanding items & risks

- **Sheet height**: the collapsed sheet is ~60px taller (was 188px) so the map shows slightly less area — a deliberate tradeoff to keep the button inside the sheet. If preferred, the button could float above the sheet edge instead.
- **`DriverStatusPanel`**: alternate panel now renders the new button style (tested, API-compatible).
- **On-device verification still needed**: real safe-area behavior (Android gesture bar / iPhone home indicator), active-trip online→offline rejection, and reconnection after network loss — these need a device/emulator; logic is upstream and unchanged.
- **No store/build side effects**: no version bumps, no Capacitor/Xcode/Gradle changes; will ride the next regular release.
- Nothing was deployed or submitted; website/SEO and other apps untouched.
