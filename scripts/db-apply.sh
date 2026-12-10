#!/usr/bin/env bash
# Builder only: run one SQL file on the Supabase project through the Management API.
# Usage: bash scripts/db-apply.sh supabase/migrations/<file>.sql
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-dgxzdrrhcyjbomcadunu}"
# Guard (LESSONS L-027, L-043): a database change goes live at once, the pages only when they are published.
# While the pages here are not the live pages, say first why the live pages are not affected: LIVE_OK="reason" bash scripts/db-apply.sh <file>
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -z "${LIVE_OK:-}" ] && git -C "$ROOT" rev-parse --verify -q origin/main >/dev/null 2>&1 && ! git -C "$ROOT" diff --quiet origin/main -- src messages; then
  echo "STOP: the pages here are not the pages that are live (src/ or messages/ differ from origin/main)."
  echo "Check what the live pages read and show after this change. Then publish first, or run again with"
  echo "  LIVE_OK=\"why the live pages are not affected\" bash scripts/db-apply.sh $1     (and publish within minutes)"
  exit 3
fi
python3 -c "import json,sys;print(json.dumps({'query':open(sys.argv[1]).read()}))" "$1" \
 | curl -s -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" -H "Content-Type: application/json" \
   -X POST "https://api.supabase.com/v1/projects/$REF/database/query" --data @-
