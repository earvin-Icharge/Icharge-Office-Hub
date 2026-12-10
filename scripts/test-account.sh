#!/usr/bin/env bash
# Builder only: switch a TEST- account on or off the same way the app does (Settings > Access: profile, sign-in block,
# audit entry), and on "off" also end its sign-ins and remove its test devices. Ask the owner first, say for how long,
# and switch it off within that time (LESSONS L-024, L-026, L-030).
# Usage: bash scripts/test-account.sh on  TEST-LDR "why, and the time the owner approved"
#        bash scripts/test-account.sh off TEST-LDR "why"
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${1:-}"; WHO="${2:-}"; WHY="${3:-}"
[[ "$MODE" == on || "$MODE" == off ]] || { echo "First word must be on or off."; exit 1; }
[[ "$WHO" == TEST-* ]] || { echo "Only TEST- accounts can be switched here."; exit 1; }
[ "${#WHY}" -ge 3 ] || { echo "Give a reason (it goes into the audit log)."; exit 1; }
REF="${SUPABASE_PROJECT_REF:-dgxzdrrhcyjbomcadunu}"
sql() {
  python3 -c "import json,sys;print(json.dumps({'query':sys.argv[1]}))" "$1" \
   | curl -s --max-time 60 -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" -H "Content-Type: application/json" \
     -X POST "https://api.supabase.com/v1/projects/$REF/database/query" --data @-
}
Q_WHO="${WHO//\'/\'\'}"; Q_WHY="${WHY//\'/\'\'}"
if [ "$MODE" = on ]; then
  # Two chats must not share a test account: the other chat's switch-off ends this chat's test sign-in (LESSONS L-041).
  sql "select 'ALREADY ON since ' || to_char(a.at at time zone 'Asia/Manila', 'HH24:MI') || ' (' || coalesce(a.new ->> 'reason', 'no reason written') || '). Another chat may be using it: its switch-off will end your test.' as warning
       from public.profiles p left join lateral (select at, new from public.audit_log where subject_profile_id = p.id and action = 'reactivate' order by at desc limit 1) a on true
       where p.employee_id = '$Q_WHO' and p.active" | python3 -c "import json,sys; [print(r['warning']) for r in json.load(sys.stdin)]"
  sql "with u as (update public.profiles set active = true, access_changed_at = now() where employee_id = '$Q_WHO' and not active returning id)
       insert into public.audit_log (actor_id, action, table_name, record_id, subject_profile_id, new)
       select null, 'reactivate', 'profiles', id, id, jsonb_build_object('reason', '$Q_WHY') from u returning subject_profile_id" > /dev/null
  BAN=none
else
  sql "with u as (update public.profiles set active = false, access_changed_at = now() where employee_id = '$Q_WHO' and active returning id),
            a as (insert into public.audit_log (actor_id, action, table_name, record_id, subject_profile_id, new)
                  select null, 'deactivate', 'profiles', id, id, jsonb_build_object('reason', '$Q_WHY') from u returning 1),
            s as (delete from auth.sessions where user_id = (select id from public.profiles where employee_id = '$Q_WHO') returning 1)
       delete from public.user_devices where profile_id = (select id from public.profiles where employee_id = '$Q_WHO')" > /dev/null
  BAN=876000h
fi
# The sign-in block, exactly as the app sets it (src/app/(app)/settings/access/actions.ts).
WHO="$WHO" BAN="$BAN" node --input-type=module -e '
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/scripts/x.mjs");
require("dotenv").config({ path: ".env.local", quiet: true });
const { createClient } = require("@supabase/supabase-js");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: p } = await admin.from("profiles").select("id").eq("employee_id", process.env.WHO).single();
const { error } = await admin.auth.admin.updateUserById(p.id, { ban_duration: process.env.BAN });
if (error) { console.error("Sign-in block not changed: " + error.message); process.exit(1); }
'
sql "select p.employee_id, p.active, (u.banned_until is not null and u.banned_until > now()) as sign_in_blocked,
            (select count(*) from auth.sessions s where s.user_id = p.id) as sign_ins,
            (select count(*) from public.user_devices d where d.profile_id = p.id) as devices
       from public.profiles p join auth.users u on u.id = p.id where p.employee_id like 'TEST-%' order by 1"
echo
