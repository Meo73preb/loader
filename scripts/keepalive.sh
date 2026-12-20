#!/usr/bin/env bash
# Giữ Render Free luôn thức bằng ping từ BÊN NGOÀI.
# Lý do: process có thể bị Render cho ngủ; timer trong process cũng ngủ theo.
#
# Dùng:
#   chmod +x scripts/keepalive.sh
#   ./scripts/keepalive.sh https://your-service.onrender.com
#
# Chạy trên một máy/VPS luôn bật, hoặc dùng cron ở nơi khác.

set -u
BASE_URL="${1:-}"

if [ -z "$BASE_URL" ]; then
  echo "Dùng: $0 https://your-service.onrender.com" >&2
  exit 1
fi

BASE_URL="${BASE_URL%/}"
echo "[keepalive] Ping $BASE_URL/health mỗi 300 giây. Ctrl+C để dừng."

while true; do
  TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  STATUS="$(curl -s -o /dev/null -w '%{http_code}' --max-time 90 "$BASE_URL/health" || echo 000)"
  echo "[$TIME] GET /health -> $STATUS"
  sleep 300
done
