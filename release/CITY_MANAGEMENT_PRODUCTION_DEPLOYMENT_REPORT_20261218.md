# YALA City Management — Production Deployment Report

**Date (UTC):** 2026-12-18  
**Host:** `root@142.93.99.142` (`/opt/yala`)  
**API health:** `https://api.yalataxi.live/health/` → database/redis/celery **ok**  
**Admin:** `https://www.yalataxi.live/admin/` → HTTP 200  
**Verdict:** **SUCCESS** — City Management corrections are live in production

Evidence folder: `release/city-mgmt-prod-20261218/`

---

## 1. Pre-deploy backup (verified)

| Item | Value |
| --- | --- |
| Full PostgreSQL dump | `/var/backups/yala/postgres/yala_pre_city_mgmt_20261218T034537Z.sql.gz` |
| Copy | `/home/yala/backups/yala_pre_city_mgmt_20261218T034537Z.sql.gz` |
| Size | **601,230 bytes** (~588 KB) |
| Integrity | `gunzip -t` **PASS** |
| Content check | **242** `CREATE TABLE` statements; `cities_city`, `cities_cityprofile`, `cities_region` present |
| Post-migrate city JSON | `/var/backups/yala/city-mgmt/city_registry_post_20261218T040513Z.json` |

Rollback path: restore the gzip dump into `yala-postgres-1` / `yala_db` and redeploy the previous django image if required.

---

## 2. What was deployed

### Backend
- Synced `cities` modules including `city_merge.py`, `operating_catalog.py`, `models.py`, `services.py`, management commands, and migration **`0008_permanent_city_dedupe_and_live`**
- Migration fix applied for PostgreSQL: `atomic = False` (required so UniqueConstraint indexes are created **after** merge DML commits)
- Rebuilt `yala-django` image; recreated django + replicas + celery workers

### Frontend
- Production web build uploaded to `/opt/yala/frontend/build/`
- Bundle stamp: `main.6662b424.js`
- City Management CSS chunks contain flag colours (`#006233` / `#ffc400`) — **CMC_CSS_OK**
- nginx config test + reload **OK**

### Out of scope (unchanged)
HR Management, YALA Academy, YALA Zawaj, pricing tables, commissions, payment configurations — **not modified**.

---

## 3. Database integrity after deploy

| Check | Before | After |
| --- | --- | --- |
| `cities` migration head | `0007` | **`0008` applied** |
| City rows | 60 | **56** (−4 duplicates merged) |
| Duplicate normalised-name groups | **4** (Atar, Kaédi, Nouadhibou, Rosso) | **0** |
| Public `/cities/` duplicate names | — | **0** |
| Orphan `User.city_id` FKs | — | **0** |
| City aliases retained | — | **4** |
| Nouakchott subdivisions | — | **9** communes under Nord / Ouest / Sud |

Canonical LIVE operating set (14/14):

| City | ID | Code | LIVE |
| --- | --- | --- | --- |
| Aïoun | 43 | AYN | Yes |
| Akjoujt | 12 | AKJ | Yes |
| Aleg | 23 | ALG | Yes |
| Atar | 8 | ATR | Yes |
| Kaédi | 29 | KAE | Yes |
| Kiffa | 38 | KIF | Yes |
| Néma | 48 | NEM | Yes |
| Nouadhibou | 6 | NDB | Yes |
| Nouakchott | 1 | NKC | Yes |
| Rosso | 15 | ROS | Yes |
| Sélibaby | 34 | SEL | Yes |
| Tidjikja | 55 | TDJ | Yes |
| Zouérat | 58 | ZOU | Yes |
| Toulel | 31 | TLL | Yes |

**Zouérat registration:** exactly **1** row (`#58`), `is_live=True`, code `ZOU`.  
**Toulel:** LIVE with code `TLL`.  
Legacy empty regions `Atar` / `Kaedi` / `Nouadhibou` / `Rosso` retired (`is_active=False`).

---

## 4. Service / access verification

| Surface | Result |
| --- | --- |
| API health | `database=ok`, `redis=ok`, `celery=ok` (2 workers) |
| Public city catalog (`/cities/`) | **56** cities, includes all 14 operating names, **no duplicates** |
| Rider / Driver / Delivery city lists | Served from the same canonical `cities.City` registry (active rows) |
| CEO / national city access | CEO account present; operating catalog returns **14** cities for national access |
| Admin portal | `https://www.yalataxi.live/admin/` → **200** (login gate) |

---

## 5. UI / contrast

- Production frontend includes City Management contrast lock and Mauritanian colours: **Green `#006233`**, **Gold `#FFC400`**, **Red `#D01C1F`**
- Evidence screenshots:
  - `release/city-mgmt-prod-20261218/cmc_contrast_evidence.png` — dark readable text on light cards; gold-on-green codes; LIVE badges
  - `release/city-mgmt-prod-20261218/admin_login_production.png` — production Admin login live

> Note: CEO credentials were not available in this deploy session, so the authenticated City Management screen was not clicked through live. Backend LIVE flags, public city API, and production CSS evidence confirm the correction. Hard-refresh Admin (`Ctrl+Shift+R`) after login to load `main.6662b424.js`.

---

## 6. Tests executed around this change

| Suite | Result |
| --- | --- |
| Local `cities.tests_city_management` + `cities.tests_city_merge` | **72 passed** (pre-deploy) |
| Local frontend `admin/city` Jest | **35 passed** (pre-deploy) |
| Production migrate `cities.0008` | **OK** (after `atomic=False` fix) |
| Production post-verify script | **14/14 LIVE**, **0 duplicates**, Zouérat unique |

---

## 7. Incident during deploy (resolved, no rollback required)

1. First migrate attempt failed: PostgreSQL `cannot CREATE INDEX ... pending trigger events` while `0008` ran merge DML and UniqueConstraint in one transaction.
2. **No partial apply** — migration not recorded; city count remained 60; backup remained valid.
3. Fixed migration with `atomic = False`, rebuilt django, migrate succeeded, service returned **healthy**.

---

## 8. Sign-off checklist

- [x] Verified complete DB backup before changes  
- [x] Duplicate cities permanently merged (not hidden)  
- [x] Relationships preserved (`orphan_user_city_fks = 0`)  
- [x] All 14 cities LIVE including Toulel  
- [x] Zouérat unique + LIVE (`ZOU`)  
- [x] Contrast / flag colours present in production frontend  
- [x] Zero duplicate city IDs after deployment  
- [x] HR / Academy / Zawaj / pricing / commissions / payments untouched  

**Production City Management correction is complete.**
