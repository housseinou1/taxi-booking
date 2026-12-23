#!/usr/bin/env bash
# rollback-production.sh — Revert to the previous release safely.
#
# Run ON THE DROPLET:
#   bash rollback-production.sh <prev-git-sha> [backup.tar.gz.enc passphrase-file] [--with-db]
#
# Code rollback restores the previous git sha + the saved frontend build.
# Database restore is OFF by default — this release's migrations are additive
# (new broadcasts tables + notifications.app_version column), so old code runs
# fine against the new schema. --with-db restores the pg_dump from an
# encrypted backup only when schema rollback is truly needed.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/yala}"
PYTHON_CONTAINERS="${PYTHON_CONTAINERS:-yala-django-1 yala-django-replica-1 yala-django-replica-2-1 yala-celery-worker-1 yala-celery-worker-2-1 yala-celery-beat-1}"
NGINX_CONTAINER="${NGINX_CONTAINER:-yala-nginx-1}"
PG_CONTAINER="${PG_CONTAINER:-yala-postgres-1}"
PG_USER="${PG_USER:-yala_user}"
PG_DB="${PG_DB:-yala_db}"

PREV_SHA="${1:?usage: rollback-production.sh <prev-git-sha> [backup.enc passphrase-file] [--with-db]}"
BACKUP_ENC="${2:-}"
PASSFILE="${3:-}"
WITH_DB="${4:-}"

cd "$APP_DIR"

# 1) Restore previous frontend build IN PLACE — the dir is bind-mounted into
# nginx, so only its contents may change, never the directory itself.
LATEST_PREV="$(ls -1t backups/build-prev-*.tar.gz 2>/dev/null | head -1 || true)"
if [ -n "$LATEST_PREV" ]; then
  find frontend/build -mindepth 1 -delete
  tar -xzf "$LATEST_PREV" -C frontend/build
  echo "== Frontend restored from $LATEST_PREV"
fi

# 2) Code rollback: checkout previous sha and re-ship the release file set.
git fetch --all --quiet || true
git checkout "$PREV_SHA"
RELEASE_FILES=(
  backend/taxi/broadcasts
  backend/taxi/notifications/models.py
  backend/taxi/notifications/views.py
  backend/taxi/notifications/migrations/0007_fcmtoken_app_version.py
  backend/taxi/operations/ceo_master_command_views.py
  backend/taxi/taxi/settings.py
  backend/taxi/taxi/urls.py
)
for container in $PYTHON_CONTAINERS; do
  # Remove the broadcasts app from the container, then push reverted files.
  docker exec "$container" rm -rf /app/broadcasts
  for path in "${RELEASE_FILES[@]}"; do
    [ "$path" = "backend/taxi/broadcasts" ] && continue
    dest="/app/${path#backend/taxi/}"
    docker exec "$container" mkdir -p "$(dirname "$dest")"
    docker cp "$APP_DIR/$path" "$container:$dest"
  done
done
echo "== Backend reverted to $PREV_SHA (broadcasts app removed from containers)"

# 3) Optional DB restore — only with --with-db and an encrypted backup.
if [ "$WITH_DB" = "--with-db" ]; then
  [ -n "$BACKUP_ENC" ] && [ -f "$BACKUP_ENC" ] || { echo "--with-db needs a backup file" >&2; exit 1; }
  PASS="${BACKUP_PASSPHRASE:-}"
  [ -n "$PASSFILE" ] && [ -f "$PASSFILE" ] && PASS="$(head -n1 "$PASSFILE")"
  [ -n "$PASS" ] || { echo "No passphrase for DB restore" >&2; exit 1; }
  WORK="$(mktemp -d /tmp/yala-restore-XXXXXX)"
  openssl enc -aes-256-cbc -d -pbkdf2 -in "$BACKUP_ENC" -out "$WORK/backup.tar.gz" -pass pass:"$PASS"
  tar -xzf "$WORK/backup.tar.gz" -C "$WORK"
  docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE $PG_DB; CREATE DATABASE $PG_DB;"
  docker exec -i "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$PG_DB" < "$WORK/yala_db.pgdump"
  rm -rf "$WORK"
  echo "== Database restored"
fi

# 4) Restart fleet.
for container in $PYTHON_CONTAINERS "$NGINX_CONTAINER"; do
  docker restart "$container" >/dev/null
done
sleep 5
curl -fsS -o /dev/null -w "site after rollback: %{http_code}\n" https://yalataxi.live/ || true
echo "== Rollback complete"
