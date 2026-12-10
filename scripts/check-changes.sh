#!/usr/bin/env bash
# Builder guard (LESSONS L-040, X-006): after any scripted edit, no file the project keeps may have been emptied or lost most of its lines.
# Usage: bash scripts/check-changes.sh        Exit 1 names the file. Run it before every commit (Done Check).
set -euo pipefail
bad=0
while IFS=$'\t' read -r added removed file; do
  [ "$added" = "-" ] && continue                                   # a picture or other non-text file
  [ -f "$file" ] || continue                                       # removed on purpose shows as a deletion in git status
  if [ ! -s "$file" ]; then echo "EMPTY: $file"; bad=1; continue; fi
  kept=$(git show "HEAD:$file" 2>/dev/null | wc -l)
  if [ "$kept" -ge 20 ] && [ "$removed" -gt $((kept * 8 / 10)) ] && [ "$added" -lt $((removed / 4)) ]; then echo "LOST MOST OF ITS LINES: $file (-$removed of $kept, +$added)"; bad=1; fi
done < <(git diff --numstat HEAD)
[ "$bad" = 0 ] && echo "PASS: no kept file was emptied or gutted" || exit 1
