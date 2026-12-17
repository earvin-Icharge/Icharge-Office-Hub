#!/usr/bin/env bash
# Builder only: read from the live database.   Usage: bash scripts/db-read.sh "<select ...>"        -> JSON
#               columns of tables first:              bash scripts/db-read.sh cols <table> [<table> ...]
# Guard (LESSONS L-017): a query that names a table or column that does not exist prints the real names, so the next try is
# read from the database and not typed from memory. It refuses anything that is not one plain read; DRY=1 only says whether
# the query would be sent (nothing reaches the database).
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-dgxzdrrhcyjbomcadunu}"
run() { python3 -c 'import json,sys; print(json.dumps({"query": sys.argv[1]}))' "$1" \
  | curl -s --max-time 60 -X POST -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" -H "Content-Type: application/json" \
      "https://api.supabase.com/v1/projects/$REF/database/query" --data @-; }
cols() { run "select table_name, string_agg(column_name, ', ' order by ordinal_position) as columns from information_schema.columns
               where table_schema = 'public' and table_name = any (string_to_array('$1', ',')) group by 1 order by 1"; }
# The column list of a table must have been printed in the last 12 hours before a query that reads the table is sent (LESSONS L-017,
# repeated 17 Dec 2026: the rule "list the columns first" was skipped twice more). The marks are kept in .git, per copy of the project.
SEEN="$(git rev-parse --git-dir 2>/dev/null || echo /tmp)/oh-cols-seen"
seen() { mkdir -p "$SEEN"; for t in "$@"; do : > "$SEEN/$t"; done; }
if [ "${1:-}" = "cols" ]; then shift; [ $# -ge 1 ] || { echo "Usage: bash scripts/db-read.sh cols <table> [<table> ...]"; exit 2; }
  for t in "$@"; do case "$t" in *[!a-z0-9_]*) echo "STOP: '$t' is not a table name."; exit 2;; esac; done
  cols "$(IFS=,; echo "$*")"; echo; seen "$@"; exit 0
fi
SQL="${1:?Usage: bash scripts/db-read.sh \"<select ...>\"   or   bash scripts/db-read.sh cols <table>}"
python3 - "$SQL" <<'PY' || exit 2
import re, sys
q = sys.argv[1].strip().rstrip(";").strip()
low = re.sub(r"'(?:[^']|'')*'", "''", q.lower())
if not re.match(r"^(select|with)\b", low) or ";" in low or re.search(r"\b(insert|update|delete|truncate|alter|drop|create|grant|revoke|comment|call|do|copy|set)\b", low):
    print("STOP: scripts/db-read.sh only reads (one select). Changes go through a migration file and scripts/db-apply.sh."); sys.exit(1)
PY
if [ -n "${DRY:-}" ]; then echo "DRY: a plain read, it would be sent."; exit 0; fi
NAMED="$(python3 - "$SQL" <<'PY'
import re, sys
print(" ".join(sorted(set(re.findall(r"\b(?:from|join)\s+(?:public\.)?([a-z_][a-z0-9_]*)", re.sub(r"'(?:[^']|'')*'", "''", sys.argv[1].lower()))))))
PY
)"
NEW=""; for t in $NAMED; do [ -n "$(find "$SEEN/$t" -mmin -720 2>/dev/null)" ] || NEW="$NEW $t"; done
if [ -n "$NEW" ]; then
  LIST="$(cols "$(echo $NEW | tr ' ' ',')")"; seen $NEW
  if [ "$LIST" != "[]" ]; then echo "NOT SENT: the columns of a table this query reads were not listed yet. Here they are. Read them, check the query, then send it again:"; echo "$LIST"; exit 3; fi
fi
OUT="$(run "$SQL")"
echo "$OUT"
if echo "$OUT" | grep -q '"message"' && echo "$OUT" | grep -q 'does not exist'; then
  TABLES="$(python3 - "$SQL" <<'PY'
import re, sys
print(",".join(sorted(set(re.findall(r"\b(?:from|join)\s+(?:public\.)?([a-z_][a-z0-9_]*)", sys.argv[1].lower())))))
PY
)"
  { echo; echo "A name in the query is not in the database. The real columns of the tables it reads:"
    [ -n "$TABLES" ] && cols "$TABLES"
    echo; echo "All tables:"
    run "select string_agg(table_name, ', ' order by table_name) as tables from information_schema.tables where table_schema = 'public'"; echo; } >&2
  exit 1
fi
