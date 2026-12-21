# FINAL PRODUCTION RELEASE REPORT — 2026-12-21

Authorized by: Housseinou Sakho, Founder & CEO, YALA TECHNOLOGIES – MAURITANIA SUARL
Release branch: `city/permanent-dedupe-live-contrast-20261217` (HEAD `5e20feff`)
Server checkout: `release-2026-12-21` @ `/opt/yala`

## CORRESPONDENCE HOTFIX — DEPLOYED (2026-12-21, commit `5e20feff`)

- Root cause: Chrome page-translation wrapped text nodes in `<font>`; React's async
  re-render after catalog/lookup loads then failed `insertBefore` → error boundary.
- Fix: `<html translate="no">` + `meta google notranslate` in `index.html` and all 23
  regenerated SEO shells; `notranslate` on `.corr-root`. Native EN/FR/AR unaffected.
- Deployed: `main.ff0b2cc5.js` live on `www.yalataxi.live`; all 7 correspondence routes → 200;
  catalog/identity/pdf/word APIs → 401 JSON (auth-gated, correct).
- Workflow tests 7/7: render, template switch → subject/body/preview, draft save, EN↔AR RTL.
- Coordination: Kiro owns letterhead/stamp integration — Devin touched only the root-div
  attributes in `CorrespondenceCenter.js` to avoid collisions.

## PRODUCTION DEPLOYMENT — EXECUTED AND VERIFIED

- Pre-deploy backup: `/opt/yala/scripts/backup.sh` → DB dump integrity PASSED + 183 MB media tarball.
- Prod-side drift preserved: 93 uncommitted files → branch `prod/local-drift-backup-20261221`.
- `docker compose build` + `up -d` — all containers healthy.
- Migrations applied and clean (`migrate --check`): `academy/0014` (receipt_number NULL),
  `account_lifecycle/0001`, `correspondence`, `token_blacklist`.
- nginx: added `^~` proxies for `/admin/accounts/` + `/admin/withdrawal-accounts/`;
  regenerated `spa-routes.map` (201 routes) — container recreated (bind-mount inode).
- Frontend: production web build (`REACT_APP_TYPE=web`, `main.d5b80503.js`) deployed to
  `/opt/yala/frontend/build`; previous build retained at `build.old` for rollback.

### Live smoke checks (www.yalataxi.live)
| Check | Result |
|---|---|
| `/health/` | 200 |
| `/health/app-version/?app=rider&platform=android` | 200, latest 1.4.2 contract JSON |
| `/admin/accounts/archives/drivers/`, `/admin/accounts/1/`, `/admin/accounts/1/suspend/` | 401 JSON (reaches Django, auth required) |
| `/admin/withdrawal-accounts/` | 401 JSON (was SPA-served before fix) |
| `/admin/app-updates`, `/admin/drivers/archives`, `/admin/riders/archives`, `/admin/delivery/archives` | 200 (SPA routes resolve) |

### Rollback
- Code: `git checkout <prev-release>` on server + `docker compose up -d --build`.
- Frontend: `mv build.old build` + recreate nginx container.
- DB: verified dump from `backup.sh`; migrations additive (nullable column, new tables) — safe to roll back code without DB restore.

## PER-APP STATUS (§7)

| App | Version / Build | Build & Signing | Tests | Store Submission | Store Approval | Production Publication |
|---|---|---|---|---|---|---|
| YALA Rider — Android | **1.4.6 / vc 48** (bumped past possibly-used 47) | AAB signed (release keystore, cert SHA-256 matches CI pin), `jarsigner -verify` PASS | Backend suite green; bundle stamped `rider`; all Dec 20–21 improvements at HEAD `f1376441` | **BLOCKED — manual Play Console upload required** (no Play API service account locally) | Pending submission | Not published |
| YALA Driver — Android | **1.4.5 / vc 63** (bumped past possibly-used 62) | AAB signed, `jarsigner -verify` PASS | Backend suite green; ONLINE/OFFLINE workflow included | BLOCKED — same as above | Pending submission | Not published |
| YALA Delivery — Android | **1.2.1 / vc 22** (bumped past possibly-used 21) | AAB signed, `jarsigner -verify` PASS | Backend suite green; ONLINE/OFFLINE workflow included | BLOCKED — same as above | Pending submission | Not published |
| YALA Rider — iOS | **1.4.6 / build 54** | CI `ios-rider.yml` via tag `rider-v1.4.6-r2-b54` → **run SUCCESS** | — | **ON TESTFLIGHT** (uploaded via `altool` + ASC secrets) | Guideline 2.1 rejection — mitigations in this build (menu-level Delete Account, EN/FR/AR); resubmit for App Review from App Store Connect | TestFlight ✓ — App Store pending review submission |
| YALA Driver — iOS | **1.4.6 / build 35** | CI `ios-driver.yml` via tag `driver-v1.4.6-b35` → **run SUCCESS** | — | **ON TESTFLIGHT** | Pending | TestFlight ✓ |
| YALA Delivery — iOS | **1.0.8 / build 24** | CI `ios-delivery.yml` via tag `delivery-v1.0.8-r3-b24` → **run SUCCESS** | — | **ON TESTFLIGHT** | Pending | TestFlight ✓ |

