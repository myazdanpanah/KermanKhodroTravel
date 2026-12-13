#!/usr/bin/env bash
# Host side of the update page.
#
# The web app cannot change its own code (that would need the docker socket),
# so it only records the request. This script runs from cron, asks the app for
# a due request, runs deploy.sh, and reports the result back.
#
# Install with:
#   crontab -e
#   */5 * * * * /home/nexivo/KermanKhodroTravel/deploy/update-window.sh >> /var/log/nexivo-update.log 2>&1
#
# Reads API_BASE and UPDATE_AGENT_TOKEN from the .env next to docker-compose.prod.yml.

set -euo pipefail

cd "$(dirname "$0")/.."

[ -f .env ] && set -a && . ./.env && set +a

API_BASE="${API_BASE:-http://127.0.0.1:${NEXIVO_HTTP_PORT:-18080}}"
TOKEN="${UPDATE_AGENT_TOKEN:-}"

if [ -z "$TOKEN" ]; then
  echo "[update-window] UPDATE_AGENT_TOKEN is empty; nothing to do"
  exit 0
fi

response="$(curl -fsS -H "X-Update-Token: ${TOKEN}" "${API_BASE}/api/v1/updates/agent/due/" || true)"
request_id="$(printf '%s' "$response" | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2 || true)"

if [ -z "$request_id" ]; then
  exit 0
fi

echo "[update-window] starting request ${request_id}"
if ./deploy.sh; then
  ok=true
  message="آپدیت با موفقیت انجام شد"
else
  ok=false
  message="آپدیت ناموفق بود؛ سامانه به نسخهٔ قبل برگشت"
fi

curl -fsS -X POST \
  -H "X-Update-Token: ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{\"ok\": ${ok}, \"message\": \"${message}\"}" \
  "${API_BASE}/api/v1/updates/agent/requests/${request_id}/result/" >/dev/null || true

echo "[update-window] request ${request_id} finished (ok=${ok})"
