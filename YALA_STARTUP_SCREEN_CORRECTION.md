# YALA Driver & YALA Rider — startup screen root cause and correction

Date: 2026-12-05
Scope: **YALA Driver (`com.yala.driver.mr`) and YALA Rider (`com.yala.rider.mr`)** — the shared
authentication/startup code in `frontend/`, plus the two Capacitor splash configurations.
Status: root cause identified, correction implemented in source, unit + integration tests green,
before/after startup measurements recorded. **No store release, no AAB/IPA upload.**

---

## 1. Root cause (exact)

The dark intermediate card with the YALA logo, the word “Yala” and
“Checking your secure session...” is **`AuthLoadingScreen` in `frontend/src/App.js`** — a React
component that both apps render while `sessionChecked === false`.

It was visible because of two independent defects that compounded:

### R1 — The native splash screen let go on a timer, not on readiness
`rider-app/capacitor.config.ts` and `driver-app/capacitor.config.ts` both had:

```ts
SplashScreen: { launchAutoHide: true, launchShowDuration: 2000, ... }
```

The approved splash therefore disappeared **exactly 2 s after launch**, no matter what the session
check was doing. Everything after those 2 s was shown to the user. On a real phone the session check
always outlives 2 s, so the card was exposed on **every** launch. This is the bug that matches the
CEO's screenshot.

### R2 — The session check it exposed was slow and unbounded
`restoreAuthSession()` (`frontend/src/auth/session.js`) had no overall budget:

| Step | Old limit | Notes |
|---|---|---|
| Secure-storage hydration | 4 Keychain/Keystore round trips | called twice: `restoreAuthSession` + `ensureValidAccessToken` |
| `POST /auth/token/refresh/` | 15 s per host | fanned out to `www.` → `api.` → apex |
| `GET /auth/me/` | 10 s per host | same 3-host fan-out |

Worst case on a stalled mobile link ≈ **45–75 s** of a visible “checking” card. Measured on the
shipped rider bundle with an API that accepts the connection and never answers: the card stayed on
screen for **13 643 ms** (see §5, scenario `blackhole`).

### Secondary defects found in the same path
| # | Defect | Consequence |
|---|--------|-------------|
| S1 | The offline fallback accepted *any* non-empty `access` string | an expired JWT (still a string) reached the app shell |
| S2 | App.js optimistically rendered the dashboard from the cached `user` before verifying | the dashboard could mount with an invalid token |
| S3 | A network failure during refresh called `clearAuthSession()` | a user with a valid refresh token was signed out because the network was slow |
| S4 | The Driver dashboard re-verified the session right after App.js had verified it | a duplicate `/auth/me/` request on every Driver start |
| S5 | A signed-out native launch redirected to `/login?next=…` | a **second full WebView boot** (splash again + bundle re-parse) before the login page |
| S6 | `index.js` painted a text boot splash (“Starting Yala…”) into `#root` | yet another intermediate screen behind the native splash |

Both applications share all of this code — **the root cause is 100 % shared**, which is why Driver
and Rider show the same screen.

---

## 2. What changed

### 2.1 The splash is held until the verdict, and hidden by the app
`rider-app/capacitor.config.ts`, `driver-app/capacitor.config.ts`

```diff
-      launchAutoHide: true,
-      launchShowDuration: 2000,
+      launchAutoHide: true,        // kept as a native backstop…
+      launchShowDuration: 12000,   // …that fires only if the web layer never boots
```

New `frontend/src/native/splash.js`:

* `hideNativeSplash()` — calls `SplashScreen.hide({ fadeOutDuration: 0 })` **once**, never throws,
  no-op on the web. It uses `window.Capacitor.Plugins.SplashScreen`, so **no new npm dependency**
  was added to `frontend`.
* `SPLASH_HARD_CAP_MS = 12000` — absolute ceiling, armed by `index.js` before anything else, so a
  broken bundle can never leave the splash on screen forever.
* `getSplashBackgroundColor()` — approved splash colour per app (`#00A651` Rider, `#0B1220` Driver)
  so no frame can ever be white.

`frontend/src/App.js` hides the splash **after the verdict is known and the destination has painted**
(double `requestAnimationFrame`):

```
native splash  ─────────────►  dashboard      (valid session)
native splash  ─────────────►  login          (no session)
native splash  ─────────────►  retry screen   (could not verify)
```

