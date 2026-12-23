#!/usr/bin/env bash
# package-release.sh — Build a versioned, checksummed deploy package for the
# Broadcast & Notifications Center release.
#
# Usage (run from repo root or this directory):
#   bash release/broadcast-center/package-release.sh [ref]
#
# Produces release/broadcast-center/dist/yala-<sha>.tar.gz containing:
#   backend/   — every backend file changed by this release
#   frontend/build/ — the production frontend bundle
#   release-manifest.txt + MANIFEST.sha256 — file list + checksums
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO_ROOT"

REF="${1:-HEAD}"
SHA="$(git rev-parse --short=8 "$REF")"
RELEASE_DIR="release/broadcast-center"
DIST="$RELEASE_DIR/dist"
STAGE="$DIST/stage-$SHA"

# Backend file set this release ships (relative to repo root). Keep in sync
# with the deploy script's sync list.
BACKEND_FILES=(
  backend/taxi/broadcasts
  backend/taxi/notifications/models.py
  backend/taxi/notifications/views.py
  backend/taxi/notifications/migrations/0007_fcmtoken_app_version.py
  backend/taxi/operations/ceo_master_command_views.py
  backend/taxi/taxi/settings.py
  backend/taxi/taxi/urls.py
)

[ -d frontend/build ] || { echo "frontend/build missing — run npm run build first" >&2; exit 1; }

rm -rf "$STAGE"
mkdir -p "$STAGE"

for path in "${BACKEND_FILES[@]}"; do
  mkdir -p "$STAGE/$(dirname "$path")"
  if [ -d "$path" ]; then
    cp -r "$path" "$STAGE/$(dirname "$path")/"
  else
    cp "$path" "$STAGE/$path"
  fi
done

mkdir -p "$STAGE/frontend"
cp -r frontend/build "$STAGE/frontend/build"

# Strip caches/tests helpers that must not ship.
find "$STAGE" -name "__pycache__" -type d -prune -exec rm -rf {} +

# Manifest + checksums over everything shipped.
(
  cd "$STAGE"
  find . -type f ! -name "release-manifest.txt" ! -name "MANIFEST.sha256" | sort > release-manifest.txt
  sha256sum $(cat release-manifest.txt) > MANIFEST.sha256
)

{
  echo "release: broadcast-center"
  echo "git_ref: $(git rev-parse "$REF")"
  echo "git_short: $SHA"
  echo "packaged_at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "backend_files: ${#BACKEND_FILES[@]} top-level entries"
  echo "frontend_bundle: $(ls "$STAGE"/frontend/build/static/js/main.*.js | xargs -n1 basename)"
} > "$STAGE/release-info.txt"

mkdir -p "$DIST"
tar -czf "$DIST/yala-$SHA.tar.gz" -C "$STAGE" .
rm -rf "$STAGE"
echo "Built $DIST/yala-$SHA.tar.gz"
sha256sum "$DIST/yala-$SHA.tar.gz"
