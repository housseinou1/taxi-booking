# Rollback procedure — Correspondence and Driver Documents

**Status:** Prepared only. Production has not been deployed.

## Backup to use

- `/var/backups/yala/postgres/yala_pre_prod_readiness_20261220T041329Z.sql.gz`
- SHA-256: `c3668b84a20db6a31dab40a9d946a9d117a10b4a836ceecdb07693394b611e23`

## If an approved deploy must be reversed

1. Do not apply further migrations.
2. Redeploy the current production application image, which does not include Administrative Correspondence or the new Driver Documents register.
3. If `correspondence` migrations were applied, restore PostgreSQL from the backup above.
4. Verify:
   - `drivers_driverprofile` count remains 25
   - `payments_payment` count remains 122
   - `/health/` returns 200
   - existing Admin departments and mobile applications operate as before
5. Driver Documents register rollback is a code revert only. Production driver migrations are already at `0028`.

Do not restore this backup unless a CEO-approved deploy has changed production and rollback is required.
