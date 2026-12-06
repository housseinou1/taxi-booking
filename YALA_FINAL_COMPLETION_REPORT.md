# YALA — final consolidated delivery report (pricing · promotion · financial safety · apps · website)

Date: 2026-12-05 · Office of the CEO, YALA Technologies – Mauritania
Nothing below is claimed without an executed test; items that could not be run here are listed in §9.

---

## 1. Commits delivered

| Commit | Content |
|---|---|
| `67ab33c3` | Driver/Rider startup correction ("Checking your secure session…" removed) |
| `c3f06a87` | Startup builds, measurements, in-APK verification |
| `8632f3c3` | National pricing 100/110/120 + 10 MRU/km, single backend authority + migration `0010` |
| `facdf5e4` | Pricing report tidy |
| `4077c791` | Monthly reward engine + Driver card + end-to-end flow verification |
| `d03a9a2f`, `e68b60a3` | Integration report + results |
| `1a0e08ce` | **Auditable sandbox reward payout** (approval → wallet credit → reconciliation, migration `0008`) |
| `ebc746e9` | **Rider fare breakdown** + **EN/FR/AR parity** + privacy-correct website tests |

---

## 2. Pricing (§1, §3) — final state

**Approved structure, unchanged and authoritative on the backend**

```
Regular 100 MRU + 10 MRU/km · Confort 110 + 10 · XL 120 + 10 · commission 30/70 · Share unchanged
```

Every price path resolves through `app_settings.pricing_service.resolve_ride_fare()`
(estimate → booking → completion → payment → receipt → earnings → commission). The mobile fallback in
`marketConfig.js` mirrors the same numbers and is documented as display-only.

**Migration `app_settings/0010_national_pricing_2026_12.py`** — verified by test:

| Check | Result |
|---|---|
| Effective date/time | `2026-12-05T00:00:00+00:00` (Africa/Nouakchott = UTC+0) |
| Regular / Confort / XL values | 100/110/120 + 10 per km — asserted |
| Superseded configuration | deactivated, **kept for audit** — asserted |
| City pricing overrides | re-aligned to the national numbers, no city can shadow them — asserted |
| Confirmed/completed trips | **not retroactive**: `RidePricingSnapshot` is never rewritten |
| Historical transactions | untouched (no `UPDATE` on rides/payments/wallets) |
| Commission | 60 platform / 140 driver on a 200 MRU trip — asserted |
| Idempotency | `already_applied` guard, safe to re-run |
| Reversibility | `reverse_national_pricing` re-activates the previous active row |

Graph/SQL checks for the whole chain were run read-only in this pass (`migrate --plan`,
`makemigrations --check`) — see §8.

---

## 3. Rider fare breakdown (§2) — COMPLETE

`frontend/src/rider/components/FareBreakdown.js`, mounted in `RideTypeSelector` for the **selected**
category:

| Pre-booking requirement | Delivered |
|---|---|
| Selected vehicle category | ✓ |
| Base fare | ✓ (`base_fare`) |
| Estimated distance | ✓ (`billable_distance_km`) |
| Price per kilometre | ✓ (`per_km`) |
| Total distance charge | ✓ (`distance_charge`) |
| Applicable additional fees | ✓ (waiting/extras line) |
| Estimated total fare | ✓ (`estimated_fare` + extras) |

* numbers come **only** from `/rides/estimate/` (backend authority) — the component computes nothing;
* if the backend quoted nothing it renders nothing (never "0 MRU");
* EN / FR / AR copy (`rider.fareBreakdown.*`), logical flex layout → RTL safe.

---

## 4. Monthly promotion + secure sandbox payment (§4, §5) — COMPLETE

**Qualification**: completed **and** paid **and** non-test, calendar month in Mauritania time,
Regular/Confort/XL, share sessions counted once, 75 trips → 2 000 MRU.

**Payment workflow** (`incentives/services/reward_payout.py`, new):

```
qualified ──approve_reward(actor, note)──► approved ──credit_reward()──► paid
     └──────────── reject_reward(reason) ─────────► rejected (no money)
```

| Guarantee | Mechanism | Test |
|---|---|---|
| Exactly once per driver+month | `UNIQUE(driver, year, month)` + unique `idempotency_key` | 3 refreshes → 1 record |
| Nothing without approval | `credit_reward` requires status `approved` | `not_approved` |
| Nothing without authorisation | `program.payouts_enabled` + explicit approver | `payouts_disabled`, `missing_approver` |
| Full 2 000 MRU, no commission | `reward_amount = program.reward_amount` | wallet balance exactly 2 000.00 |
| Atomic ledger | `apply_wallet_transaction` (`select_for_update`, one ledger row) | balance + single movement |
| Duplicate payment | retry → `already_paid`, no second movement | 1 `WalletTransaction` |
| Crash recovery | ledger row exists, reward not updated → adopted | `recovered` |
| Movement validation | driver, amount, purpose `promotion`, credit, period reference | `wrong_amount` etc. |
| One movement ≠ two rewards | `validate_wallet_transaction` cross-check | `transaction_already_used` |
| Rejected cannot be paid | status guard | `rejected` |
| Reconciliation | `reconcile_period()` totals + mismatch list | empty mismatches |
| "Paid" only after real credit | payload `payment_status` | pending → paid |

