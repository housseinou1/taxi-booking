#!/usr/bin/env bash
# Replace YALA_SMS_API_KEY in the production env file without the key ever
# appearing in chat, shell history, process arguments or Git.
#
# Run ON THE SERVER, as root, in an interactive terminal:
#   ssh root@142.93.99.142
#   bash /opt/yala/scripts/set-sms-api-key.sh
#
# The key is read with a hidden prompt (nothing is echoed). The previous env
# file is saved to a root-only backup first.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/yala}"
ENV_FILE="${ENV_FILE:-$APP_DIR/backend/taxi/.env.production}"

[ -f "$ENV_FILE" ] || { echo "Env file not found: $ENV_FILE" >&2; exit 1; }

read -r -s -p "Paste the new Moorsyl API key (hidden), then press Enter: " NEW_KEY
echo
case "$NEW_KEY" in
  sk_live_*) ;;
  *) echo "Refusing: a Moorsyl live API key starts with 'sk_live_'." >&2; exit 1 ;;
esac
if [ "${#NEW_KEY}" -lt 20 ] || printf '%s' "$NEW_KEY" | grep -q '[[:space:]]'; then
  echo "Refusing: key is too short or contains whitespace." >&2; exit 1
fi

umask 077
BACKUP="$ENV_FILE.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$ENV_FILE" "$BACKUP"

# Rewrite in Python so the key never appears in a command line.
NEW_KEY="$NEW_KEY" ENV_FILE="$ENV_FILE" python3 - <<'PY'
import os, re
path, key = os.environ["ENV_FILE"], os.environ["NEW_KEY"]
lines = open(path).read().splitlines()
out, done = [], False
for line in lines:
    if re.match(r"^YALA_SMS_API_KEY=", line):
        out.append("YALA_SMS_API_KEY=" + key); done = True
    else:
        out.append(line)
if not done:
    out.append("YALA_SMS_API_KEY=" + key)
open(path, "w").write("\n".join(out) + "\n")
PY
unset NEW_KEY

echo "Updated $ENV_FILE (backup: $BACKUP)."
cd "$APP_DIR"
docker compose up -d --force-recreate django django-replica django-replica-2 celery-worker celery-worker-2 celery-beat
echo "Services restarted. Tell the engineer to run the SMS verification."