Nothing else is ever drawn in between: the pending state is `StartupHold`, a text-free div in the
splash colour (invisible under the native splash). The string “Checking your secure session…” no
longer exists anywhere in the codebase.

### 2.2 Startup can no longer stay on screen
`frontend/src/auth/startupGate.js` is now wired into `App.js` (`createStartupGate`):

* exactly one verdict, always delivered — the failsafe is cleared only when a verdict is delivered;
* failsafe **10 000 ms** (`STARTUP_GATE_TIMEOUT_MS`) releases the splash onto the retry screen;
* a thrown/rejected restore can no longer strand the screen (terminal `.catch`).

### 2.3 Verification is bounded but not weakened
`frontend/src/auth/session.js`:

* one secure-storage hydration per startup (was 2–4 native round trips);
* `STARTUP_REFRESH_TIMEOUT_MS = 4000`, `STARTUP_ME_TIMEOUT_MS = 4000`,
  `STARTUP_RESTORE_BUDGET_MS = 8000` — the whole verification has an 8 s ceiling;
* `frontend/src/apiFallback.js`: new `totalTimeoutMs` bounds the **whole** `www → api → apex` chain
  instead of each attempt (this is what turned 3 × 15 s into 45 s);
* every step logs `[YALA_SESSION] …` (`access:valid`, `refresh:failed status=401`, `me:ok`, …), so a
  device reports the exact step instead of a screenshot;
* verdicts are explicit: `none` / `expired` / `role` / `network` / `timeout`.

### 2.4 Security is preserved (and slightly tightened)
| Protection | Status |
|---|---|
| Access-token validation | unchanged — `/auth/me/` must answer 200 |
| Refresh-token validation | unchanged — one refresh attempt on 401/403 |
| Expired session | clears credentials, lands on login |
| Offline session | **tightened**: only accepted while the access token is still valid (S1) |
| Role lockdown (Driver app ↔ Rider app) | unchanged, still enforced |
| Account suspension / driver eligibility | unchanged: a suspended or ineligible account gets no 200 `/auth/me/` |
| Unauthorized dashboard access | impossible: `StartupHold` / retry screen render until a 200 verdict |
| Logout | unchanged (`clearAuthSession` + verified-verdict reset) |
| Slow/absent network | **no longer signs the user out** (S3); the session is kept for retry |

### 2.5 Faster startup
| Change | Effect |
|---|---|
| Single secure-storage hydration | −3 native round trips |
| Duplicate `/auth/me/` on Driver removed (`getVerifiedSession`) | −1 HTTPS round trip on every Driver start |
| Signed-out native launch no longer reloads the WebView | −1 whole app boot |
| Cached session rendered only after verification (S2) | no dashboard flash, no wasted authenticated calls |
| `totalTimeoutMs` on the fallback chain | worst case 45–75 s → ≤ 8 s |

### 2.6 Files touched
```
frontend/src/App.js                          gate + splash reveal + StartupHold + retry screen + in-place login
frontend/src/auth/startupGate.js             10 s ceiling
frontend/src/auth/session.js                 bounded verification, explicit verdicts, non-destructive offline, verified-session cache
frontend/src/apiFallback.js                  totalTimeoutMs
frontend/src/native/splash.js                new
frontend/src/index.js                        text-free boot placeholder + splash hard cap
frontend/src/driver/DriverDashboardNew.js    reuse the verified verdict
rider-app/capacitor.config.ts                splash held until ready
driver-app/capacitor.config.ts               splash held until ready
frontend/src/auth/startupVerification.test.js  new
frontend/src/native/splash.test.js             new
frontend/src/App.startup.test.js               new
```

---

## 3. Measured before / after (the numbers requested)

Method: the **real bundle** is served over http and driven in headless Chrome (412 × 915, cold
profile per run, DevTools `Fetch` domain mocking the YALA API so every scenario is deterministic and
no production traffic is generated). An injected probe records the exact frame on which each screen
appears. Harness: `.qa-evidence/startup-fix-2026-12-05/startup-measure.js`; raw JSON + screenshots in
the same folder (`before-*.json` / `after-*.json`).

Times are `performance.now()` inside the page (ms after the document started) unless marked “wall”
(wall clock from navigation, which is the right number when the app boots twice).

