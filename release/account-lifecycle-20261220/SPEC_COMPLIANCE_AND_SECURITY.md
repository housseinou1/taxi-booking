# Account Lifecycle & Platform Access Management — Spec Compliance & Security Verification

YALA TECHNOLOGIES – MAURITANIA SUARL · 2026-12-20
Implementation: `backend/taxi/account_lifecycle/` · `frontend/src/admin/accountLifecycle/` · integrations in drivers/riders/deliveries/merchants/authapp.

## Spec compliance matrix

| # | Requirement | Implementation | Evidence |
|---|-------------|----------------|----------|
| 1 | Actions dropdown on every driver/rider/courier row | `AccountActionsMenu.js` embedded in `DriversManagement`, `RidersManagement`, `CouriersManagement` tables | screenshots 02/04/05 |
| 1 | Menu items: View Profile, Edit, Suspend, Reactivate, Deactivate, Remove, Permanently Delete, History | All present (+ Anonymize); Reactivate shown conditionally for suspended/deactivated | screenshot 02 (FR) |
| 2 | Statuses: Pending Approval / Active / Suspended / Deactivated / Rejected / Removed — kept separate from approval & availability | `accountStatus.js` + `serialize_account` returns `account_status`, `approval_status`, `availability_status` independently | screenshot 01 (separate Account/Availability columns) |
| 3 | Suspension requires reason, start, optional end, notes, responsible admin | `_require_reason` (≥5 chars), `suspension_starts_at/ends_at`, `suspension_notes`, `suspended_by`; auto-expire via `_expire_if_needed` | screenshot 03 |
| 3 | Suspended cannot operate | `restriction_message` enforced at `rides:280` (ride_request), `rides:189` (ride_accept), `deliveries:289` (delivery_request), `courier_onboarding:684` (delivery_accept), `merchants/order_service:96` (order_place), drivers toggle | `test_suspend_requires_reason_and_blocks_operations` |
| 4 | CEO-only removal; revoke sessions; stop operations; remove from directories/dispatch; secure archive; preserve history; block unauthorized reactivation; block duplicate registration | `remove_account` is CEO-gated; `_revoke_sessions` blacklists outstanding JWTs; `_stop_work` clears availability/delivery mode; `exclude_removed_user_ids` filters operational lists; archive fields on `AccountRecord`; rides/payments/audit FKs untouched; `identity_hold` on email/phone/national_id enforced in `authapp/serializers.py` registration validators | `test_remove_archives_and_blocks_duplicate_registration` |
| 5 | Permanent delete: CEO, strong auth, reason, confirmation, relationship/dependency validation; no destructive delete when records must be retained | `permanently_delete_account`: `is_ceo` + `check_password` + typed `PERMANENTLY DELETE` + `dependency_report` (409 on active work) + `retained_records_exist` guard | `test_permanent_delete_requires_ceo_password_and_retains_history` |
| 5 | Separate controlled personal-data/anonymization workflow | `anonymize_account` (CEO + password + `ANONYMIZE`); user-facing `legal/AccountDeletionRequest` flow; admin queue tab in Compliance Governance Center | `admin/account-deletion/` endpoints + new UI tab |
| 6 | Dependency checks before deactivate/remove: active rides, deliveries, orders, pending payments, unpaid earnings, withdrawals, refunds/disputes, commissions | `dependency_report` returns blocking items → 409; new assignments already blocked by restriction hooks; financial records never erased, no confiscation | `test_deactivate_blocked_when_active_ride_exists` |
| 7 | User notification on suspend/deactivate/reactivate/remove via SMS/email/push, EN/FR/AR, reason + support contact, no admin notes | `notifications.py`: `send_push_to_user` + `send_sms` + `send_mail`; per-user language detection; `SUPPORT_CONTACT` included; notes never serialized to user | code read + unit coverage |
| 8 | CEO national scope; city managers city-scoped; role-based others; CEO-only permanent removal; backend+frontend enforcement; audit logs; no unauthorized direct API | All views: `IsAuthenticated` → `is_staff` → `admin_can_access_domain` (module) → `admin_can_manage_city`; `is_ceo` gates remove/delete/anonymize; staff/protected/self targets rejected; `AccountAuditEvent` + `log_from_request` audit trail | `test_city_or_unauthenticated_cannot_remove` |
| 9 | Archive views per department, filters: name, ID, phone, city, status, removal date, reason, admin; excluded from active lists | `GET admin/accounts/archives/<domain>/` with all filters; `AccountArchivesPage` at `/admin/{drivers,riders,delivery}/archives` | screenshots 06/07/08 |
| 10 | Mauritanian green/gold/red/white; professional menus/dialogs; destructive in red; desktop/tablet/mobile; EN/FR/AR + RTL | `accountLifecycle.css` (deep green `#10231a`, gold `#d7c27a`, danger `#b42318`); `is-danger` styling; `dir=rtl` handling; i18n keys in EN/FR/AR | screenshots 09 (AR RTL), 10 (mobile) |
| 11 | Preserve business rules; local testing; screenshots + security verification + test results for CEO | No pricing/commission/payment logic touched; suite results below; screenshots 01–10 | this document |

