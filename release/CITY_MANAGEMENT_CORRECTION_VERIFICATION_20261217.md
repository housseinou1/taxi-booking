# YALA City Management — Permanent Correction Verification Report

**Date:** 2026-12-17 (local verification 2026-12-18 UTC)  
**Branch:** `city/permanent-dedupe-live-contrast-20261217`  
**Status:** Ready for CEO approval — **not deployed to production**

This report confirms the permanent City Management correction. No production deploy has been performed; approval is required before applying the migration / correction on production.

---

## 1. Duplicate city IDs — resolved permanently

| Check | Result |
| --- | --- |
| Duplicate normalised-name groups | **0** |
| Atar / Kaédi / Nouadhibou / Rosso duplicates | Merged onto one canonical row each; former spellings kept as `CityAlias` |
| Unique DB constraint `unique_city_normalized_name` | Enforced (migration `cities.0008`) |
| Unique YALA codes `unique_city_profile_code` | Enforced |
| UI-only hiding | **Not used** — duplicates are remapped then deleted |

Relationship remapping covers every concrete FK / OneToOne to `cities.City` (drivers, riders, couriers, ambassadors, trips, deliveries, financial and ops rows). Pricing numbers, commissions and payment configuration were not modified.

**Commands:**

```bash
python manage.py backup_city_registry
python manage.py correct_city_registry --dry-run
python manage.py correct_city_registry
```

Local verified backup: `backend/taxi/backups/city_registry_20261218T021646Z.json`

---

## 2. Authorized cities LIVE (backend gate)

All 14 approved operating locations are `City.is_active=True` and `CityProfile.is_live=True` with a unique YALA code. LIVE is the real profile flag used by service eligibility — not a CSS label.

| City | Code | LIVE | Notes |
| --- | --- | --- | --- |
| Nouakchott | NKC | Yes | One city; Nord / Ouest / Sud = administrative areas (9 communes) |
| Nouadhibou | NDB | Yes | |
| Atar | ATR | Yes | |
| Akjoujt | AKJ | Yes | |
| Rosso | ROS | Yes | |
| Aleg | ALG | Yes | |
| Kaédi | KAE | Yes | |
| Sélibaby | SEL | Yes | Accented CEO spelling applied |
| Kiffa | KIF | Yes | |
| Aïoun | AYN | Yes | Accented CEO spelling applied |
| Néma | NEM | Yes | Accented CEO spelling applied |
| Tidjikja | TDJ | Yes | |
| Zouérat | ZOU | Yes | Accented CEO spelling applied |
| Toulel | TLL | Yes | Village in Gorgol; LIVE; shown in ops overview |

Legacy empty regions named after cities (`Atar`, `Kaedi`, `Nouadhibou`, `Rosso`) are retired (`is_active=False`).

Service eligibility / security / payment restrictions outside city registry activation were preserved. HR Management, YALA Academy, YALA Zawaj, pricing tables, commissions and payment configs were not changed by this work.

---

## 3. Text visibility & professional design

City Management CSS (`CityManagementCenter.css`):

- Mauritanian flag colours: green `#006233`, gold `#FFC400`, red `#D01C1F`
- Dark readable text on light cards / tables / filters
- White or gold text on dark-green badges and primary actions
- Admin-shell near-white text tokens remapped inside `.cmc-root` so nested controls cannot paint white-on-white
- Manage buttons, dropdowns (`SearchableSelect`), table headings and status chips covered by a permanent contrast lock at the end of the stylesheet

---

## 4. Security, audit, i18n

| Item | Status |
| --- | --- |
| Role-based City Management permissions | Unchanged; CEO / ops gates remain server-enforced |
| Audit trail | Duplicate merges and LIVE activations write to the existing city audit path |
| EN / FR / AR city names | Registry fields `name` / `name_fr` / `name_ar`; Arabic column uses `dir="rtl"` |
| Rider / Driver / Delivery city selection | Principal 13 cities for working-city UIs; Toulel LIVE for ops; Nouakchott boroughs are not separate cities |

---

## 5. Automated verification

| Suite | Result |
| --- | --- |
| `cities.tests_city_management` + `cities.tests_city_merge` | **72 passed** |
| Frontend `admin/city` Jest | **35 passed** |

---

## 6. Production deployment plan (awaiting approval)

**Do not run until CEO approves.**

1. Full production database snapshot (host/provider).
2. Deploy this branch’s backend + frontend artifacts.
3. On production app host:
   - `python manage.py backup_city_registry --output <secure-path>`
   - `python manage.py migrate cities` (applies `0008_permanent_city_dedupe_and_live` if not yet applied)  
     **or** if `0008` is already applied but data drifted: `python manage.py correct_city_registry`
4. Smoke-check City Management UI: zero duplicate groups, 14 LIVE cities, readable contrast, Nouakchott boroughs nested under one capital.
5. Smoke-check Rider / Driver / Delivery city selection against the LIVE set.

**Rollback:** restore the provider snapshot; city JSON backup is an additional verified export of registry tables only.

---

## 7. Approval

| Role | Decision | Date |
| --- | --- | --- |
| CEO / Founder | ☐ Approve production deploy · ☐ Hold | |

Approving authorizes production backup + migration/correction and frontend release for City Management only.