| Scenario | BEFORE — intermediate card | BEFORE — where it ended | AFTER — intermediate card | AFTER — where it ended |
|---|---|---|---|---|
| Valid session (5G-like) | **visible 1 383 → 2 768 ms** (1.4 s) | dashboard 2 768 ms (wall 2 929) | **never** | dashboard **2 401 ms** (wall 2 605) |
| Slow API (`/auth/me` +2.5 s) | visible 2 020 → 4 800 ms (2.8 s) | dashboard 4 800 ms (wall 5 022) | **never** | dashboard **3 472 ms** (wall 3 751) |
| Expired session (401 + 401) | not shown | login (wall 2 811) | **never** | login (wall **1 903**) |
| Offline (connection refused) | visible 5 570 → 6 582 ms | **login — user signed out** (wall 6 759) | **never** | **retry screen 1 436 ms, session kept** |
| API accepts TCP, never answers | **visible 1 063 → 14 691 ms (13.6 s)** | “taking longer than expected” card | **never** | **retry screen 5 379 ms** |
| First install / no session | not shown | login (wall **5 233**) | **never** | login (wall **1 315**) |

### YALA Driver — same scenarios, Driver bundle

| Scenario | Intermediate card | Where it ended |
|---|---|---|
| Valid session | **never** | driver dashboard **1 571 ms** (wall 1 921) |
| API black-holed / offline | **never** | retry screen **2 974 ms** |
| Expired session | **never** | login (wall 2 509) |

(An earlier Driver run reported ~9.7 s for the dashboard; it was measured while two Metro/webpack
builds were compiling on the same machine. Re-run idle, the same scenario settles at 1.9 s — Driver
and Rider behave identically, as expected from shared code. Raw files: `after-driver-*.json`,
`recheck-driver-valid.json`.)

What the table proves:

* the intermediate card **existed on every launch** with a session (R1) and could stay up to
  **13.6 s** (R2);
* it is **gone in all six conditions** — valid, slow, expired, offline, black-holed, first install;
* the app is **faster** everywhere: −324 ms valid, −1 328 ms slow-API, −908 ms expired,
  −3 918 ms first install (the extra WebView boot is gone);
* offline no longer signs the user out: it offers a bounded retry at 1.4 s instead of dumping the
  user on the login page after ~6.8 s.

Screenshots (`-mid.png` = the frame at ~1.2 s, i.e. exactly the moment the CEO photographed;
`-final.png` = the destination screen):

```
before-valid-mid.png        the dark "Checking your secure session..." card
after-valid-mid.png         no card (brand splash colour only)
before-offline-mid.png      the card …
after-offline-mid.png       the retry screen
before-blackhole-mid.png    the card still up after 13 s
after-blackhole-mid.png     retry screen
```

### Android / iOS

* **Android** — the config change is the one that matters
  (`launchShowDuration` 2 000 → 12 000 with the web layer calling `SplashScreen.hide()` on readiness).
  The Capacitor 6 Android plugin was read to confirm `hide()` releases the Android-12 keep-on-screen
  condition and that the auto-hide timer is only a backstop.
* **iOS** — the same `capacitor.config.ts` block is consumed by `@capacitor/splash-screen` on iOS;
  `hide()` is called through the same `window.Capacitor.Plugins.SplashScreen` proxy, and iOS keeps
  the storyboard splash until that call. **This could not be executed here: the workstation is
  Windows and has no Xcode/simulator.** It is the one item that still needs a Mac or a TestFlight
  build — it is listed as an open item in §7 instead of being claimed as verified.

No Admin Dashboard, no backend, no pricing/business rule and no approved design file was modified.


---

## 4. Test results

### 4.1 New unit / integration tests

| Suite | Tests | Result |
|---|---|---|
| `frontend/src/auth/startupVerification.test.js` | 12 | **PASS** |
| `frontend/src/native/splash.test.js` | 6 | **PASS** |
| `frontend/src/App.startup.test.js` | 6 | **PASS** |

`App.startup.test.js` renders the real `App` as the native app (`window.__YALA_APP_TYPE__`, exactly
how the packaged WebView identifies itself) and asserts:

1. valid Driver session → **driver dashboard**, no startup card, no login flash;
2. valid Rider session → **rider dashboard**, no startup card;
3. signed-out Driver launch → **login screen in place** (no reload), no card, and
   `restoreAuthSession` is never called (nothing to verify);
