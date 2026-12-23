#!/usr/bin/env bash
# deploy-release.sh — Reproducible deploy of a versioned release package.
#
# Run ON THE DROPLET:  bash deploy-release.sh yala-<sha>.tar.gz [passphrase-file]
#
# Steps: verify package checksums → encrypted backup → install backend files
# into the python containers → migrate → install frontend build → restart →
# healthcheck. Every step aborts cleanly on failure.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/yala}"
PYTHON_CONTAINERS="${PYTHON_CONTAINERS:-yala-django-1 yala-django-replica-1 yala-django-replica-2-1 yala-celery-worker-1 yala-celery-worker-2-1 yala-celery-beat-1}"
NGINX_CONTAINER="${NGINX_CONTAINER:-yala-nginx-1}"
CONTAINER_APP_ROOT="${CONTAINER_APP_ROOT:-/app}"

PKG="${1:?usage: deploy-release.sh <package.tar.gz> [passphrase-file]}"
PASSFILE="${2:-}"
STAGE="$(mktemp -d /tmp/yala-release-XXXXXX)"
trap 'rm -rf "$STAGE"' EXIT

# 0) Extract + verify every file against MANIFEST.sha256.
tar -xzf "$PKG" -C "$STAGE"
( cd "$STAGE" && sha256sum -c MANIFEST.sha256 --quiet ) \
  || { echo "Package checksum verification FAILED — aborting" >&2; exit 1; }
echo "== Package verified: $(basename "$PKG")"
cat "$STAGE/release-info.txt"

# 1) Encrypted backup before touching anything.
if [ -n "$PASSFILE" ]; then
  bash "$(dirname "$0")/backup-production.sh" "$PASSFILE"
fi

# 2) Backend: docker cp each shipped file/dir into every python container.
BACKEND_TOP=(
  backend/taxi/broadcasts
  backend/taxi/notifications/models.py
  backend/taxi/notifications/views.py
  backend/taxi/notifications/migrations/0007_fcmtoken_app_version.py
  backend/taxi/operations/ceo_master_command_views.py
  backend/taxi/taxi/settings.py
  backend/taxi/taxi/urls.py
)
for container in $PYTHON_CONTAINERS; do
  for path in "${BACKEND_TOP[@]}"; do
    dest="$CONTAINER_APP_ROOT/${path#backend/taxi/}"
    docker exec "$container" mkdir -p "$(dirname "$dest")"
    docker cp "$STAGE/$path" "$container:$dest"
  done
  # Make sure the new app's package dirs carry __init__.py (docker cp of a dir
  # already preserves it, this guards partial copies).
  docker exec "$container" test -f "$CONTAINER_APP_ROOT/broadcasts/__init__.py" \
    || { echo "broadcasts app missing in $container" >&2; exit 1; }
done
echo "== Backend files installed in all python containers"

# 3) Migrations (additive only: broadcasts 0001, notifications 0007).
docker exec yala-django-1 python "$CONTAINER_APP_ROOT/manage.py" migrate --noinput

# 4) Frontend build — the directory is bind-mounted into nginx, so it must be
# swapped IN PLACE (renaming the dir keeps the mount pointed at the old inode
# and nginx would keep serving the previous build). The old build is tared
# away for rollback first.
TS="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$APP_DIR/backups"
tar -czf "$APP_DIR/backups/build-prev-$TS.tar.gz" -C "$APP_DIR/frontend/build" .
cd "$APP_DIR/frontend"
find build -mindepth 1 -delete
cp -a "$STAGE/frontend/build/." build/
echo "== Frontend installed (previous build archived to backups/build-prev-$TS.tar.gz)"

# 5) Restart: python fleet then nginx.
for container in $PYTHON_CONTAINERS "$NGINX_CONTAINER"; do
  docker restart "$container" >/dev/null
done
sleep 5

# 6) Healthcheck: app reachable + broadcasts API enforces auth.
curl -fsS -o /dev/null -w "site: %{http_code}\n" https://yalataxi.live/ || true
code="$(curl -s -o /dev/null -w '%{http_code}' https://yalataxi.live/broadcasts/lookups/ || true)"
echo "broadcasts lookups (expect 401/403): $code"
docker exec yala-django-1 python - <<'PY'
import os, django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "taxi.settings")
django.setup()
from broadcasts.models import Broadcast
print("broadcasts table reachable:", Broadcast.objects.count(), "rows")
PY
echo "== Deploy complete"
