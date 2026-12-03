# YALA Mobile Release — Final Report (Devin)

**Date:** 2026-12-03 · **Branch:** `release/website-three-apps` @ `ea2e104d` (pushed)

## iOS builds (workflow = run_number → CURRENT_PROJECT_VERSION)

| App | Version (Build) | Run | Status |
|-----|-----------------|-----|--------|
| Yala Rider | 1.0.1 (45) | #45 tag `rider-v1.0.1` | ✅ success — TestFlight upload step ran |
| Yala Driver | 1.0.1 (22) | #22 tag `driver-v1.0.1` | ✅ success — TestFlight upload step ran |
| Yala Delivery | 1.0.1 (14) | #14 tag `delivery-v1.0.1` @ `ea2e104d` | ✅ success — archive, IPA export, **Upload to TestFlight: success** |

Note on delivery build number: CEO requested "(4)"; run #4 was cancelled at queue
(workflow pointed at dead `macos-14` label — jobs died in ~2s) and run numbers
cannot be reused. First green delivery 1.0.1 build = #14 (still > previous TF
build 3 — acceptable). Run #13 (`ea2e104d`, workflow_dispatch) proved the full
pipeline green end-to-end: archive ✅, Pods-signing fix ✅, IPA export ✅ —
but its "Upload to TestFlight" step skipped: the `type: boolean` input makes
`inputs.upload_testflight` a boolean, and `boolean == 'true'` string-compare
evaluates false on dispatch events. Re-pushed tag `delivery-v1.0.1` at `ea2e104d`
→ `push` event satisfies the first condition branch unconditionally.

### Delivery iOS workflow bugs found & fixed (each verified by next run progressing further)
1. `runs-on: macos-14` → no runner allocation (instant cancel) → `ad5f4b63` → `macos-26`.
2. Missing `npm ci` in `frontend/` → react-scripts `ajv/dist/compile/codegen` unresolved → `cb373892` added step.
3. `delivery-app` missing `typescript` devDep → `cap sync ios` "Could not find installation of TypeScript" → `11f74df2` added `typescript@^5.9.3` + lockfile.
4. `archive | xcpretty` — xcpretty absent on macos-26 → exit 127 → `66cb5e90` removed pipes.
5. `exportArchive` `destination=upload` → "Failed to Use Accounts" (no Apple ID on runner) → `ea2e104d` → `export` + altool upload (matches rider/driver).
6. `workflow_dispatch` uploads unreachable: `inputs.upload_testflight == 'true'` fails for boolean inputs (boolean vs string comparison) → only `push`/tag events upload. Follow-up fix recommended: change condition to `inputs.upload_testflight` (truthy) — not committed now to avoid another auto-dispatched run mid-flight.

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
- Delivery iOS queue-cancellations are explained: an external automation dispatches a `workflow_dispatch` run on **every branch push**, and the workflow's `concurrency: ios-delivery-<ref>` + `cancel-in-progress: true` kills the previous queued/running job. My rapid fix-pushes were cancelling each other's runs — not an external actor. Rule going forward: one push, wait for the run to finish, then push the next fix.
- Play: if the 5% staged 39/54/15 rollout is live, halt it and upload the 40/55/16 AABs (they contain the same versionName bumps + the missing P1/P2 UI).
- On-device checks (startup timing, ride→dispatch, iPhone install via TestFlight) need physical devices.