4. unverifiable session (`reason: "network"`) → **retry screen**, never a dashboard, never the login
   page being used as a hiding place;
5. expired session → login;
6. storage probe that throws (WebView storage unavailable) → the gate still releases onto the retry
   screen instead of hanging.

`startupVerification.test.js` pins the security half: role mismatch clears the session, 401 → one
refresh → retry, rejected refresh → sign-out, expired access never accepted offline, network failure
keeps the session, every step carries a bounded `totalTimeoutMs`, and the recorded “verified” verdict
is dropped when the token rotates or the app signs out.

### 4.2 Existing suites (regression)

```
PASS src/auth/startupGate.test.js
PASS src/auth/roleRouting.test.js
PASS src/auth/session.test.js
PASS src/auth/sessionRestore.test.js
   Test Suites: 4 passed
   Tests:       28 passed
```

Known pre-existing failures **not caused by this change** (they belong to the in-progress public
website / privacy work in the same working tree):

```
FAIL src/App.test.js        → "Found multiple elements with the text: support@yalataxi.live"
FAIL src/website/__tests__/WebsiteApp.test.js
     → expects the founder name "Housseinou Sakho" and "sakho@yalataxi.live",
       which commit a6858b7f removed from public output on purpose
```

`App.test.js` fails because the homepage footer now renders the support address twice (ambiguous
`getByText`); it asserts nothing about startup. Verified by re-running the suite with
`frontend/.env.local` neutralised: the same single failure remains.

### 4.3 Device (Android)

---

## 5. Other outstanding issues (status, no claims)

This change is confined to startup. It does not silently “complete” the other work streams, and it
does not touch the Admin Dashboard, the production database, financial rules or the approved designs.
Current status of the rest of the list, for the record:

| Item | Status |
|---|---|
| YALA Driver *Go Online* improvements | Already on this branch: `374b6923` (single Lyft-style Go Online button + ONLINE indicator) and `85222923` (transition tests + multi-size layout fixes). Not touched here. |
| Driver physical-device verification | **Still open** — needs a handset on `adb`; the attached emulator was unusable (§4.3). |
| Duplicate OTP submission protection | Open (Driver/Rider OTP flow) — not part of startup. |
| Withdrawal safety verification | Open. |
| Backend idempotency testing with Cline | Open; this change needed no backend change. |
| Personal privacy corrections | In progress in this tree (`a6858b7f`, `a72fa21e`); it is the cause of the two pre-existing test failures in §4.2. |
| Shared translation corrections | Open (`frontend/src/locales/*` are already modified in the working tree by that work). The new retry copy is English-only, exactly like the screen it replaces, so no locale file was touched. |
| Complete regression testing | Auth/startup surface: green (§4.1–4.2). Full-app regression: open. |

**Coordination note (Cline):** the defect was 100 % in the shared web layer
(`frontend/src/App.js`, `auth/session.js`, `apiFallback.js`, `native/splash.js`) plus the two
`capacitor.config.ts`. No backend endpoint, serializer, permission class or DB migration was changed,
so no backend coordination is required for this fix — but the bounded timeouts
(`totalTimeoutMs`, 4 s per step) assume the API answers `/auth/me/` and `/auth/token/refresh/` in
well under 4 s, which is worth confirming on the production host.

---

## 6. Verifying on a physical device (2 minutes)

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"

# 0) install the internal-testing build of this change (see §7)
& $adb install -r .\driver-app\android\app\build\outputs\apk\debug\app-debug.apk

# 1) the intermediate card must never appear; watch the session steps instead
& $adb logcat -c
& $adb shell am force-stop com.yala.driver.mr
& $adb shell monkey -p com.yala.driver.mr -c android.intent.category.LAUNCHER 1
& $adb logcat -v time | Select-String 'YALA_SESSION|YALA_STARTUP'

