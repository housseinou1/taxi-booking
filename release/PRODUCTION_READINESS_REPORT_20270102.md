# YALA TECHNOLOGIES – MAURITANIA SUARL

## Final Production Readiness Report — 2 January 2027 UTC

**Branch:** `feat/hr-correspondence`  
**Verified head:** `9cd3146d4` (`test(frontend): align stale assertions and block empty folded queries`)  
**Production:** `https://www.yalataxi.live` / `https://api.yalataxi.live`  
**Decision requested:** approval for deployment, pending-registration archival, and subsequent mobile store submissions.

---

## 1. Scope actually reviewed

The new deploy work is the five-commit delta after the last production-synced auth correction (`5073e8dc0..9cd3146d4`):

- `74c713e8c` — temporary customer booking phone-verification waiver
- `e67a3542a` — complete user-facing i18n routing and FR/AR coverage
- `646ccecc9` — Registration Archive backend and Admin UI
- `7784acde0` — remaining language leaks, screenshot evidence, Jest runtime correction
- `9cd3146d4` — stale-test realignment and empty folded-query fix

This delta contains **473 paths**: 29 backend, 351 frontend, and 93 release/verification artifacts. The repository-wide `origin/main..HEAD` diff is much older and larger because this long-running branch includes previously approved work and generated app bundles; it should not be used as the file-sync list. Deployment should sync only the reviewed application files.

Backend files are limited to the phone waiver, registration archives, archive exclusions/statistics, and required status/migration changes. Frontend payment screens contain i18n string swaps only; no pricing, commission, wallet, settlement, or payment-provider logic changed.

---

## 2. Production access, backup, and rollback readiness

### Access and service state

- SSH access to the production host is working.
- Host: `marketplace-s-1vcpu-2gb-fra1`.
- All 9 containers were up: `django`, `django-replica-1`, `django-replica-2`, `celery-worker`, `celery-worker-2`, `celery-beat`, `nginx`, `postgres`, `redis`.
- Public site returned HTTP 200; `/health/` returned HTTP 200.

### Existing backup chain verified

- Encrypted backups exist under `/home/yala/backups/daily/` and pre-deploy dumps under `/var/backups/yala/postgres/`.
- GPG backup key is present; nightly cron is configured.
- Latest verified encrypted DB dump: `/home/yala/backups/daily/yala_db_2026-12-22_14-39-26.sql.gz.gpg`
- SHA-256: `c5de2592c40b0687a0aa8552926867f0b072b6c0ca18a8ac07bcefe20902f784`
- Decryption succeeded; `gunzip -t` succeeded; 254 data statements were present.
- The dump was restored into a scratch PostgreSQL database and verified, then the scratch database and temporary plaintext dump were removed.
- Restored backup counts: 42 users, 26 driver profiles, 31 payment records, 17 wallet accounts, 120 rides. These are lower than current live totals because the backup predates newer live records.

### Required immediately before deployment

A **new timestamped encrypted backup** must still be taken at deployment time; the verified 22 December backup is proof that the mechanism works, not the pre-migration backup for this release.

Deployment preflight should:

1. Create a fresh `pg_dump | gzip` and encrypt it with the existing GPG backup key.
2. Record file path, byte size, and SHA-256.
3. Restore it to a scratch database and compare table counts.
4. Back up the frontend build, nginx config, and current Django image tag.
5. Record the live totals below before migrations or cleanup.

### Current live financial/account baseline

| Record | Current production total |
|---|---:|
| Users | 47 |
| User types | 15 rider, 30 driver, 2 admin |
| Rides | 133 |
| Deliveries | 29 |
| Wallet accounts | 19 |
| Wallet balance total | 9,958.86 MRU |
| Wallet transactions | 16 |
| Payment records | 31 |
| Payment gross amount | 4,400.93 MRU |
| Payment statuses | 22 paid, 4 refunded, 5 pending |
| Withdrawal requests | 0 |
| Refund requests | 4 |

### Rollback procedure

If rollback is required:

1. Stop writers and restore the pre-deploy Django image tag.
2. Restore the pre-deploy frontend bundle and nginx configuration.
3. If the four new migrations must be reversed, restore PostgreSQL from the verified timestamped dump created immediately before deployment.
4. Verify `/health/`, the live account totals, payment totals, wallet total, and the three application surfaces.
5. Do not delete or overwrite the pre-deploy dump or images.

---

## 3. Pending-registration archive inventory

Current production status totals:

| Domain | Pending status | Count |
|---|---|---:|
| YALA Rider | `pending` | 3 |
| YALA Driver | `pending` | 16 |
| YALA Driver | `pending_review` | 2 |
| YALA Delivery courier | `pending` | 1 |

**Registrations to archive:** 22 role-registrations  
**Unique user accounts affected:** 21

One account has both a pending driver registration and a pending courier registration. Every affected driver account currently has an approved rider role; one also has an approved courier role. Archiving only the pending role preserves those approved roles.

Operational/financial-history check for the 21 affected accounts:

- Rides as rider: 0
- Rides as assigned/offered driver: 0
- Deliveries as customer: 0
- Deliveries as courier: 0
- Payment records: 0
- Wallets: only zero-balance wallets where present

Permanent deletion is therefore technically possible for some records later, but **no deletion should be executed during the initial archive cleanup** unless separately approved after review.

---

## 4. SMS-verification waiver verification

### Backend

- Production env already has `YALA_PHONE_VERIFICATION_REQUIRED=false`.
- Production code still blocks unverified customers in:
  - `deliveries/views.py` — unconditional delivery-order phone gate
  - `rides/views.py` — unconditional scheduled-ride phone gate
