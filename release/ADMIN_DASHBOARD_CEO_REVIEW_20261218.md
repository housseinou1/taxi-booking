# YALA TECHNOLOGIES – MAURITANIA SUARL
## Admin Dashboard Improvement — CEO Review Pack
**Date:** 18 December 2026  
**Status:** Ready for CEO review — **not deployed to production**

---

### 1. Scope delivered (local build)

| Area | Status |
|------|--------|
| Corporate branding (flag colors + company name) | Done |
| Browser tab title: `YALA Technologies – Mauritania` | Preserved (not “Yala Delivery”) |
| Admin header brand: `YALA TECHNOLOGIES – MAURITANIA SUARL` | Done |
| Global Admin content contrast (dark text on light panels) | Done |
| City Performance interactive dashboard | Done |
| 14 approved operating locations (incl. Toulel) | Done |
| EN / FR / AR strings for City Performance | Done |
| Pricing / commissions / payments / Zawaj / HR rules | Unchanged |

---

### 2. City Management — 14 LIVE cities

Approved operating locations shown in Admin selectors and City Performance:

1. Nouakchott · 2. Nouadhibou · 3. Aïoun · 4. Akjoujt · 5. Aleg · 6. Atar · 7. Kaédi · 8. Kiffa · 9. Néma · 10. Rosso · 11. Sélibaby · 12. Tidjikja · 13. Toulel · 14. Zouérat

- Archived small towns remain in the database (no hard delete).
- Operational lists / dropdowns / searches use `approved_only` + operating catalog.
- Nouakchott remains one city with Nord / Ouest / Sud boroughs.
- Official names and YALA identification codes are marked `notranslate`.
- Toulel appears in City Performance even when statistics are zero.

---

### 3. City Performance redesign (professional dropdown dashboard)

Replaced the two long performance tables with one interactive dashboard:

- **City selection** dropdown — default `National Overview (All Cities)` + all 14 approved cities in CEO order (Nouakchott → … → Toulel → Zouérat). Selecting a city shows only that city’s cards.
- **Reporting period** dropdown — Today, Yesterday, This week, This month, This year, Custom period, All time (custom shows start/end dates).
- **Operational cards** — Total drivers, Total riders, Total couriers, Online drivers, Online couriers, Completed rides, Completed deliveries.
- **Financial cards** — Total service revenue, Driver earnings, Courier earnings, YALA commissions, Ambassador rewards (MRU from backend performance report).
- **City ranking** — separate expandable section with ranking-criteria dropdown; no duplicate tables.
- **Unassigned accounts** — separate expandable section for elevated / CEO / national-access admins only; not listed as a city.
- Duplicate city-detail performance panels are not opened from the dashboard (avoids repeated statistics).

---

### 4. Design & readability

- Flag tokens: Green `#006233`, Gold `#FFC400`, Red `#D01C1F`.
- Chrome (header / nav / footer): green field with gold / white text.
- Content canvas: light backgrounds with dark `#111827` text.
- Metric cards: white surfaces, gold accent bar, readable labels and values.
- Global layer: `frontend/src/admin/layouts/theme/adminContentContrast.css`.

---

### 5. Security & business rules (unchanged)

- CEO / national access preserved.
- City managers remain scoped to assigned cities (backend `assigned_operating_keys`).
- No changes to taxi/delivery pricing, driver/courier commissions, ambassador reward rules, payment configs, employee records, or YALA Zawaj.

---

### 6. Automated verification (local)

Focused Jest suites (55 tests) — all passed:

- `CityOperationsOverview` — dropdowns, 15 options (national + 14 cities), Toulel, ranking, CEO unassigned
- `officialCityOptions` — 13 principal cities for working-city UIs; 14 operating locations for performance
- `CityManagementCenter` — registry, hierarchy, duplicate ID flags
- `mauritaniaGeoIdentity` — codes; archived towns no longer proposed
- `documentTitle` / `approvedIdentity` — Admin/website title is not “Yala Delivery”

**Screenshots:** capture during CEO walkthrough on staging/local Admin before production approval.  
**Production deployment is withheld pending CEO approval.**

---

### 7. CEO approval checklist (before production)

- [ ] Review Admin header branding and tab title
- [ ] Confirm exactly 14 cities in City Management / Performance
- [ ] Confirm Toulel appears with zero-capable stats
- [ ] Exercise city + period dropdowns (incl. custom dates)
- [ ] Confirm financial cards show MRU and match national totals
- [ ] Confirm ranking + unassigned (CEO-only) sections
- [ ] Spot-check contrast EN / FR / AR (RTL)
- [ ] Spot-check other Admin departments for readable text
- [ ] Approve production deployment in writing

---

### 8. Key files changed

- `frontend/src/admin/city/CityPerformanceBoard.js` — interactive dashboard
- `frontend/src/admin/city/CityOperationsOverview.js` — slim national overview shell
- `frontend/src/admin/city/officialCityOptions.js` — `operatingCityNamesForAccess` (14 cities)
- `frontend/src/admin/layouts/theme/adminContentContrast.css` — global readability
- `frontend/src/admin/layouts/AdminHeader.js` — company name
- `frontend/src/locales/{en,fr,ar}/translation.json` — City Performance i18n
- `release/ADMIN_DASHBOARD_CEO_REVIEW_20261218.md` — this pack

---

**Prepared for:** Founder / CEO — YALA TECHNOLOGIES – MAURITANIA SUARL  
**Action required:** Review and approve before any production deploy.
