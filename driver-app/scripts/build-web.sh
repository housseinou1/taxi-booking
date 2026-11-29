#!/usr/bin/env bash
# Cross-platform (macOS/Linux CI) equivalent of `npm run build` for the driver app.
# Copies the driver env, builds the shared frontend, then stamps the native app type.
set -euo pipefail
cd "$(dirname "$0")/.."

cp ../frontend/.env.driver ../frontend/.env.local
rm -rf ../frontend/build
# CI=false: GitHub Actions sets CI=true which escalates pre-existing eslint
# warnings in the shared frontend to build failures. Match local build behavior.
(cd ../frontend && CI=false GENERATE_SOURCEMAP=false npm run build)
rm -rf ./www
cp -R ../frontend/build ./www
node ../frontend/scripts/stamp-native-app-type.js driver ./www