Version-code rationale: Play Console may already hold rider 47, driver 62, delivery 21
(per CEO direction); TestFlight tags show iOS builds used through rider b53, driver b34,
delivery b23 — all new builds use strictly higher codes.
CI note: GitHub's `macos-26` pool runs one job at a time; queued sibling jobs were
cancelled twice — resolved by serializing tag pushes (`-r2`, `-r3` suffixes; same
version/build numbers, nothing had reached ASC so no duplicates).

AAB artifacts:
- `rider-app/android/app/build/outputs/bundle/release/app-release.aab` (14.4 MB)
- `driver-app/android/app/build/outputs/bundle/release/app-release.aab` (14.7 MB)
- `delivery-app/android/app/build/outputs/bundle/release/app-release.aab` (14.5 MB)

## VERIFICATION SUMMARY

- Backend: **1306 passed, 0 failed** (Python 3.12.10 + Django 4.2.30, `.release-test-venv`).
- Frontend: all touched suites green.
- Physical-device QA: **NOT PERFORMED** — explicitly waived by CEO authorization 2026-12-21
  ("I authorize proceeding without additional physical-device QA. Document that it was
  not performed."). Recorded here per that instruction.
- Rider Guideline 2.1: mitigations in this release (menu-level Delete Account link → public
  deletion page, addressing likely 5.1.1(v) hold); resubmission requires App Store Connect access.

## OPERATIONS PROTECTED — VERIFIED ON PRODUCTION (post-deploy audit)

- **Cities**: `City.objects.filter(is_active=True)` = **14** on production DB; 154 active
  `CityServiceConfig` rows. `normalized_name` dedupe live.
- **Commissions** (live DB values, not just code):
  - Taxi: `get_ride_commission_policy()` → `platform 0.3000 / driver 0.7000` (config_id 1)
  - Delivery: `CommissionConfig` → `platform 0.2000 / courier 0.8000 / merchant 0.9000`
- **Accounts**: user records intact; no lifecycle deletion/anonymization executed during deploy.
- **Payments**: `app_release_meta` PlatformSetting unset → advertised versions still env
  defaults (rider 1.4.2 / driver 1.4.1 / delivery 1.1.7–1.0.3); no unapproved payment
  integrations activated.
- **Services**: all 9 containers up (`django`, `django-replica-1/2`, `celery-worker`,
  `celery-worker-2`, `celery-beat`, `nginx`, `postgres`, `redis`); `migrate --check` clean.
- EN/FR/AR maintained; YALA Zawaj untouched.

## APP UPDATE MANAGEMENT (§6)

- NOT yet updated: advertised versions remain rider 1.4.2 / driver 1.4.1 / delivery 1.1.7–1.0.3
  until new builds are **publicly live** on the stores (spec: never require an update not yet published).
- After publication: CEO/staff sets published version + build + release date in
  System Administration → App Updates; optional severity only until rollout is confirmed.

## CRITICAL BLOCKERS (require CEO action / external access)

1. Play Console uploads of the three signed AABs (no API key provisioned locally).
2. `gh auth` (or App Store Connect access) to verify iOS secrets and trigger TestFlight/submission.
3. Apple resubmission metadata for the Rider 2.1 rejection (test account / reviewer notes).
4. Physical Android device QA sign-off.

---

## Administrative Correspondence Redesign — Deployed (commit c04a861d)

- Backend: `decision_reason` field (migration 0003 applied), reject/revision require reasons, letterhead blank PDF/Word endpoints, stamp usage history, register CSV export, server-side sorting, pending_actions in dashboard
- Frontend: 9 redesigned pages live — dashboard stats, sectioned create + A4 preview, grouped templates, sortable/paginated registers, approval queue with reason modal, letterhead & stamp page, company profile cards; EN/FR/AR complete; Mauritanian-flag design system
- Verified: all 9 routes 200, new endpoints reach Django on all upstreams (401 auth), zero errors post-deploy; 11 backend + 7 frontend tests pass
- Note: django replicas use separate images — all must be rebuilt together (`docker compose build` for every python service)
