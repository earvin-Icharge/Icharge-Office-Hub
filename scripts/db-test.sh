#!/usr/bin/env bash
# Builder only: run one database test file inside a trial that is always undone (the file ends by raising ROLLBACK-TEST-RESULTS).
# Usage: bash scripts/db-test.sh scripts/db-tests/<file>.sql     Optional: PRE=<migration.sql> trial-runs a migration first.
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-dgxzdrrhcyjbomcadunu}"
# Every trial starts from a clean day for the test accounts: the "already sent today" marks (morning digest and the like) that an
# earlier test window left for them are removed inside the trial, so a trial gives the same result at any time of day (LESSONS L-053).
CLEAN_DAY="delete from public.reminder_log where entity_id in (select id from public.profiles where employee_id like 'TEST-%');"
{ echo "begin;"; echo "$CLEAN_DAY"; [ -n "${PRE:-}" ] && cat "$PRE"; cat "$1"; } \
 | python3 -c "import json,sys;print(json.dumps({'query':sys.stdin.read()}))" \
 | curl -s --max-time 120 -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" -H "Content-Type: application/json" \
     -X POST "https://api.supabase.com/v1/projects/$REF/database/query" --data @- \
 | python3 -c "
import json,sys
d=json.load(sys.stdin); m=d.get('message','') if isinstance(d,dict) else ''
if 'ROLLBACK-TEST-RESULTS' not in m: print('TEST DID NOT FINISH:', d); sys.exit(2)
body=m.split('ROLLBACK-TEST-RESULTS',1)[1].split('CONTEXT:')[0].strip(); print(body)
sys.exit(1 if 'BAD' in body else 0)"
