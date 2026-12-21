# Rollback procedure — Correspondence and Driver Documents

**Status:** Production deployed on 20 December 2026 UTC.

## Backup to use

- PostgreSQL: `/var/backups/yala/postgres/yala_pre_corr_docs_20261220T050048Z.sql.gz`
- SHA-256: `13b2bb18c90ee8a59c644c2b9f5226e44f21f8e38060b317b7ad7746e36b09d6`
- Frontend: `/var/backups/yala/frontend/frontend_build_pre_corr_docs_20261220T050048Z.tgz`
- Nginx: `/var/backups/yala/nginx/nginx_pre_corr_docs_20261220T050048Z.tgz`
- Django image: `yala-django:pre-corr-docs-20261220T050048Z`

## If this deploy must be reversed

1. Do not apply further migrations.
2. Restore the Django image `yala-django:pre-corr-docs-20261220T050048Z`.
3. Restore the frontend build and nginx configuration from the backups above.
4. If correspondence tables must be removed, restore PostgreSQL from the backup above.
5. Verify:
   - `drivers_driverprofile` count remains 25
   - `drivers_driverdocument` count remains 81
   - `payments_payment` count remains 122
   - `/health/` returns 200
   - existing Admin departments operate as before
6. Driver Documents register rollback is a code revert only. Production driver migrations remain at `0028`.

Do not restore this backup unless rollback is required.
