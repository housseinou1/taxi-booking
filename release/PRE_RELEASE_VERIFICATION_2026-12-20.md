# Pre-Release Consolidated Verification — 2026-12-20

Branch: `city/permanent-dedupe-live-contrast-20261217`
Scope: CEO pre-release checklist — emulator/iOS testing arrangement, swipe & availability sync, active-job protection, notifications, Driver Documents preview, Driver/Rider/Courier account management & removal.
Constraint honored: **no existing business rules were changed.**

---

## 1. Android emulator testing problem — RESOLVED

**Root cause** (documented in `release/YALA_DRIVER_DEVICE_VERIFICATION_2026-12-06.md`): the emulator harness works (AVD `devin_driver`, `adb reverse`, CDP driving), but `frontend/src/apiConfig.js` discarded `REACT_APP_API_URL`/`REACT_APP_WS_URL` on native (Capacitor) builds, and `rememberWorkingApiBase` refused local-network API URLs — so native apps could never reach the local/staging API.

**Fix applied:**
- `frontend/src/apiConfig.js` — when `REACT_APP_API_URL` is a local-network URL, it is now honored on native builds (early-return in `getApiCandidates`/`getWsCandidates`); `rememberWorkingApiBase` accepts local URLs.
- `backend/taxi/taxi/settings.py` — DEBUG `CORS_ALLOWED_ORIGINS` now includes `https://localhost` and `capacitor://localhost` for Capacitor webviews.
- Coverage added in `frontend/src/apiConfig.test.js` — all tests pass.

**Residual gate:** prior requirement states emulator runs do not satisfy physical-device QA sign-off — a physical Android run is still required before production approval.

## 2. Native iOS testing — ARRANGED (awaiting credentials)

Local iOS testing is impossible on Windows (no macOS/Xcode). The repo already contains the full path:

- `.github/workflows/ios-driver.yml` / `ios-rider.yml` / `ios-delivery.yml` — `macos-26` runner, workflow_dispatch + tag triggers, `upload_testflight` input (default true).
- Required repo secrets: `IOS_DISTRIBUTION_CERT_BASE64`, `IOS_DISTRIBUTION_CERT_PASSWORD`, `IOS_KEYCHAIN_PASSWORD`, `IOS_{DRIVER,RIDER,DELIVERY}_PROVISIONING_PROFILE_BASE64`, `IOS_{...}_PROFILE_NAME`, `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY_BASE64`.

**Action needed from CEO/DevOps:** configure the secrets, then trigger `workflow_dispatch` (GitHub UI or `gh auth login` + `gh workflow run ios-driver.yml -f upload_testflight=true`). No code changes required.

**Known issue:** the Rider app's App Store rejection (Guideline 2.1) remains unresolved and is independent of this pipeline.

## 3. Swipe-up / swipe-down + availability sync — VERIFIED

- Shared `frontend/src/rider/components/BottomSheet.js`: pointer-based gestures, 30px threshold, `computeNextState` collapsed↔half↔full. Used by rider, driver, and courier (`CourierBottomSheet`) dashboards.
- **Tests:** `BottomSheet.test.js` + `BottomSheet.property.test.js` — **31 tests pass**, including real pointer-gesture simulation (pointerdown/pointerup with `clientY` deltas), below-threshold rejection, and the Rider-home regression harness (swipe must open the sheet without auto-submitting a ride).
- Availability sync: `toggle_availability` (drivers/views.py) is idempotent and server-confirmed; frontend `toggleAvailability` uses a mutation-ref guard + request-id watchdog, so UI state always follows the server. Courier `PATCH /deliveries/driver/mode/` mirrors the same contract.

## 4. Active rides / deliveries not interrupted — VERIFIED

- Driver going offline during an active ride → backend 400 `{code: "active_ride"}`; courier disabling delivery mode with an active delivery → blocked the same way; frontend disables the toggle while a job is active.
- **Tests:** `taxi/drivers/test_availability.py` (7) and `deliveries/tests_courier_pilot_e2e.py` — pass.
- Lifecycle deactivation/removal is also dependency-gated: `dependency_report` blocks deactivate/remove/delete with HTTP 409 when active rides/deliveries/orders, pending payments, wallet balance, withdrawals, refunds or disputes exist — so an admin action cannot interrupt a live job either.

## 5. Incoming ride / delivery notifications — VERIFIED

- Driver: `send_ride_request_to_driver` (`taxi/rides/consumers.py:1009`) → `ride_request` WS event → handled in `DriverDashboardNew.js` (~line 1219), incl. `ride_request_expired`.
- Courier: `send_delivery_new_request` (`deliveries/websocket.py:115`) plus a poll-based fallback in `DeliveryCourierDashboard.js` (`seenOfferIdsRef`, ~lines 393–420) that rings DoorDash-style on fresh `requested` offers even without a socket event.

## 6. Driver Documents preview (text/html + secure viewer) — COMPLETE

- `AdminDocumentFileView` (`drivers/views_document_register.py:217`, route `admin/documents/<id>/file/`) streams via `serve_stored_document` (`taxi/media_security.py`): magic-byte MIME sniffing (JPEG/PNG/PDF/WEBP), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, safe filenames. A `text/html` response is no longer possible.
- Frontend: `documentBlob.js` fetches as authenticated blob and **rejects JSON/text payloads**; `SecureDocumentViewer.js` renders PDF (pdfjs canvas) and images in-dashboard with zoom/rotate/fullscreen/pages/download. Wired into DriverProfileModal, DriverDetailsDrawer, CourierDetailsDrawer, RiderDetailsDrawer.
- `views_documents.py` admin doc actions migrated from `IsAdminUser` to `HasAdminModule` with scope/verify guards.
- **Tests:** `test_document_register.py`, `test_media_security.py`, `SecureDocumentViewer.test.js` — pass.

