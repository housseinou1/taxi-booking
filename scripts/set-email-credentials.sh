#!/usr/bin/env bash
# Configure production outbound email (verification codes, password resets)
# without the credential ever appearing in chat, shell history, process
# arguments or Git.
#
# Run ON THE SERVER, as root, in an interactive terminal:
#   ssh root@142.93.99.142
#   bash /opt/yala/scripts/set-email-credentials.sh
#
# Supports two providers:
#   1) SendGrid  — host smtp.sendgrid.net, port 2525, user "apikey",
#      password = a SendGrid API key that starts with "SG."
#   2) Mailbox SMTP (Namecheap Private Email) — host mail.privateemail.com,
#      port 587, user = mailbox address (sakho@yalataxi.live). The sender
#      alias noreply@yalataxi.live is separate from the auth user.
#
# The secret is read with a hidden prompt (nothing is echoed). The previous
# env file is saved to a root-only backup first, and a real test message is
# sent to the sender mailbox before services are restarted.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/yala}"
ENV_FILE="${ENV_FILE:-$APP_DIR/backend/taxi/.env.production}"

[ -f "$ENV_FILE" ] || { echo "Env file not found: $ENV_FILE" >&2; exit 1; }

echo "Email provider:"
echo "  1) SendGrid (smtp.sendgrid.net, user 'apikey', password = SG.* API key)"
echo "  2) Mailbox SMTP (e.g. Namecheap Private Email: smtp.privateemail.com)"
read -r -p "Choose 1 or 2: " CHOICE

case "$CHOICE" in
  1)
    NEW_HOST="smtp.sendgrid.net"
    NEW_PORT="2525"
    NEW_USER="apikey"
    read -r -s -p "Paste the SendGrid API key (hidden), then press Enter: " NEW_PASS
    echo
    case "$NEW_PASS" in
      SG.*) ;;
      *) echo "Refusing: a SendGrid API key starts with 'SG.'." >&2; exit 1 ;;
    esac
    ;;
  2)
    read -r -p "SMTP host [mail.privateemail.com]: " NEW_HOST
    NEW_HOST="${NEW_HOST:-mail.privateemail.com}"
    read -r -p "SMTP port [587]: " NEW_PORT
    NEW_PORT="${NEW_PORT:-587}"
    read -r -p "SMTP auth user [sakho@yalataxi.live]: " NEW_USER
    NEW_USER="${NEW_USER:-sakho@yalataxi.live}"
    read -r -s -p "Mailbox/SMTP password (hidden), then press Enter: " NEW_PASS
    echo
    [ -n "$NEW_PASS" ] || { echo "Refusing: empty password." >&2; exit 1; }
    ;;
  *) echo "Invalid choice." >&2; exit 1 ;;
esac

if [ "${#NEW_PASS}" -lt 8 ] || printf '%s' "$NEW_PASS" | grep -q '[[:space:]]'; then
  echo "Refusing: password is too short or contains whitespace." >&2; exit 1
fi

read -r -p "Send a real test email to [noreply@yalataxi.live]: " TEST_TO
TEST_TO="${TEST_TO:-noreply@yalataxi.live}"

echo "Testing SMTP auth + delivery to $TEST_TO ..."
NEW_HOST="$NEW_HOST" NEW_PORT="$NEW_PORT" NEW_USER="$NEW_USER" \
NEW_PASS="$NEW_PASS" TEST_TO="$TEST_TO" python3 - <<'PY'
import os, smtplib, sys
host, port, user, pw, to = (os.environ["NEW_HOST"], int(os.environ["NEW_PORT"]),
    os.environ["NEW_USER"], os.environ["NEW_PASS"], os.environ["TEST_TO"])
try:
    s = smtplib.SMTP(host, port, timeout=30)
    s.ehlo(); s.starttls(); s.ehlo()
    s.login(user, pw)
    s.sendmail("Yala <noreply@yalataxi.live>", to,
        "From: Yala <noreply@yalataxi.live>\r\nTo: %s\r\n"
        "Subject: YALA email verification test\r\n\r\n"
        "SMTP credential test OK." % to)
    s.quit()
    print("TEST SEND: OK")
except Exception as e:
    print("TEST SEND FAILED:", e, file=sys.stderr)
    sys.exit(1)
PY

umask 077
BACKUP="$ENV_FILE.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$ENV_FILE" "$BACKUP"

NEW_HOST="$NEW_HOST" NEW_PORT="$NEW_PORT" NEW_USER="$NEW_USER" \
NEW_PASS="$NEW_PASS" ENV_FILE="$ENV_FILE" python3 - <<'PY'
import os, re
path = os.environ["ENV_FILE"]
vals = {
    "EMAIL_HOST": os.environ["NEW_HOST"],
    "EMAIL_PORT": os.environ["NEW_PORT"],
    "EMAIL_USE_TLS": "True",
    "EMAIL_USE_SSL": "False",
    "EMAIL_HOST_USER": os.environ["NEW_USER"],
    "EMAIL_HOST_PASSWORD": os.environ["NEW_PASS"],
    "DEFAULT_FROM_EMAIL": "noreply@yalataxi.live",
}
lines = open(path).read().splitlines()
out, seen = [], set()
for line in lines:
    m = re.match(r"^([A-Z_]+)=", line)
    if m and m.group(1) in vals:
        out.append(m.group(1) + "=" + vals[m.group(1)])
        seen.add(m.group(1))
    else:
        out.append(line)
for k, v in vals.items():
    if k not in seen:
        out.append(k + "=" + v)
open(path, "w").write("\n".join(out) + "\n")
PY
unset NEW_PASS

echo "Updated $ENV_FILE (backup: $BACKUP)."
cd "$APP_DIR"
docker compose up -d --force-recreate django django-replica django-replica-2 celery-worker celery-worker-2 celery-beat
echo "Services restarted. Verify delivery, then confirm in the release report."
