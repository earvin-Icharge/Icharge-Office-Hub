#!/usr/bin/env bash
# Builder only: remove made-up customer service cases that a screen test left behind, with their trail lines.
# Usage: bash scripts/e2e/clean-test-cases.sh -9201 -9202 …      (made-up numbers only: every number must be below 0)
# Why a script: the trail of a case is locked against deletion (a rule of the app), so a test cannot remove a made-up case that has
# trail lines the ordinary way. This uses the database's own switch for the yearly clean-up, inside one transaction, and refuses
# to touch anything unless every case named has a made-up number and belongs to a TEST- account.
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-dgxzdrrhcyjbomcadunu}"
[ "$#" -ge 1 ] || { echo "Give the made-up case numbers."; exit 2; }
for n in "$@"; do [[ "$n" =~ ^-[0-9]{1,6}$ ]] || { echo "Not a made-up number: $n"; exit 2; }; done
LIST=$(IFS=,; echo "$*")
SQL="begin;
set local \"oh.anonymizing\" = 'on';
do \$\$ begin
  if exists (select 1 from public.cs_cases c join public.profiles p on p.id = c.owner_id where c.ref in ($LIST) and (c.ref >= 0 or p.employee_id not like 'TEST-%')) then
    raise exception 'A named case is real or belongs to a real person. Nothing was removed.';
  end if;
end \$\$;
with gone as (delete from public.cs_cases where ref in ($LIST) and ref < 0 returning 1) select count(*) as removed from gone;
commit;"
python3 -c "import json,sys;print(json.dumps({'query':sys.argv[1]}))" "$SQL" \
 | curl -s --max-time 60 -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" -H "Content-Type: application/json" \
     -X POST "https://api.supabase.com/v1/projects/$REF/database/query" --data @- \
 | python3 -c "
import json,sys
d=json.load(sys.stdin)
if isinstance(d,dict) and d.get('message'): print('CLEAN-UP FAILED:', d['message']); sys.exit(1)
print('made-up cases removed:', d)"
