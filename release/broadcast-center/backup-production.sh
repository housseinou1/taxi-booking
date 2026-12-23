#!/usr/bin/env bash
# backup-production.sh — Encrypted pre-deploy backup on the droplet.
#
# Captures: postgres dump, backend media, current frontend build, git sha.
# Output:   /opt/yala/backups/yala-backup-<ts>.tar.gz.enc  (AES-256-CBC, PBKDF2)
#           + .sha256 sidecar. Keeps the 7 newest backups.
#
# Usage (on the droplet):
#   bash backup-production.sh [/path/to/passphrase-file]
# Passphrase: first line of the file arg, or BACKUP_PASSPHRASE env var.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/yala}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
PG_CONTAINER="${PG_CONTAINER:-yala-postgres-1}"
PG_USER="${PG_USER:-yala_user}"
PG_DB="${PG_DB:-yala_db}"
RETAIN="${RETAIN:-7}"
TS="$(date -u +%Y%m%d-%H%M%S)"
WORK="$BACKUP_DIR/work-$TS"

PASS="${BACKUP_PASSPHRASE:-}"
if [ -n "${1:-}" ] && [ -f "$1" ]; then PASS="$(head -n1 "$1")"; fi
[ -n "$PASS" ] || { echo "No backup passphrase (file arg or BACKUP_PASSPHRASE)" >&2; exit 1; }

mkdir -p "$WORK" "$BACKUP_DIR"

# Resolve DB credentials — the compose file wires yala_user/yala_db with
# POSTGRES_PASSWORD from the app .env.
if [ -f "$APP_DIR/.env" ]; then set -a; . "$APP_DIR/.env"; set +a; fi
PG_USER="$(docker exec "$PG_CONTAINER" printenv POSTGRES_USER 2>/dev/null || echo "$PG_USER")"
PG_DB="$(docker exec "$PG_CONTAINER" printenv POSTGRES_DB 2>/dev/null || echo "$PG_DB")"
PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD not found in $APP_DIR/.env}"
export PGPASSWORD

# 1) Database — consistent dump over TCP (peer auth inside the container maps
# to the OS 'postgres' user, not yala_user, so socket auth would fail).
docker exec -e PGPASSWORD "$PG_CONTAINER" pg_dump -h 127.0.0.1 -U "$PG_USER" -Fc "$PG_DB" > "$WORK/yala_db.pgdump"
[ -s "$WORK/yala_db.pgdump" ] || { echo "pg_dump produced an empty file" >&2; exit 1; }
# Verify the dump is restorable (lists objects without touching the DB).
docker exec -i "$PG_CONTAINER" pg_restore --list < "$WORK/yala_db.pgdump" > /dev/null

# 2) Media + current frontend build + code pointer.
[ -d "$APP_DIR/backend/taxi/media" ] && tar -czf "$WORK/media.tar.gz" -C "$APP_DIR/backend/taxi" media || true
[ -d "$APP_DIR/frontend/build" ] && tar -czf "$WORK/build.tar.gz" -C "$APP_DIR/frontend/build" . || true
( cd "$APP_DIR" && git rev-parse HEAD ) > "$WORK/git-sha.txt" 2>/dev/null || true

# 3) Bundle + encrypt + checksum.
tar -czf "$BACKUP_DIR/yala-backup-$TS.tar.gz" -C "$WORK" .
openssl enc -aes-256-cbc -pbkdf2 -salt \
  -in "$BACKUP_DIR/yala-backup-$TS.tar.gz" \
  -out "$BACKUP_DIR/yala-backup-$TS.tar.gz.enc" \
  -pass pass:"$PASS"
rm "$BACKUP_DIR/yala-backup-$TS.tar.gz"
sha256sum "$BACKUP_DIR/yala-backup-$TS.tar.gz.enc" > "$BACKUP_DIR/yala-backup-$TS.tar.gz.enc.sha256"
rm -rf "$WORK"

# 4) Retention — keep the N newest encrypted backups (and their checksums).
ls -1t "$BACKUP_DIR"/yala-backup-*.tar.gz.enc | tail -n +"$((RETAIN + 1))" | while read -r old; do
  rm -f "$old" "$old.sha256"
done

echo "Backup complete: $BACKUP_DIR/yala-backup-$TS.tar.gz.enc"
