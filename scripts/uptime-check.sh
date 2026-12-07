#!/usr/bin/env bash
# Is the live site up? Used by the outside uptime alert (.github/workflows/uptime.yml).
# Usage: bash scripts/uptime-check.sh https://icharge-office-hub.vercel.app/api/health
# "Up" means: HTTP 200 and the answer says "ok":true (site and database both answer).
# Tries 3 times, 20 seconds apart, so one slow answer does not raise an alarm.
# Prints one line "UP ..." or "DOWN ..." and exits 0 (up) or 1 (down).
set -u
URL="${1:?Give the health address}"
TRIES="${TRIES:-3}"
WAIT="${WAIT:-20}"
last=""
for i in $(seq 1 "$TRIES"); do
  body="$(mktemp)"
  code="$(curl -sS -o "$body" -w '%{http_code}' --max-time 20 "$URL" 2>/dev/null || true)"
  [ -n "$code" ] || code="000"
  text="$(head -c 200 "$body" | tr '\n\r' '  ')"
  rm -f "$body"
  if [ "$code" = "200" ] && printf '%s' "$text" | grep -q '"ok":true'; then
    echo "UP (try $i): HTTP $code $text"
    exit 0
  fi
  if [ "$code" = "000" ]; then last="no answer (site unreachable or timed out)"; else last="HTTP $code $text"; fi
  [ "$i" -lt "$TRIES" ] && sleep "$WAIT"
done
echo "DOWN after $TRIES tries: $last"
exit 1