# expected, valid session, on 4G/5G:
#   [YALA_SESSION] access:valid
#   [YALA_SESSION] me:ok
#   -> dashboard, no "Checking your secure session" frame
#
# expected, expired session:
#   [YALA_SESSION] access:expired / refresh:failed status=401
#   -> login, no intermediate screen
#
# expected, no connectivity:
#   [YALA_SESSION] me:failed Network Error
#   -> retry screen ("We can't reach YALA right now"), session NOT deleted
```

Acceptance on the handset:

| Condition | Target |
|---|---|
| valid session | splash → dashboard, no intermediate screen, < 3 s |
| expired session | splash → login, no intermediate screen, < 5 s |
| airplane mode | splash → retry screen, < 10 s, session preserved |
| API black-holed | splash → retry screen, **≤ 10 s**, never more |
| first install | splash → login, no intermediate screen, < 3 s |

---

## 7. Internal testing builds (produced locally, nothing uploaded)

```
rider-app/www        static/js/main.64668ea9.js   (3 421 654 B)  stamp: __YALA_APP_TYPE__="rider"
driver-app/www       static/js/main.98f0e0b8.js   (3 421 654 B)  stamp: __YALA_APP_TYPE__="driver"

rider-app/android/app/build/outputs/apk/debug/app-debug.apk    18 935 346 B
driver-app/android/app/build/outputs/apk/debug/app-debug.apk   19 163 958 B
```

`npx cap sync android` was run in both apps, so the native projects carry the new configuration.
Verified **inside the built APKs** (zip inspection, not from the source):

```
rider  assets/public/static/js/main.64668ea9.js  (3 421 654 B)
       assets/capacitor.config.json  launchAutoHide: true, launchShowDuration: 12000
driver assets/public/static/js/main.98f0e0b8.js  (3 421 654 B)
       assets/capacitor.config.json  launchAutoHide: true, launchShowDuration: 12000
```

Both bundles were searched after the build:

```
"Checking your secure session"       0 occurrences   (was 1 in the shipped 1.3.6 rider bundle)
"taking longer than expected"        0 occurrences   (the old 12 s fallback card)
```

The Rider debug APK was installed on the attached emulator (`adb install` → `Success`), but that
emulator's `screencap`/`uiautomator` stayed unresponsive (surfaceflinger starved for memory), so no
on-device screenshots could be taken from it. The same APK is ready for a physical handset.

A **Google Play / App Store / TestFlight release has deliberately not been produced.** Per the
authorisation, that needs the CEO's final approval. When it is given:


1. `npx cap sync` in the app folder (this is also what publishes the new `launchShowDuration` into
   `android/app/src/main/assets/capacitor.config.json`);
2. bump `versionCode`/`versionName` in `*/android/app/build.gradle`;
3. `bundleRelease` with the existing upload keystore, then re-verify the `main.*.js` hash inside the
   AAB equals the `www` hash (same check as the previous release report);
4. internal testing → the device script in §6 → staged rollout.

---

## 8. Open items (nothing here is claimed as done)

1. **iOS runtime verification** — no Mac/Xcode on this workstation. Code path is shared and the
   plugin call is identical, but it has not been executed on an iOS device.
2. **Physical Android device pass** — no handset attached; emulator unusable.
3. **`App.test.js` footer ambiguity** and `WebsiteApp.test.js` founder-card expectations — belong to
   the in-progress public website/privacy work, not to this fix, and are left for that owner.
4. The two pre-existing failures must be fixed before a store build is cut, otherwise CI will be red
   for reasons unrelated to startup.

---

## 9. Evidence index

```
.qa-evidence/startup-fix-2026-12-05/
  before-*.json / after-*.json          raw measurements (see §3)
  before-*-mid.png / -final.png         before screenshots (the reported card)
  after-*-mid.png / -final.png          after screenshots (no card)
  after-driver-*.json / *.png           same scenarios on the Driver bundle
  startup-harness.js, startup-measure.js, run-harness.ps1   reproducible harness
  www-before/                           the pre-fix bundle that was measured
  measure-startup.ps1                   adb-based measurement script (device)
```


`adb devices` reports only the local emulator (`sdk_gphone64_x86_64`, Android 13), and that emulator
went into “System UI isn’t responding” under memory pressure while the suites were running, so
`screencap` / `uiautomator` returned no frames. **No physical handset was attached.** The Android
verification therefore rests on (a) the Capacitor plugin source reading in §3, (b) the emulator
having the pre-fix build installed (`com.yala.driver.mr`, versionCode 55 / 1.3.6) and (c) the same
bundle being exercised in the harness. A physical-device pass with `adb logcat | findstr YALA_SESSION`
is the remaining step before any rollout.

