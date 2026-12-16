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
# Guard (LESSONS L-010, repeat of 16 Dec 2026): a release note is applied only after the whole-app text-fit scan passed on these
# very pages. The scan writes the stamp itself (WHO=TEST-LDR node scripts/check-text-fits.mjs, no ONLY); it is never written by hand.
case "$(basename "$1")" in *_release_*)
  WANT="$(git -C "$ROOT" rev-parse HEAD:src 2>/dev/null) $(git -C "$ROOT" rev-parse HEAD:messages 2>/dev/null)"
  HAVE="$(cut -d' ' -f1-2 "$ROOT/.text-fit-scan" 2>/dev/null || true)"
  if [ -z "${SCAN_OK:-}" ] && [ "$WANT" != "$HAVE" ]; then
    echo "STOP: no passed whole-app text-fit scan is on record for these pages."
    echo "Run it before publishing:  WHO=TEST-LDR node scripts/check-text-fits.mjs   (it writes the stamp when every page passes)"
    echo "or, when the scan cannot be run, say why:  SCAN_OK=\"reason\" bash scripts/db-apply.sh $1   (and report it as not checked)"
    exit 4
  fi;;
esac
# DRY=1 stops here: it shows that the guards let the file through, and applies nothing.
if [ -n "${DRY:-}" ]; then echo "DRY: the guards pass; nothing was applied."; exit 0; fi
python3 -c "import json,sys;print(json.dumps({'query':open(sys.argv[1]).read()}))" "$1" \
 | curl -s -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" -H "Content-Type: application/json" \
   -X POST "https://api.supabase.com/v1/projects/$REF/database/query" --data @-
