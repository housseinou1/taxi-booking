# Production — Archive Unapproved Small Cities

**UTC:** 2026-12-18T05:13Z  
**Verdict:** **SUCCESS**

## Backup
`/var/backups/yala/postgres/yala_pre_archive_small_cities_20261218T051029Z.sql.gz` (verified)

## Result
| Metric | Value |
| --- | --- |
| Approved LIVE cities kept | **14** (unique codes intact) |
| Small cities archived | **42** (`is_active=False`, `is_live=False`, rows kept) |
| `locations.City` archived | **30** |
| Public `/cities/` selectable | **14 only** |
| Orphan user city FKs | **0** |
| API health | ok |

Approved LIVE set: Nouakchott, Nouadhibou, Atar, Akjoujt, Rosso, Aleg, Kaédi, Sélibaby, Kiffa, Aïoun, Néma, Tidjikja, Zouérat, Toulel.

## Guardrails deployed
- Public city list + availability API expose only approved active cities
- City Management defaults to the approved set
- Activating / going LIVE / creating non-approved cities is rejected
- Historical customer FKs and address/place catalogs preserved

## Command
`python manage.py archive_non_approved_cities`
