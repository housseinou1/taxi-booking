# Broadcast & Notifications Center — Deploy Runbook

Release: `feat/broadcast-center` branch.
Package: `dist/yala-<sha>.tar.gz` (versioned, sha256-manifested).
**No real broadcasts are sent by deploying this — sending stays behind CEO authorization.**

## One-time (per release)

```bash
# 1. On the dev machine — build the frontend, then package:
cd frontend && npm run build && cd ..
bash release/broadcast-center/package-release.sh
# → release/broadcast-center/dist/yala-<sha>.tar.gz

# 2. Ship package + scripts to the droplet:
scp release/broadcast-center/dist/yala-<sha>.tar.gz root@142.93.99.142:/opt/yala/releases/
scp release/broadcast-center/*.sh root@142.93.99.142:/opt/yala/releases/
```

## Deploy (on the droplet)

```bash
cd /opt/yala && git fetch && git checkout <full-sha>
cd /opt/yala/releases
bash deploy-release.sh yala-<sha>.tar.gz /root/.yala-backup-pass
```

The script verifies every file's sha256, takes an **encrypted pre-deploy
backup**, `docker cp`s the backend file-set into all six python containers,
runs `migrate` (broadcasts `0001` + notifications `0007`, both additive),
swaps `frontend/build` (old kept as `build.prev-<ts>`), restarts the fleet +
nginx, and healthchecks.

## Rollback

```bash
cd /opt/yala/releases
bash rollback-production.sh <previous-sha>
# DB restore is normally NOT needed (additive migrations). Only if required:
bash rollback-production.sh <previous-sha> /opt/yala/backups/yala-backup-<ts>.tar.gz.enc /root/.yala-backup-pass --with-db
```

## Backups

- `backup-production.sh` — pg_dump (custom format) + media + build + git sha,
  AES-256-CBC/PBKDF2 encrypted, sha256 sidecar, keeps newest 7.
- Passphrase lives in `/root/.yala-backup-pass` (chmod 600, never committed).
- Restore test: decrypt a backup, `pg_restore --list` to verify integrity.

## Post-deploy verification checklist

- [ ] `curl https://yalataxi.live/` → 200
- [ ] `curl https://yalataxi.live/broadcasts/lookups/` → 401/403 unauthenticated
- [ ] Admin → System Administration → 8 broadcast submenus visible
- [ ] Create a **draft** broadcast only — do NOT press Send
- [ ] `docker exec yala-django-1 python manage.py showmigrations broadcasts` → [X] 0001