## Security verification performed

- **Authorization layering:** every `admin/accounts/` endpoint requires a staff user with the domain's admin module AND city scope; destructive actions additionally require `is_ceo`. Verified via `test_city_or_unauthenticated_cannot_remove`.
- **Strong auth on destructive ops:** admin password re-check + typed phrase; wrong password/phrase → `LifecycleError` 400.
- **Session revocation:** `_revoke_sessions` blacklists all outstanding JWT refresh tokens on deactivate/remove/anonymize.
- **Protected targets:** staff, superuser, protected accounts and self-targeting are refused (403/400).
- **Data safety:** anonymization overwrites PII but retains FK-linked history; permanent delete refuses when retention obligations exist.
- **Audit:** every action writes `AccountAuditEvent` (actor, reason, notes, prev/new status) + global `log_from_request` entry.
- **No admin-note leakage:** user notifications carry only the public reason + support contact.

## Regression fix applied during verification

`restriction_message` originally included `go_online` in the `rejected`/`pending_approval` blocked-action sets, which shadowed the pre-existing 400 "Driver must be approved before going online" rule with a 403 suspension response. Removed `go_online` from both sets so the canonical approval gate answers pending/rejected drivers; the lifecycle overlay still governs suspended/removed/deactivated accounts. Confirmed by `ToggleAvailabilityTests` — all pass.

## Test results

- `account_lifecycle/tests.py` — 6/6 pass
- `taxi/drivers/test_availability.py` — 7/7 pass (incl. pending-approval semantics restored)
- `deliveries/tests_courier_pilot_e2e.py`, `test_document_register.py`, `test_media_security.py`, driver suite — 159 passed overall; 6 failures are environmental only (Django 4.2 template-context copy on Python 3.15.0b1; one Hypothesis `too_slow` flake that passes in isolation)
- Frontend: `DriversManagement.test.js` (25), `RidersManagement.test.js`, `CouriersManagement.test.js` — all pass under `resetMocks`-aligned config

## Screenshots (this folder)

01 drivers list · 02 driver actions menu (FR) · 03 suspend dialog · 04 rider menu · 05 courier menu · 06/07/08 archives · 09 Arabic RTL · 10 mobile

## Deployment notes

- New app `account_lifecycle` ships migration `0001_initial` — run `migrate` on deploy (creates `accountrecord`, `accountauditevent`, `accountdatarequest`).
- `rest_framework_simplejwt.token_blacklist` is already in `INSTALLED_APPS` — confirm its migrations have run on production so `_revoke_sessions` actually blacklists outstanding refresh tokens.