- The verified branch routes both through `phone_verification_required()`:
  - `backend/taxi/deliveries/views.py` — delivery request gate
  - `backend/taxi/taxi/rides/views.py` — scheduled-ride gate
- Immediate ride request has no customer phone-verification gate; it retains rider approval, integrity, restriction, legal acceptance, duplicate-open-ride, pricing, and payment checks.
- Backend tests cover both waived and required states, and confirm the waiver does not mark a phone as verified.

### Frontend

- Delivery checkout reads `/security/customer/verification/` and only opens the phone gate when the server says verification is required.
- Taxi booking confirmation has no unnecessary client-side phone gate; legal/location/account checks remain.
- A live unverified test rider reached the delivery order form in English, French, and Arabic with no warning, code field, or “send code” control: `release/verification-20270101/screenshots/rider-waiver-orderform-*.png`.

---

## 5. Language and visual verification

- 63 authenticated screenshots were captured across Rider, Driver, and Delivery in FR/AR/EN.
- Additional interactive captures cover menus, registration, settings, earnings, wallets, delivery flow, and waiver flow.
- Zero page errors were reported by the capture harness.
- Arabic RTL was verified across all three applications.
- All literal `tr()` keys were scanned against the three locale files; no missing literal keys remain.
- Driver earnings period/summary/chart labels, delivery categories, emergency-number labels, shell titles, ONLINE/OFFLINE labels, rider settings, and courier onboarding strings were translated.
- Frontend production build succeeded: `build/static/js/main.69bbc8f8.js` with only pre-existing warnings.

---

## 6. Test and regression result

- Final frontend result: **217/217 test suites passed**.
- The earlier four failures were stale tests against approved product changes, not live regressions:
  - city option order changed after Zouérat was added;
  - the Finance page no longer repeats a shell-owned subtitle;
  - the Fleet KPI no longer displays a pending-approval placeholder;
  - SEO assertions now enforce the approved exclusion of YALA Zawaj and founder-personal data.
- The randomized location-filter failure exposed one real edge case: a punctuation-only query folded to an empty string and matched every location. This was fixed and the property test now passes.
- Backend archive/lifecycle tests: 18/18 passed.
- Previously observed `WithdrawalsMonitoring` and random-seed flakes pass in isolation; no unresolved new regression remains.

---

## 7. Pricing, payments, approvals, and preservation checks

- Pricing/commission/payment constants have no unauthorized changes in the deploy delta.
- Production commission values verified:
  - Taxi: platform 0.3000 / driver 0.7000
  - Delivery: platform 0.2000 / courier 0.8000 / merchant 0.9000
- Production payment mode verified:
  - `PAYMENTS_LIVE_MODE=False`
  - `MOOSYL_ENVIRONMENT=sandbox`
  - Therefore live electronic payments remain disabled.
- Approval flows remain intact; archived registrations cannot be approved, restored records return to their prior pending state, and permanent delete is CEO-gated.
- Existing Admin Dashboard structure/design was not replaced.
- The independent YALA Zawaj platform/database remains untouched. Public taxi SEO now explicitly excludes Zawaj references per the approved separation.

---

## 8. Mobile release version verification

### Public store versions verified

Google Play public pages currently show:

- Rider **1.4.8** (updated 28 Dec 2026)
- Driver **1.4.8** (updated 30 Dec 2026)
- Delivery **1.2.3** (updated 30 Dec 2026)

Apple’s public lookup currently shows:

- Rider **1.4.7** (released 28 Dec 2026)
- Driver **1.5.0** (released 31 Dec 2026)
- Delivery **1.1.0** (released 31 Dec 2026)

Repository/tag evidence shows used build numbers:

- Android: Rider vc50, Driver vc66, Delivery vc24
- iOS: Rider b56 already used, Driver b38 released, Delivery b26 released

### Recommended next submissions

| App | Android next | iOS next |
|---|---:|---:|
| YALA Rider | **1.5.0 / versionCode 51** | **1.5.0 / build 57** |
| YALA Driver | **1.5.0 / versionCode 67** | **1.6.0 / build 39** |
| YALA Delivery | **1.3.0 / versionCode 25** | **1.2.0 / build 27** |

These include the already approved Driver earnings-display correction.

### Update-advertising check

The public `/health/app-version/` endpoint is safe: it reports only versions configured as published and did not advertise the next unreleased versions. However, its current `app_release_meta` values lag the public stores:

- Rider advertised 1.4.7 Android / 1.4.6 iOS while public stores show 1.4.8 Android / 1.4.7 iOS.
- Driver advertised 1.4.6 Android / 1.4.8 iOS while public stores show 1.4.8 Android / 1.5.0 iOS.
- Delivery advertised 1.2.2 Android / 1.0.9 iOS while public stores show 1.2.3 Android / 1.1.0 iOS.

After each new release becomes publicly available, the Admin update metadata should be set to that public version/build. It must not be set before publication.

---

## 9. Deployment package prepared

Deployment should include:

- customer ride/delivery phone-verification waiver;
- complete FR/AR/EN user-facing language corrections;
- Registration Archive backend + Admin UI;
- four migrations:
  - `account_lifecycle.0002_registrationarchive`
  - `authapp.0022_alter_user_rider_status`
  - `deliveries.0025_alter_driverdeliverysettings_courier_status`
  - `drivers.0029_alter_driverprofile_status`
- frontend bundle `main.69bbc8f8.js`;
- test and screenshot evidence;
- no payment-live activation and no Zawaj database operation.

## Recommendation

**Ready for deployment after the fresh timestamped backup/restore check.**  
Proceed only after CEO approval. The first production cleanup should archive the 22 pending role-registrations across 21 accounts while preserving approved roles, operational history, wallets, payments, and audit records.