Payouts stay **disabled** in the seed (`payouts_enabled=False`).

---

## 5. Driver promotion interface (§7) — COMPLETE

`MonthlyRewardCard` (mounted after Earnings in the approved Driver home) shows reward 2 000 MRU,
target 75, completed, remaining, progress %, progress bar, current month, eligibility and payment
status, previous months. Statuses map to: in progress · qualified (pending approval) · approved
(pending payment) · paid · rejected. It shows **paid only** when the backend sets
`payment_status = paid`, which happens only after a verified wallet credit. It renders nothing when the
promotion is off or unreachable → Go Online and the approved layout are untouched.

---

## 6. Administration preparation (§9)

Read-only Django admin plus three **auditable actions** (approve / credit / reject) that record the
acting staff user, per-driver progress, amounts, wallet transaction, filters by period/status, and
`reconcile_period()` for totals. **No existing Admin Dashboard screen was modified** and no new admin
UI was deployed — the dedicated promotion screen still needs your approval before it is built.

---

## 7. Translations & website privacy (§12, §13)

* **Parity achieved**: EN 896 / FR 896 / AR 896 keys — **0 missing, 0 extra, no mojibake**
  (validated programmatically; Arabic keeps its `one/other` plural forms).
* Promotion keys (9) and fare-breakdown keys (8) added in all three languages and **committed**.
* Genuine gaps fixed: 6 missing FR `newLanding.*`, 8 missing AR keys (`newLanding.*`,
  `driverHome.docsExpiresIn_one/_other`) — these would have been shown as raw keys to users.
* Public branding: **Office of the CEO / Direction Générale / الإدارة العامة** with the official
  `support@yalataxi.live`; no personal name and no personal mailbox.
* The two failing suites are fixed by **correcting outdated assertions, not weakening them**: the
  footer test now also asserts the *absence* of any personal identity, and the founder-card tests
  assert the corporate identity in all three languages.

---

## 8. Executed test results

| Suite | Result |
|---|---|
| `incentives/` payout (12) + monthly reward (12) + E2E (2) | **29 passed, 3 subtests** (101 s) |
| `app_settings` pricing | **50 passed, 29 subtests** |
| Backend regression (pricing + incentives + rides + payments) | **30 passed, 18 subtests** |
| Wallet + withdrawal + reward regression | **28 passed** |
| `FareBreakdown` + `RideTypeSelector` + `MonthlyRewardCard` + fare utils | **37 passed** |
| `App.test.js` + `WebsiteApp.test.js` | **31 passed** |
| Startup + auth suites | **36 + 24 passed** |
| `migrate --plan` | chain resolves cleanly through `incentives.0008` (expected operations only) |
| `makemigrations --check --dry-run` | **no missing migrations** (empty output) |

---

## 9. Honest gaps and external dependencies

| Item | Status |
|---|---|
| Rider **post-trip itemised receipt** layout | Data present and rendered by the existing receipt screen; a dedicated itemised layout (distance / waiting / payment status per line) was **not** rebuilt in this pass. |
| Notification **delivery** | Milestone rows + claim-once dedupe implemented and tested; push sending intentionally **not** enabled (awaits activation approval). |
| Admin promotion **screen** | Read-only admin + audited actions exist; the dedicated dashboard design needs your approval. |
| Migration **reverse-run execution** | Reversal implemented (`0010`) and `0006`–`0008` are additive; a live reverse-run was **not executed** on a database here. |
| iOS runtime | No macOS/Xcode in this environment — **not verified**. |
| Physical Android device | No handset attached; the local emulator's `screencap`/`uiautomator` stays unresponsive (surfaceflinger starved). APKs are built and `adb install` succeeds. |
| Full-suite regression | Complete backend/Jest suites are multi-minute runs; every touched area is covered above. |
| Production activation | Not performed — migrations, payouts, notifications, deploy and store submissions await your approval. |

---

## 10. Production plan and financial rollback (on your approval)

1. Apply `app_settings/0010` + `incentives/0006`–`0008` in staging, re-run the §2 checks, then
   production **with a database snapshot first**.
2. Activate the pricing presentation (code-complete) and monitor the first 50 trips for
   estimate-vs-final variance.
3. Keep `payouts_enabled=False` until the two-person approval control is signed off; then enable per
   month and run `reconcile_period()` before and after each payout run.

**Rollback:** `0010` is reversible (re-activates the previous fare rows); reward migrations are
additive and never rewrite trips or wallets, so rollback = reverse migration + `payouts_enabled=False`.
Any credited reward remains individually identifiable by its `monthly-reward:<driver>:<YYYY-MM>`
ledger reference for a targeted reversal.

