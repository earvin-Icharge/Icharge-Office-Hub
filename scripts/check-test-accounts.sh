#!/usr/bin/env bash
# Guard (LESSONS L-054): a TEST- account must not hold a real place in the company's set-up. Where one does, the app treats a
# test account as a real team head or approver, and counts taken from the database include people who do not exist.
# Usage: bash scripts/check-test-accounts.sh        Reads only. Exit 1 when a TEST- account is found in a real place.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(bash scripts/db-read.sh "
  select 'head of department: ' || d.name as place from public.departments d join public.profiles h on h.id = d.head_id where h.employee_id like 'TEST-%'
  union all
  select 'supervisor of ' || count(*) || ' real ' || case when count(*) = 1 then 'person' else 'people' end from public.profiles p join public.profiles h on h.id = p.supervisor_id
   where h.employee_id like 'TEST-%' and coalesce(p.employee_id, '') not like 'TEST-%' having count(*) > 0
  union all
  select 'backup approver of ' || count(*) || ' real ' || case when count(*) = 1 then 'person' else 'people' end from public.profiles p join public.profiles h on h.id = p.backup_approver_id
   where h.employee_id like 'TEST-%' and coalesce(p.employee_id, '') not like 'TEST-%' having count(*) > 0
  union all
  select 'default owner or backup of issue type: ' || t.name from public.issue_types t join public.profiles h on h.id in (t.default_owner_id, t.backup_id) where h.employee_id like 'TEST-%'
  order by 1")"
echo "$OUT" | python3 -c "
import json, sys
rows = json.load(sys.stdin)
if isinstance(rows, dict): print('CHECK DID NOT RUN:', rows.get('message', rows)); sys.exit(2)
if not rows: print('PASS: no test account holds a real place (department head, supervisor, backup approver, issue type).'); sys.exit(0)
print('FOUND: a test account holds a real place. The owner sets the real person there (Settings); until then leave these out of every count:')
for r in rows: print('  -', r['place'])
sys.exit(1)"
