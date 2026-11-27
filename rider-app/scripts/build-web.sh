#!/usr/bin/env bash
# Cross-platform (macOS/Linux CI) equivalent of `npm run build` for the rider app.
# Copies the rider env, builds the shared frontend, then stamps the native app type.
set -euo pipefail
cd "$(dirname "$0")/.."

cp ../frontend/.env.rider ../frontend/.env.local
rm -rf ../frontend/build
(cd ../frontend && GENERATE_SOURCEMAP=false npm run build)
rm -rf ./www
cp -R ../frontend/build ./www
node ../frontend/scripts/stamp-native-app-type.js rider ./www
