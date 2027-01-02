# YALA Production Verification Report — 2027-01-02

Deployment of `feat/hr-correspondence` to **www.yalataxi.live** completed and verified.

## 1. Source code

- Deployed head: `10150ab84` (+ mobile release prep `617a2f218`, pushed).
- Deployable backend delta was verified byte-exact: LF-normalized md5 manifest of all
  1,210 Python sources vs `/opt/yala/backend/taxi` showed **exactly 30 files** differing —
  precisely the approved changeset (account_lifecycle, authapp, cities, deliveries,
  operations, security, taxi.drivers, taxi.rides). Nothing extra, nothing missing.
- Frontend: production build `main.69bbc8f8.js` — content-identical rebuild of the
  CEO-approved artifact; now served by prod (`/static/js/main.69bbc8f8.js` → 200,
  index.html references it).

## 2. Database protection

- Fresh encrypted dump `yala_pre_archives_20270102T042218Z.sql.gz.gpg` (792K) — decrypted,
  gzip-verified, restored into a scratch DB (users 47 / drivers 29 / payments 31 /
  wallets 19 / rides 133 / deliveries 29), then dropped and temp files removed.
- Rollback points preserved:
  - Image tags `yala-*:pre-archives-20270102-042737` for all 6 python services.
  - Host source snapshot `/var/backups/yala/deploy-20270102/source-pre-deploy.tar.gz`.
  - Frontend snapshot `frontend-build-pre-deploy.tar.gz`.
  - Baseline totals `pre-deploy-totals.txt`.

## 3. Deployment

- 30 backend files installed; all 6 python images rebuilt; containers recreated, all healthy.
- 4 migrations applied: `account_lifecycle.0002`, `authapp.0022`, `drivers.0029`,
  `deliveries.0025` (`migrate` reports "No migrations to apply" after startup).
- Frontend build swapped in place (bind-mounted nginx volume).
- Post-deploy checks: site 200, API health 200, archive endpoints live (401 unauthenticated).

## 4. Phone-verification waiver — verified on prod

- `phone_verification_required()` returns **False** on prod (`YALA_PHONE_VERIFICATION_REQUIRED=false`).
- Deployed gates confirmed at `rides/views.py:174-176` + `:450-452` and
  `deliveries/views.py:292-294` — all routed through the flag; taxi and delivery
  bookings no longer require SMS verification.
- Waiver demo evidence (unverified rider reaching the order form in EN/FR/AR) committed
  in `release/verification-20270101/screenshots/rider-waiver-orderform-*.png`.

## 5. Registration archives — executed and verified

Revalidated immediately before archiving — inventory unchanged. Archived via the
`archive_pending_registrations` service (audited, restorable; actor: sakho@yala.mr):

| Domain | Archived | Result |
|---|---:|---|
| Driver | 18 | pending → archived (incl. 2 pending_review) |
| Rider | 3 | pending → archived |
| Courier | 1 | pending → archived |

- RegistrationArchive ledger: 23 rows — **22 active**, 1 restored (the restore
  verification below was re-archived), 0 deleted.
- Pending registrations remaining: **0** in every domain.
- Restore round-trip tested live: rider registration restored → pending → re-archived.
- Admin Dashboard "Pending actions" now shows 0 approvals for Driver/Rider/Courier.
- Screenshots: `release/prod-verification-20270102/archive-{drivers,riders,couriers,admin-dashboard}.png`.

## 6. Financials & data integrity — unchanged

| Metric | Pre-deploy | Post-cleanup |
|---|---:|---:|
| Users | 47 | 47 |
| Rides | 133 | 133 |
| Deliveries | 29 | 29 |
| Wallets | 19 / 9,958.86 MRU | 19 / 9,958.86 MRU |
| Payment records | 31 / 4,400.93 MRU | 31 / 4,400.93 MRU |

No accounts deleted; approved roles, wallets and history preserved.

## 7. Auto-update advertising — synced to public stores only

`app_release_meta` PlatformSetting updated; `/health/app-version/` verified live:

| App | Android advertised | iOS advertised |
|---|---|---|
| Rider | 1.4.8 (b50) | 1.4.7 (b55) |
| Driver | 1.4.8 (b66) | 1.5.0 (b38) |
| Delivery | 1.2.3 (b24) | 1.1.0 (b26) |

All match verified public store versions (Apple lookup: Rider 1.4.7, Driver 1.5.0,
Delivery 1.1.0). No unpublished version is advertised; the new releases will be added
only after they go public.

## 8. Mobile release preparation (no store submission)

- Android versionCode/versionName bumped: Rider 1.5.0/vc51, Driver 1.5.0/vc67,
  Delivery 1.3.0/vc25; `store-listings/metadata.json` aligned.
- All three `www` bundles rebuilt with deployed code and cap-synced into Android
  projects (rider `main.9c2c48eb`, driver `main.71352499`, delivery `main.c4f0ca2d`).
- iOS versions are injected from tags by the store-submit workflows; approved tags:
  `rider-v1.5.0-b57`, `driver-v1.6.0-b39`, `delivery-v1.2.0-b27`.
- AAB/IPA builds are produced by CI on tag push — pending your separate approval.

## 9. 90% merchant allocation — clarified

It is **not** a deviation from the approved commission rules. The delivery fee always
splits 20% YALA / 80% courier. The 90% applies only to *merchant goods orders*
(marketplace vertical): the merchant receives 90% of the goods subtotal, YALA takes a
10% marketplace commission on goods — the delivery fee still splits 80/20 to courier.
`payments/settlement_service.py:57-95`; prod `CommissionConfig` (delivery):
courier 0.80 / platform 0.20 / merchant 0.90 (goods only). No financial rules changed.

## 10. Preservation confirmations

- Commissions unchanged (taxi 30/70, delivery 20/80, merchant goods 90/10).
- `PAYMENTS_LIVE_MODE=False`; Moosyl sandbox. Admin Dashboard design preserved
  (Operations Console renders unchanged — see screenshot).
- YALA Zawaj untouched. New registrations continue through normal approval flows.