## 7. Driver / Rider / Courier account management & removal — COMPLETE

New `backend/taxi/account_lifecycle/` app (in `INSTALLED_APPS`, mounted at `admin/accounts/`):

- `AccountRecord` status overlay (active/suspended/deactivated/removed), suspension windows, removal archive, `identity_hold` (email/phone/national_id) blocking re-registration; `AccountAuditEvent`; `AccountDataRequest`.
- Endpoints: detail, history, archives/<domain>, dependencies, suspend, reactivate, deactivate, remove, permanent-delete, anonymize, edit.
- Semantics: CEO-only remove/anonymize/permanent-delete; permanent delete + anonymize require admin password + typed confirmation ("PERMANENTLY DELETE" / "ANONYMIZE"); dependency gate (409) protects active work; removal archives the record and excludes the user from operational lists (`exclude_removed_user_ids`); notifications EN/FR/AR.
- Frontend: `AccountActionsMenu` (full dialog suite) inside Drivers/Riders/Couriers management tables; `AccountArchivesPage` at `/admin/{drivers,riders,delivery}/archives`; EN/FR/AR translations present.

**Fixes applied this session:**
- `account_lifecycle/services.py` — removed `go_online` from the `rejected`/`pending_approval` restricted-action sets. The new hook had been short-circuiting the canonical "Driver must be approved before going online" rule (400) with a 403 suspension response — a business-rule regression, now reverted; suspended/removed/deactivated overlays still block correctly.
- `frontend/src/admin/AdminDashboard.js` — the legacy `/admin/classic` "Delete Driver" button now collects the typed confirmation + admin password + optional reason and sends them in the DELETE body (`callAdminApi` DELETE branch now forwards a body). Previously it would have silently failed under the new CEO-confirmation requirement.
- `ComplianceGovernanceCenter.js` + `complianceGovernanceApi.js` — new **Deletion Requests** admin tab for the legal app's `AccountDeletionRequest` queue (list, status filter, verify / process / reject with notes) backed by the existing `legal/admin/account-deletion/` endpoints.
- `frontend/jest.config.js` — added `resetMocks: true` to match the CRA runner semantics the suites assume (fixes a leaked-mock false failure under `npx jest`).

## 8. Verification suite results

**Backend — supported environment (`.release-test-venv`: Python 3.12.10 + Django 4.2.30, exact codex-freeze package set, `DJANGO_DEBUG=True`):**

- **Full suite: 1306 passed, 0 failed** (+174 subtests) in ~21 min — `tests/` + `account_lifecycle/tests.py` + `taxi/drivers/tests/`.
- The earlier 6 "environmental" failures are conclusively resolved: the 5 Django-admin template-copy crashes were the Django-4.2/Python-3.15b1 incompatibility (gone on 3.12) and the Hypothesis `too_slow` was a flake.
- One real product bug was found and fixed during the port: `CertificatePrintOrder.receipt_number` was `unique + default ""`, so every second unpaid order collided on `""` — now nullable (migration `academy/0014`), issued receipts stay unique.
- Stale test expectations updated to the CEO-approved behavior (Dec-5 fare table 100+10/km, CV price 300 MRU, certificate purchase/verify endpoint moves, service-gated issuance and entitlement grants, `admin_action` audit naming, idempotent document re-review, national-ID image rule). Timezone/env flakes hardened (`timezone.localdate()` fixtures; `override_settings` for `CASHLESS_POLICY_ENFORCED` and Moosyl sandbox creds so local `.env` can't flip assertions).

**Frontend** (`npx jest`): apiConfig, SecureDocumentViewer, DriversManagement (25), RidersManagement, CouriersManagement, BottomSheet + property (31), courierModernization, DriverWalletCashOut, appUpdate (21), RiderHamburgerMenu — **all pass**.

## 9. Outstanding items before release approval

1. **Physical Android device QA** — emulator fixes verified; physical run still required for sign-off.
2. **iOS TestFlight** — add repo secrets + trigger `workflow_dispatch` (section 2); `gh` CLI on this workstation is unauthenticated so secret presence could not be verified.
3. **Rider App Store rejection (Guideline 2.1)** — mitigation shipped: discoverable in-app "Delete account" entry in the rider hamburger menu (EN/FR/AR) linked to the public deletion page, matching the driver/courier apps; reviewer needs a working test account + fresh screenshots at resubmission.
4. **Deploy-time migrations** — apply `account_lifecycle/0001`, `academy/0014` (receipt_number) and `correspondence` tables; confirm `token_blacklist` migrations ran.
5. ~~Legal self-service deletion path~~ — **DONE**: `perform_account_deletion` now delegates to `account_lifecycle.self_service_anonymize` (dependency gate, archive snapshot, identity hold, session revocation, audit); call sites restore request status on `LifecycleError`.
6. ~~Test interpreter~~ — **DONE**: suite runs green on Python 3.12.10 (`.release-test-venv`); recommend CI pin to ≤3.14.
