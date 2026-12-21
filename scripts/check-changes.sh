#!/usr/bin/env bash
# Builder guard (LESSONS L-040, X-006): after any scripted edit, no file the project keeps may have been emptied or lost most of its lines.
# Usage: bash scripts/check-changes.sh        Exit 1 names the file. Run it before every commit (Done Check).
set -euo pipefail
bad=0
while IFS=$'\t' read -r added removed file; do
  [ "$added" = "-" ] && continue                                   # a picture or other non-text file
  [ -f "$file" ] || continue                                       # removed on purpose shows as a deletion in git status
  if [ ! -s "$file" ]; then echo "EMPTY: $file"; bad=1; continue; fi
  kept=$({ git show "HEAD:$file" 2>/dev/null || true; } | wc -l)   # a new file is not in the last commit: 0 lines kept, and the check goes on (it used to stop here without a word)
  if [ "$kept" -ge 20 ] && [ "$removed" -gt $((kept * 8 / 10)) ] && [ "$added" -lt $((removed / 4)) ]; then echo "LOST MOST OF ITS LINES: $file (-$removed of $kept, +$added)"; bad=1; fi
done < <(git diff --numstat HEAD)
# A changed or new test script must at least read as a script (LESSONS L-039: a name used twice stops it before it starts).
while read -r file; do
  [ -f "$file" ] || continue
  node --check "$file" 2>/dev/null || { echo "DOES NOT READ AS A SCRIPT: $file  (run: node --check $file)"; bad=1; }
  # A changed or new screen test that compares "before" and "after" on the live database must use sinceThen() from the test helper:
  # real people work while a test runs, so a plain count of a whole table proves nothing (LESSONS L-052, repeated 16 Dec 2026).
  case "$file" in scripts/e2e/*) if grep -q 'JSON.stringify(after) === JSON.stringify(before)' "$file" && ! grep -q 'sinceThen(' "$file"; then echo "COMPARES PLAIN COUNTS BEFORE AND AFTER: $file  (use standing() and sinceThen() from scripts/e2e/helper.mjs)"; bad=1; fi;; esac
  # A changed or new screen test may only name hooks (data-...) that a page really has: a hook typed from memory stops the test
  # in the middle of the timed window (LESSONS L-017, repeated 17 Dec 2026). A test that builds its own page (setContent) is left out.
  case "$file" in scripts/e2e/*) if ! grep -q 'setContent(' "$file"; then for hook in $(grep -o 'data-[a-z][a-z0-9-]*' "$file" | sort -u); do
    grep -rqF -- "$hook" src/ || { echo "NAMES A HOOK NO PAGE HAS: $file  ($hook is nowhere under src/)"; bad=1; }; done; fi;; esac
done < <({ git diff --name-only HEAD; git ls-files --others --exclude-standard; } | grep -E '\.mjs$' || true)
# Every form that saves something must be the shared <SaveForm> (it takes no second press while a save is on its way). A plain
# <form action={...}> let one note be saved three times on a slow connection (owner's report, 17 Dec 2026; LESSONS "Data", double taps).
# Left plain on purpose: forms that only open a file or a map or leave the app (the page never hears that they ended), and GET forms.
plain=$(grep -rnE '<form([^>]*action=\{|[[:space:]]*$)' src --include=*.tsx | grep -v '^src/components/SaveForm.tsx:' \
  | grep -vE 'action=\{(openAttachment|openProof|openDocument|signInWithMicrosoft)\}|action=\{here\} method="get"' || true)
if [ -n "$plain" ]; then echo "A SAVING FORM IS NOT A SaveForm (use <SaveForm> from src/components/SaveForm.tsx):"; echo "$plain" | cut -c1-160; bad=1; fi
# No bright lime on light pages (owner, 21 Dec 2026: "not really comfortable in the eyes using light green"). The lime lives only in the
# --color-lime setting (dark menu) and in the Android notification colour; anywhere else, as a class or as a colour typed in style text,
# is a place a colour change did not reach (LESSONS L-058, repeated: the sign-in-link page kept a lime button after 1.0.30).
lime=$(grep -rniE '8fd220|143, *210, *32' src public --include=*.tsx --include=*.ts --include=*.css --include=*.svg --include=*.html --include=*.js \
  | grep -vE '^src/app/globals\.css:[0-9]+:  --color-lime: #8fd220;|^src/lib/push\.ts:' || true)
if [ -n "$lime" ]; then echo "BRIGHT LIME OUTSIDE THE DARK MENU (use the theme's greens, see src/app/globals.css):"; echo "$lime" | cut -c1-160; bad=1; fi
[ "$bad" = 0 ] && echo "PASS: no kept file was emptied or gutted, every saving form is a SaveForm, no bright lime outside the dark menu" || exit 1
