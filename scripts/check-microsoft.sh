#!/usr/bin/env bash
# Builder check: is "Sign in with Microsoft" set up correctly in Supabase? Prints no secret.
# Usage: bash scripts/check-microsoft.sh        (exit 0 = all good, 1 = something is wrong)
# Catches the usual slips (LESSONS L-022): nothing saved, Tenant ID pasted as the Application ID, a wrong tenant URL.
# It cannot test the secret itself, so it also reads the sign-in log for the last real try (LESSONS L-023).
set -euo pipefail
cd "$(dirname "$0")/.."
REF="${SUPABASE_PROJECT_REF:-dgxzdrrhcyjbomcadunu}"
set -a; . ./.env.local; set +a
curl -s --max-time 20 -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" "https://api.supabase.com/v1/projects/$REF/config/auth" > /tmp/oh-auth-config.$$ 
loc="$(curl -s -o /dev/null -D - --max-time 15 "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/authorize?provider=azure&scopes=email%20openid%20profile" | tr -d '\r' | grep -i '^location:' | cut -d' ' -f2- || true)"
# The account list: the app must ask for it, and Supabase must pass the request on to Microsoft (LESSONS L-049).
pick="$(curl -s -o /dev/null -D - --max-time 15 "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/authorize?provider=azure&scopes=email%20openid%20profile&prompt=select_account" | tr -d '\r' | grep -i '^location:' | cut -d' ' -f2- || true)"
asks="$(grep -c 'queryParams: { prompt: "select_account" }' src/app/login/actions.ts || true)"
pub="$(curl -s --max-time 15 "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/settings" -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY")"
log="$(curl -s -G --max-time 30 -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" "https://api.supabase.com/v1/projects/$REF/analytics/endpoints/logs" \
  --data-urlencode "sql=select timestamp, event_message from logs where source = 'auth_logs' and event_message like '%/callback%' order by timestamp desc limit 40" \
  --data-urlencode "iso_timestamp_start=$(date -u -d '-24 hours' +%Y-%m-%dT%H:%M:%SZ)" --data-urlencode "iso_timestamp_end=$(date -u +%Y-%m-%dT%H:%M:%SZ)" || true)"
LOC="$loc" PICK="$pick" ASKS="$asks" PUB="$pub" REF="$REF" LOG="$log" python3 - /tmp/oh-auth-config.$$ <<'PY'
import json, os, re, sys
d = json.load(open(sys.argv[1])); os.remove(sys.argv[1])
G = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
cid = d.get("external_azure_client_id") or ""; url = d.get("external_azure_url") or ""
m = re.fullmatch(r"https://login\.microsoftonline\.com/(" + G + r")/?", url)
tenant = m.group(1).lower() if m else ""
loc = os.environ.get("LOC", "")
checks = [
    ("Switched on in Supabase", d.get("external_azure_enabled") is True),
    ("Public settings say Microsoft is on", json.loads(os.environ["PUB"]).get("external", {}).get("azure") is True),
    ("Application (client) ID is saved and looks like an ID", bool(re.fullmatch(G, cid))),
    ("Secret is saved", bool(d.get("external_azure_secret"))),
    ("Tenant URL is https://login.microsoftonline.com/<tenant ID>", bool(m)),
    ("Application ID is NOT the Tenant ID", bool(cid) and cid.lower() != tenant),
    ("The button sends people to this tenant with this Application ID", bool(tenant) and f"/{tenant}/oauth2/v2.0/authorize" in loc and f"client_id={cid}" in loc),
    ("Microsoft sends people back to this project", f"redirect_uri=https%3A%2F%2F{os.environ['REF']}.supabase.co%2Fauth%2Fv1%2Fcallback" in loc),
    ("The button asks Microsoft to show the account list (a person with two accounts can choose)", os.environ.get("ASKS") == "1" and "prompt=select_account" in os.environ.get("PICK", "")),
]
bad = 0
for name, ok in checks:
    print(("PASS  " if ok else "FAIL  ") + name); bad += not ok
# The last real try: Supabase's sign-in log says whether Microsoft accepted the secret.
REASONS = {
    "AADSTS7000215": "Microsoft refused the secret. The Secret ID or an old Value was pasted; paste the Value of a NEW secret.",
    "AADSTS7000222": "The secret has expired. Make a new one in Entra and paste its Value.",
    "AADSTS700016": "Microsoft does not know this Application ID in this tenant.",
    "AADSTS50011": "The return address is not listed in the Entra app (Authentication > Web > Redirect URIs).",
    "AADSTS65001": "Admin consent has not been granted for the app.",
}
try:
    rows = [(r["timestamp"], json.loads(r["event_message"])) for r in json.loads(os.environ.get("LOG") or "{}").get("result", [])]
    rows = [(t, e) for t, e in rows if e.get("path") == "/callback"]
except (ValueError, KeyError, TypeError) as e:
    rows = None; print(f"FAIL  Could not read the sign-in log ({e})"); bad += 1
if rows == []:
    print("NOT TESTED  Nobody tried a real Microsoft sign-in in the last 24 hours. Sign in once for real.")
elif rows:
    last = rows[0][1].get("request_id")
    errs = [e.get("error") or e.get("msg") for t, e in rows if e.get("request_id") == last and (e.get("error") or e.get("level") == "error")]
    when = rows[0][0][:16].replace("T", " ") + " UTC"
    if errs:
        code = re.search(r"AADSTS\d+", errs[0] or "")
        why = REASONS.get(code.group(0) if code else "", (errs[0] or "")[:160])
        print(f"FAIL  Last real sign-in try ({when}): {code.group(0) if code else 'error'}. {why}"); bad += 1
    else:
        print(f"PASS  Last real sign-in try ({when}) went through")
sys.exit(1 if bad else 0)
PY
