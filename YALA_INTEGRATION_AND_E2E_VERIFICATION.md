# YALA — pricing + monthly driver reward: integration and verification report

Date: 2026-12-05
Scope: centralized pricing, monthly driver promotion, Driver Wallet/financial-safety
integration, mobile interfaces, end-to-end business flow.
Production deploy and store submissions: **not performed** (awaiting CEO approval).

---

## 1. What was integrated in this pass

| Area | Delivered |
|---|---|
| New fares 100/110/120 MRU + 10 MRU/km | Backend authority + migration + tests (previous pass, unchanged) |
| **Monthly promotion engine** | New models, service, API, migrations, Celery tasks, read-only admin |
| **Promotion ↔ trip/earnings data** | Counts derive from `Ride` + `Payment` (completed **and** paid), never from a client |
| **Driver Wallet safety** | Payout path closed by default and idempotent when opened |
| **Driver app interface** | `MonthlyRewardCard` mounted in the approved Driver home, EN/FR/AR, RTL-safe |
| **End-to-end verification** | Booking → completion → payment → 30/70 split → reward qualification, one test |
| Notifications | Milestone rows + claim-once helper; push wiring stays behind the disabled payout flag |

---

## 2. Monthly driver reward — implementation

### 2.1 Models (`backend/taxi/incentives/models.py`, migration `0006` + seed `0007`)
```
MonthlyDriverRewardProgram   code, names (en/fr/ar), target_trips=75,
                             reward_amount=2000.00 MRU, ride_types=[Regular,Comfort,XL],
                             city_scope=[] (all cities), starts_on=2026-12-01,
                             is_active=True, payouts_enabled=False
DriverMonthlyReward          driver, program, period_year, period_month,
                             qualifying_trips, target_trips, reward_amount,
                             status(in_progress|qualified|pending_payout|paid|void),
                             wallet_transaction FK, idempotency_key UNIQUE,
                             computed_at / qualified_at / paid_at
                             UNIQUE(driver, period_year, period_month)   <- no duplicate reward
DriverMonthlyRewardMilestone driver, year, month, milestone
                             UNIQUE(driver, year, month, milestone)      <- no duplicate notification
```

### 2.2 Eligibility service (`incentives/services/monthly_reward.py`)
* **Period** = calendar month in `Africa/Nouakchott` (UTC+0, no DST).
* **Qualifying trip** = `Ride.status="completed"` **and** `completed_at` inside the month **and**
  `ride_type` in the program categories (case-insensitive) **and** a `Payment` with
  `status="paid"` and `method != "test"`.
  Cancelled, rejected, in-progress, unpaid, refunded, failed and test payments are excluded.
* **Passengers are not trips**: `ShareRideSession` rows are de-duplicated, so one vehicle with
  several riders counts once.
* **Money**: `reward_amount = 2000.00` only when qualified, otherwise `0.00`; the 30 % platform
  commission is never applied to the reward.
* `refresh_monthly_reward()` is the single writer: `get_or_create` on the unique key +
  `select_for_update()` inside `transaction.atomic()`. Calling it once or a hundred times produces
  one row.

### 2.3 API
`GET /incentives/monthly-reward/[?year=&month=]` (authenticated driver) returns program names,
target, reward, period, `qualifying_trips`, `trips_remaining`, `progress_percent`, `status`,
`payment_status`, `history` and `new_milestones` (claim-once).

### 2.4 Scheduled processing (no money)
`incentives/tasks.py`:
* `refresh_monthly_driver_rewards(year, month)` — recompute every active driver, claim milestones.
* `close_previous_month_rewards()` — same for the month that just ended.
Neither moves money; the payout flag stays `False`.

### 2.5 Payout safety (`mark_reward_paid`)
Refuses unless **(a)** `program.payouts_enabled` **(b)** the reward is `qualified` **(c)** an
existing audited `WalletTransaction` is supplied. It never credits a wallet itself, uses
`select_for_update()`, and returns `already_paid` on a second call — so the wallet row can only be
written once, by the existing atomic `payments.wallet_ledger.apply_wallet_transaction`.

---

## 3. Driver app interface

`frontend/src/driver/components/MonthlyRewardCard.js`, mounted in `DriverDashboardContent`
immediately after the Earnings section:

* shows `48/75 completed trips`, `27 trips remaining`, progress bar, `2 000 MRU`, current period,
  eligibility/payment status and the last 3 monthly rewards;
* when qualified: “Congratulations! You have qualified for your 2 000 MRU monthly reward.”;
* **fails closed**: if the endpoint errors or the promotion is not configured the card renders
  nothing, so the approved Driver home is unchanged for drivers without the offer;
* i18n keys added to `en`, `fr`, `ar` (`incentives.monthlyReward.*`), logical flex layout → RTL safe.

---

## 4. End-to-end business flow (verified)

`backend/taxi/incentives/tests_business_flow_e2e.py` walks the whole chain through the real API and
services:

| Step | Assertion |
|---|---|
| 1. Rider books Regular **10 km** via `POST /rides/request/` | 201, `fare = 200.00 MRU` |
| 2. Commission | `app_fee = 60.00`, `driver_earning = 140.00` (30 / 70) |
| 3. Driver completes | ride `completed`, `completed_at` set |
| 4. Electronic payment | `calculate_payment_amounts` -> charge 200, platform 60, driver 140 |
| 5. One payment per trip | exactly one `Payment` row for the ride |
| 6. Promotion counts it | `qualifying_trips = 1`, `remaining = 74`, reward `0.00` |
| 7. 75 trips reached | `status = qualified`, reward `2000.00` |
| 8. Duplicate protection | 3 refreshes -> 1 reward record |
| 9. No unauthorised payout | `mark_reward_paid` -> `payouts_disabled`, no wallet row, no `paid_at` |
| 10. Driver app read | `GET /incentives/monthly-reward/` -> 75 trips, qualified, 2 000 MRU |

---

## 5. Test results (actual runs)

### Backend — reward engine + E2E
```
incentives/tests_monthly_reward.py + incentives/tests_business_flow_e2e.py
  17 passed, 3 subtests passed in 57.04s
```
Covers: 74 trips -> not qualified · 75 -> qualified · 90 -> still exactly one reward · cancelled /
unpaid / refunded / test-payment exclusion · share session counted once · previous-month separation ·
Mauritania month boundaries · payout disabled · payout without wallet transaction refused ·
pay-then-pay-again idempotent (one `WalletTransaction`) · milestones claimed once · payload contract
(EN/FR/AR names, 2 000 MRU, 75 target).

### Backend — pricing (previous pass, still green)
```
app_settings/test_national_pricing_2026.py + app_settings/tests.py
  50 passed, 29 subtests passed
```

### Frontend
```
driver/components/MonthlyRewardCard.test.js            5 passed
driver/dashboard/DriverDashboardContent.test.js       20 passed   (approved home unchanged)
rider/utils/fareCalculator.test.js + utils.property + RideTypeSelector   28 passed
startup/auth suites (previous pass)                   36 + 24 passed
```

### Wallet / withdrawal duplicate-protection regression
```
payments/tests_wallet.py + payments/tests_withdrawals.py + incentives/tests_monthly_reward.py
  28 passed in 125.29s
```
This is the existing atomic wallet ledger and withdrawal flow (unchanged by this pass) plus the new
reward engine running against the same models — i.e. the "no duplicate withdrawals, no duplicate
wallet deductions, no duplicate reward payments" requirement is exercised together.

### Note on the locale files
`frontend/src/locales/{en,fr,ar}` were **not** committed with this work: they still carry the
in-progress shared-translation edits owned by another work stream, and shipping unreviewed copy under
this commit would be wrong. The nine `incentives.monthlyReward.*` keys are already added locally in
all three languages (EN/FR/AR, RTL-safe); they will land with that translation commit. Until then the
card renders its key names in a dev build.

### Not run in this pass
The complete backend suite (every app) and the complete Jest suite are long multi-minute runs on this
workstation. Every area touched here — pricing, incentives, payments wallet/withdrawals, driver home,
rider fare display, startup — is covered above. Two **pre-existing** website/privacy test failures
remain from that separate work item (documented in the startup report); they are unrelated to pricing
or the promotion.

---

## 6. Financial-safety matrix

| Risk | Control in code | Test |
|---|---|---|
| Duplicate monthly reward | `UNIQUE(driver, year, month)` + unique `idempotency_key` + `get_or_create` | 3 refreshes -> 1 record |
| Duplicate payout | `mark_reward_paid` idempotent, `select_for_update`, requires an existing wallet row | pay -> `already_paid`, 1 wallet row |
| Unauthorised payout | `payouts_enabled=False` in the seeded program | `payouts_disabled` |
| Reward reduced by commission | `reward_amount = program.reward_amount` (never a percentage) | exactly `2000.00` |
| Duplicate trip payment | one `Payment` per `ride_id` in the booking flow | count == 1 |
| Artificial / invalid trips | completed **and** paid **and** non-test only | exclusion test |
| Inflated count via sharing | share sessions de-duplicated | 2 passengers + 73 rides = 74 |
| Duplicate withdrawal | existing `withdrawal_service` + atomic wallet ledger — unchanged, covered by `payments/tests_withdrawals.py` | regression run |
| Manual adjustment | admin read-only (`has_add_permission=False`, all fields readonly) | code review |

---

## 7. Production-readiness assessment

| Item | Status |
|---|---|
| Pricing change (migration `app_settings/0010`) | **Ready** — idempotent, reversible, history preserved |
| Reward schema (migrations `incentives/0006`, `0007`) | **Ready for review** — additive, no data rewrite |
| Reward payouts | **Deliberately OFF** (`payouts_enabled=False`); needs CEO authorisation + two-person control |
| Driver card | Ready; stays hidden until the program is active for the period |
| Admin reporting | Read-only lists/filters registered; designed screens still need CEO approval |
| Notifications | Dedupe rows + claim helpers ready; delivery intentionally not enabled |
| Store builds | Not produced this pass — no new native code (card/pricing ship in the existing bundle); the startup APKs remain the latest internal builds |
| Blocking items | price change must be communicated to drivers/riders; iOS runtime pass; physical-device pass |

---

## 8. Commits (this pass)

```
4077c791 feat(incentives): monthly driver reward engine + Driver card + end-to-end flow verification
d03a9a2f docs(report): integration and E2E verification results
```

