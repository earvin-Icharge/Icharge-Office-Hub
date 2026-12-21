# LESSONS.md — Mistakes I must not repeat

Read this before every task. Newest lessons at the bottom of "All Lessons".
Never put passwords, API keys, or customer data in this file.

## Top Rules (repeated or high-risk — follow always)

- NEVER put the Supabase service_role key, or any secret, in front-end code or in a NEXT_PUBLIC_ variable.
- ALWAYS turn on RLS and write its policies in the same migration for every new table.
- ALWAYS run the Done Check (LESSONS-SPEC.md Section 5) before saying "done".
- NEVER rewrite 01-SPEC.md / SPEC.md. Edit in place, and only when asked.
- NEVER keep a test account on past the time the owner approved; switch it off first, then ask for more time (L-026).
- NEVER use one test account in two tests at the same time, in two chats or in one: run tests that share an account one after the other, and NEVER accept a scan whose lines say "no heading" (L-041, repeated x2; guard: `scripts/e2e/one-at-a-time.mjs`, built into the test helper and the whole-app scan).
- NEVER apply a database change that removes, renames or fills something the live pages read until the new pages are tested and ready to publish in the same step; apply and publish back to back (L-027, repeated x2: L-043; guard: `scripts/db-apply.sh` stops while the pages here are not the live pages).
- ALWAYS screenshot every changed page at 360 px, and a new table or side-by-side layout also at an in-between width (about 1000 px, with the side menu showing), and run the whole-app scan scripts/check-text-fits.mjs before publishing (it writes a stamp that `scripts/db-apply.sh` asks for before a release note), also after changing names in the data; ALWAYS look at a page in every state that shows another form or button; NEVER put text that people type in an ordinary dropdown, use `PickOne`; ALWAYS size a column or a choice box for its longest content (a date with its year, the longest choice of a dropdown, not the one shown first) and measure every choice at every width where the number of boxes per line changes (layouts broke 9 times: L-002, L-010 x6, L-011, L-035).
- ALWAYS save test helpers and guards in the repo; a guard that is not in git does not exist (X-002).
- ALWAYS test login on a real phone, in the Android app (close and reopen), from a chat/email link, on the boss's own device, and in a browser that is already signed in to a second account of the same sign-in service, before saying login works (X-004, repeated x7: L-049).
- ALWAYS use the shared browser test helper: exact address, wait for the result, TEST- accounts only, never English text or network idle, and print each result as it goes (X-003 repeated x7, L-015 repeated x2).
- ALWAYS write anything Earvin must do as numbered steps (one action each, exact link or menu path, what he will see when it worked), with no code words; and ALWAYS look up past answers before asking him, and ask each question once (X-009, repeated).
- NEVER let a script rewrite or empty a file the project keeps: change only the needed lines, then run `bash scripts/check-changes.sh` and read `git diff` before going on (X-006, repeated x2: L-016, L-040).
- ALWAYS give every made-up row in a test every field the table needs, with values read from the table's own rules and settings, never typed from what I remember; the same goes for any line of a kept file a script looks for: find it by its key, never by wording typed from memory; and NEVER type a table or column name into a query from memory: list the columns first with `bash scripts/db-read.sh cols <table>`, as a command of its own, and read the list before writing the query; NEVER name a page hook (data-...) in a screen test from memory: search the page for it first; ALWAYS run a test's clean-up and every look-up it does outside the browser once (`CLEAN_TRIAL=1`) before the timed window (L-017, repeated x9; guards: `scripts/add-texts.py` for the text files, `scripts/db-read.sh` for reads (it sends no query on a table whose columns it has not listed in the last 12 hours), the `CLEAN_TRIAL=1` mode of each screen test, the hook check in `scripts/check-changes.sh`).
- ALWAYS point a screen check at the one thing it checks and at what is on screen at that step: its own data- hook, never the whole page or its source, and never a button an earlier step of the same test already used; ALWAYS open a fold before waiting for or reading anything inside it, and read such text with `seenText()` from the test helper (it stops the test when the text is not on screen), and measure whether things fit their card with `outsideOf()` from the test helper (it counts only what is shown); ALWAYS let each pass of a test remove what it made before the next pass starts; ALWAYS work a test's expected order or value out from the page's rule as the spec says it, never from how the made-up rows happen to be named; ALWAYS let a check's own proof work in every language of the app; ALWAYS run a new screen test on a copy of the live version too (`bash scripts/e2e/old-version.sh start`) and read every line: each line about the new behaviour must FAIL there, and a check that "nothing more happened" must wait as long as the thing would take to arrive (L-044, repeated x10).
- ALWAYS count a number in a sentence or label the same way as the list or cards beside it, and compare the two in the screen test (L-046, repeated x2).
- NEVER compare a plain count of a whole table before and after a test on the live database (real people work meanwhile); ALWAYS count only what the test accounts own and check the real rows with `standing()` and `sinceThen()` from the test helper; NEVER press a button that can change a real record in a test, and NEVER try out a refusal with a line that would change real data if the refusal failed (use a dry run); NEVER run an older test that still compares plain counts beside another test (L-052, repeated x4; guard: `scripts/e2e/one-at-a-time.mjs` stops it).
- NEVER let a test's result depend on the time of day, on what already happened that day, or on the state of the real data: work expected numbers out in the test, start every trial from a clean day for the test accounts, and compare real rows only with themselves, before and after; NEVER let a test lean on who holds a real place (a department's head) or on how fresh the real data is: make the place inside the trial, work the expected result out from the data; ALWAYS give a test that needs rows in a certain state made-up rows of its own, and work out what a test account's on/off state means for the expected result (L-053, repeated x6; guards: `scripts/db-test.sh` clears their "already sent today" marks inside each trial; lines F0 and F12 of `scripts/db-tests/file-versions.sql`; the start check of `scripts/e2e/rental-story.mjs`, tried with `CLEAN_TRIAL=1`).
- ALWAYS check who is behind a number before telling it to the owner or asking him about it: leave out TEST- accounts and switched-off accounts, and run `bash scripts/check-test-accounts.sh` before any question about people, teams or heads; ALWAYS correct a wrong statement to him in the next message (L-054, repeated x2).
- ALWAYS search a file for a name before adding a variable, helper or column with that name, and write new test parts from what the file already has; NEVER let a new check use a value left in a variable by an earlier check: make the value in the check itself and let the check prove it is the value it means; NEVER write a one-off helper outside the project folder when it needs the project's packages: add the step to the project's own script (L-039, repeated x4; guards: `scripts/check-changes.sh` reads every changed test script; `ONLY_COMPARE=1` in `scripts/load-rental-file.ts`).
- ALWAYS build every form that saves something with the shared `SaveForm` (it takes no second press while a save is on its way), and give a save that adds a line nobody can remove a one-time key that the database checks; NEVER write a plain `<form action={...}>` for a save (L-056, repeat of the imported double-tap rule; guard: `scripts/check-changes.sh` stops a plain saving form).
- ALWAYS list every place a colour or look is used, with a picture of each kind, before asking the owner about a look change, and search every way a colour can be written (style classes, colour codes, plain style text, pictures) before saying it is changed (L-058, repeated x2; guards: `scripts/e2e/shots-buttons.mjs`, the lime check in `scripts/check-changes.sh`).
- ALWAYS fix an error at its root cause, even if more than half of the code must be rewritten; NEVER use a bandage fix (workaround, extra retry, special case, longer timeout, hidden error); NEVER change the app's content (texts, data, rules, features, what users see) while fixing; ask Earvin first if a real fix would. [Earvin, 2026-12-10]

## Every app: start and finish (follow always)

Start: before the first code of any app, phase or release.
- ALWAYS read this file (Top Rules, "Before building", Cross-project lessons) first, and tell Earvin the 3–5 rules that apply before building.
- ALWAYS ask the pre-flight questions and confirm the platforms and the account (office or family) before creating anything (see "Before building").
- ALWAYS keep one chat per app and per release; NEVER do or report another app's work in an app's chat.
- ALWAYS check the Cross-project lessons X-010 to X-018 and name the guard this app has for each; where it has none, say so to Earvin and add it in this app's own chat before the work it protects.

Finish: after each phase, each release, and when an app is finished.
- ALWAYS do a lessons review before saying it is finished: go through the chat, commits, failed commands, fixes that took more than one try, and everything Earvin corrected or reported, and record every one as a lesson now (LESSONS-SPEC.md Section 2 lists what counts).
- ALWAYS mark repeats (REPEATED xN, add a guard, move to Top Rules), and mark any lesson that can happen in other apps "Cross-app" in the report, so a lessons chat copies it to every app's LESSONS.md as X-xxx.
- ALWAYS write "Lessons review done: date, N new lessons" in the build status file, and give Earvin the Section 6 table; if none, say "No new lessons this session."

## Starter Rules (Next.js + Supabase + Vercel)

- ALWAYS make database changes as migration files, never by editing in the Supabase dashboard only.
- ALWAYS add a new env variable in three places: .env.local, .env.example (name only, no value), and Vercel project settings.
- ALWAYS store dates and times as timestamptz (UTC) and show them in Asia/Manila time.
- ALWAYS add "use client" only to files that need browser features (clicks, state, window). Keep everything else on the server.
- ALWAYS check what a file does before changing it. NEVER change files outside the current task without asking.
- ALWAYS add new text to every app language file (no hard-coded English in screens).
- ALWAYS ask Earvin when the spec is unclear. NEVER guess a business rule.

## Rules from Earvin's other apps (imported 2026-11-27, trimmed)

From the pack "Earvin-App-Lessons-2026-11-28" (≈190 lessons from 15 apps). Kept only what fits Next.js + Supabase + Vercel + the Capacitor Android app. Left out: Expo/EAS/OTA, React Native, Windows laptop setup, Game Night and quiz content. Archive numbers (#) are in brackets.

### Before building
- ALWAYS search for an existing app, page or feature before making a new one. [#154]
- ALWAYS ask these in one message before the first code of a new app: where it must run (Android app, iPhone/iOS app, web browser on phone, web browser on computer: one, several or all); exact phone (photo of Settings → About phone); one or several devices; logo and exact app name; push notifications; paid APIs (cost per run). [pre-flight, #151, #156, #157]
- ALWAYS write the platform answer as a "Platforms" line at the top of the spec and the build status file, and state it again at the start of each phase and before any new feature ("works on: Android app + web"). NEVER assume a platform that is not on that line. [Earvin, 2026-12-07]
- ALWAYS confirm the account before creating or deploying anything: office apps (iCharge, Sunny Foods) use only the office account earvin@icharge.com.ph (Supabase org "earvin-Icharge's Org", Vercel team icharge1, GitHub earvin-Icharge); family apps use only Earvin's personal account. NEVER mix them; if the connected account does not match the app, stop and ask. [Earvin, 2026-12-08]
- ALWAYS map every numbered spec section to a build phase, and name any section no phase covers. [#152]
- ALWAYS search the app for a word before using it as a new screen or button name. [#189]

### Proving it works
- ALWAYS run it, show Earvin real screenshots and click the whole flow, last button included, before saying done or building an APK; code that "looks right" is not done. If it cannot be seen, say "unverified" and why. [#125, merged with the old starter rule]
- ALWAYS prove which part failed (browser, server, database, network) before changing anything. [#147]
- ALWAYS stop explaining when the same bug comes back twice; read the code, data and logs instead. [#136]
- ALWAYS query the real table before claiming something ran, saved or exists. [#71, #72]
- ALWAYS watch a new test fail on the old code before trusting it, and assert exact numbers away from limits. [#129–#134, #187]
- ALWAYS fix the test clock where the code actually reads the date, and check the test setting really arrives. [#182]

### Silent failures
- NEVER write a silent try/catch; show or log every error. Every await that blocks a screen gets a timeout and a fallback. [#120]
- ALWAYS finish the file upload and check the file exists before saving the row that points to it. [#117, #163]
- ALWAYS read back any file you create (export, backup, APK): size above 0 and it opens. [#83, #118]
- ALWAYS show a setup message naming the missing setting, never a blank screen, when an env variable is missing. [#121]
- NEVER use the browser's confirm() or alert() for real choices (they fail in the Android app); use an in-app dialog. [#119]

### Data
- ALWAYS make saves safe against double taps: disable the button while saving and use a unique key. [#67, #85] (Broken in this app until 1.0.28, see L-056 and its guard.)
- ALWAYS refresh the page data after a save, so changes show without logging out. [#86]
- ALWAYS give a new column a DEFAULT, fill old rows, and fix the insert path; test a row made after the migration. [#77, #78]
- ALWAYS update every check rule and every reader of a field in the same commit when its list of values changes; search for each field name. [#65, #89, #92]
- ALWAYS page past 1,000 rows when reading from Supabase (it stops at 1,000 by default). [#69]
- ALWAYS give bulk imports a result per row, so one bad row does not undo the rest. [#70]
- ALWAYS save the unit (₱, kg, pcs) with the value and use one formatter per unit. [#66, #90]
- ALWAYS check "overwrite or merge?" before re-running a script on live data. [#75]
- NEVER let a script or test act as a real user; use the marked test accounts. [#36, #73]
- ALWAYS use one shared Manila-date helper for "today" and "this week"; NEVER take the date from an ISO string. State whether the boundary day is in or out and test it. [#56, #57, #59]
- ALWAYS keep "0" and "nothing" apart: show "—" for no value and test both cases. [#79, #170]
- ALWAYS compare item counts before and after a change that filters or splits a list. [#39]

### Screens
- ALWAYS check on a phone-size screenshot that every page scrolls and bottom buttons are not hidden under the Android navigation bar; NEVER hardcode bottom heights. [#37]
- ALWAYS autosave long text fields as drafts, so typing survives leaving the page. [#40]
- NEVER call router.back() alone; give a fallback page for when there is no history. [#41]

### Android app
- ALWAYS raise the version on every APK and show the version and build date in the app; ALWAYS name the app file with its version (office-hub-X.Y.apk) and show the version on /download, because phones keep every older file of the same name (L-005 merged in). [#11, #19]
- ALWAYS sign with the same key (backed up off this computer); a new key forces an uninstall and data loss. [#12]
- ALWAYS read permissions and version from the built APK, not from the config. [#13]
- ALWAYS say for each change: "website only, the app updates by itself" or "needs a new APK". [#18]
- ALWAYS read the full build log from the first warning before retrying a failed build. [#5]
- NEVER hand-edit files a tool generates (android/ folder); change the config and re-run the sync. [#21]

### Working with Earvin
- ALWAYS give the exact link, exact menu path, and what success looks like. [#150]
- ALWAYS ask for a screenshot or photo (browser, phone model) when a bug happens only on his device. [#43, #151]
- ALWAYS say where a new password or key is saved in the same message, and tell him to store it in his password manager. [#155]
- ALWAYS keep the build status file current, so "continue" resumes cleanly. [#148, #159]

## All Lessons

### L-001 · 2026-11-25 · Go-live · [server]
- What happened: Reminders and app emails were never sent after go-live.
- Root cause: The sign-in gate (middleware) redirected the database's /api/cron calls to the login page.
- Rule: ALWAYS add every route called without a user (cron, webhooks, /.well-known, downloads) to the public paths of the sign-in gate (src/proxy.ts; before Next 16: src/middleware.ts).
- Check: Call the route without cookies; it must answer itself (JSON/403), not show the login page.

### L-002 · 2026-11-25 · Phone UI · [ui]
- What happened: On phones most pages could not be reached; the top bar grew huge on short pages; the ☰ sheet sat under the bottom bar.
- Root cause: No full menu on phones; wrapping flex rows stretch to min-h-screen; an overlay inside the sticky header was trapped in its layer.
- Rule: ALWAYS give phones a ☰ menu to every page, use content-start on wrapping layouts, and portal full-screen overlays to document.body; ALWAYS put flex sizes meant for a side-by-side layout behind the same breakpoint as the row, never on the stacked phone version (merged L-013).
- Check: At 320 and 360 px, screenshot short pages and tap every ☰ item; every section has height.

### L-003 · 2026-11-26 · Phone UI · [ui]
- What happened: React error #418 (hydration) on My profile.
- Root cause: Read navigator (browser-only) while rendering, so the server and the phone rendered different text.
- Rule: NEVER read window/navigator during render; read them in useEffect and keep the result in state.
- Check: Open the page and confirm no page errors in the browser console.

### L-004 · 2026-11-26 · Android app · [deploy]
- What happened: App 1.0 opened Firefox; app 2.0 could drop sign-in cookies.
- Root cause: 1.0 was a Trusted Web Activity (hands the page to a browser); 2.0 used Capacitor server.url, whose local relay loses Set-Cookie on redirects.
- Rule: NEVER use a browser hand-off, Capacitor server.url or allowNavigation for the live site; load it directly in the WebView (see mobile/README.md).
- Check: Read mobile/README.md before changing the app shell.

### L-006 · 2026-11-26 · Android app · [login]
- What happened: Fingerprint set-up in the app always said "Cancelled".
- Root cause: Browser passkeys are unreliable inside an Android WebView, and every error was shown as "Cancelled".
- Rule: ALWAYS use the phone's own fingerprint prompt in the app (QuickUnlock), and NEVER show one message for every kind of failure.
- Check: Run the simulated-phone test: set up, wrong signature refused, right one unlocks.

### L-008 · 2026-11-25 · Database · [database]
- What happened: Several SQL functions failed when first applied.
- Root cause: Set-returning functions inside CASE; `text[] || 'x'` read as an array; a security_invoker view could not read hidden columns.
- Rule: ALWAYS use `union all … where` instead of CASE around set-returning functions, array_append for one item, and a definer security_barrier view with an explicit access filter for masked data.
- Check: Apply the migration, then call each function as a test user.

### L-009 · 2026-11-25 · Security · [security]
- What happened: Time in trusted a selfie path sent by the phone.
- Root cause: The server did not check the file really existed in storage.
- Rule: NEVER trust a file path from the browser; check it in storage.objects (owner and folder) on the server.
- Check: Try a fake path as a test user; it must be refused.

### L-010 · 2026-11-26 · HR settings · [ui] · REPEATED x6 (L-035 merged in; guards: text-fit scan with its stamp, `scripts/e2e/pick-one.mjs`, the per-place and per-choice checks of `scripts/e2e/task-list.mjs`)
- What happened: New settings screens showed "08:00 AN" (time cut) and a checklist dropdown ran past its card; long names were cut in dropdowns on phones.
- Root cause: Time boxes too narrow for 16 px phone text; a row of fields with no wrap; long option text in a native dropdown on a 360 px screen.
- Rule: ALWAYS give time boxes at least 9.5rem, let field rows wrap, and NEVER put long text in a phone dropdown (use wrapping choice buttons, or show the name only).
- Check: node scripts/check-text-fits.mjs (all pages, then OPEN=1) prints PASS, and look at the 360 px screenshots too; the script alone missed problems (merged L-012).
- Repeat 2026-12-14 (1.0.18): the new Customer service table was too cramped on a 1000 px screen (names broke in the middle of a word, a pill ran into the next column). The scan passed: it looks at 360 and 1280 px only. Seen on my own screenshot before publishing. Rule added: ALWAYS look at a new table or side-by-side layout at an in-between width too. Fix: the table shows from 1180 px, cards below. Guard: `node scripts/e2e/shots-cs-widths.mjs` (1000 and 1180 px).
- Repeat 2026-12-16 (1.0.22): on Refund requests at phone size the "Mark paid" button ran 24 px past its card (a field row that could not wrap). The form shows only for an approved refund, and the first one came on 15 Dec, so no scan had seen that state. The whole-app scan found it, but I ran that scan after publishing instead of before (and not at all for 1.0.21); it also gave 2 false alarms (a label for screen readers that is not on screen; calendar titles shortened with "…" on purpose). Rule added: ALWAYS run the whole-app scan before publishing, and ALWAYS look at a page in every state that shows another form or button. Fix: the row wraps. Guard: the scan writes a stamp when every page passes and `scripts/db-apply.sh` refuses a release note without it; `SELFTEST=1 node scripts/check-text-fits.mjs` proves the scan itself (7 checks, no sign-in).
- Repeat 2026-12-17 (1.0.26), twice, both on the new Tasks page before publishing: (1) the Due column was sized for a date without a year, so a date in another year ran into the Priority column; seen on my own layout preview. (2) the filter row had six boxes on one line on a computer: a box set to a long choice ("Priority, highest first", "Finished, waiting for approval") was cut. The scan measures only the choice shown, so it passed on the plain page and found the cut only when I scanned the page with that choice set; the new check then found the same cut at two middle sizes. I had sized both for the content shown first. Rule added: ALWAYS size a column or a choice box for its longest content, and measure every choice at every width where the number of boxes per line changes. Fix: Due column 122 px; filter boxes three per line on a computer, two on middle sizes, one on a phone; two choices worded shorter. Guard: `node scripts/e2e/task-list.mjs` measures every fact of every line against its own place and every choice of every filter box at seven widths, and proves itself by forcing the boxes too narrow.
- Merged 2026-12-17 (L-035, 10 Dec 2026): the new, longer department names were cut off in 5 places (dropdowns and a one-line box sized for short names). NEVER use an ordinary dropdown or a one-line box for text that people type (department names, type names): use `PickOne` (or `WrapField` for typing), and run the text-fit scan after any change to names in the data. Check: `node scripts/e2e/pick-one.mjs` and the scan pass with the longest name at 360 px.

### L-011 · 2026-11-26 · HR settings · [ui]
- What happened: An empty gap appeared under every settings card title.
- Root cause: Hidden inputs were wrapped in <span>s inside a flex column with gap, so each empty span added a gap.
- Rule: ALWAYS put hidden inputs directly in the form (or a Fragment), NEVER inside an element in a gap layout.
- Check: Screenshot the form and look for blank space under the title.

### L-014 · 2026-11-26 · Trial sign-in · [login]
- What happened: One-time sign-in links for the testers said "expired or already used" in Chrome.
- Root cause: The link signed in on a plain visit (GET); Chrome loads pasted links in advance (and email/chat apps preview them), which used up the one-time link first.
- Rule: NEVER use up a one-time token on a GET; show a page with a Continue button and sign in on the POST.
- Check: Open the link twice with a plain request, then tap Continue: it must still sign in.

### L-015 · 2026-12-01 · Full check · [testing] · REPEATED x2
- What happened: The all-pages test ran 30 minutes and was stopped with no result; its page-status check was also blind.
- Root cause: It waited for "network idle", but the app polls in the background so idle never comes; and since loading screens were added, hidden pages answer 200 (the "404" is in the page).
- Rule: NEVER wait for a fixed pause or network idle in page tests; wait for the result itself (the app's own element, e.g. p[role="alert"], not [role="alert"]). ALWAYS judge hidden pages by the page heading, and ALWAYS print each result as the test goes (merged L-007).
- Check: A 7-role sweep finishes in under 5 minutes and marks /nope-page as hidden; run each test twice, both must pass.
- Repeat 2026-12-07 (L-021): the Test Leader scan printed nothing until the end, so a stuck first sign-in stayed hidden. Guard: scripts/check-text-fits.mjs now prints each page and its heading as it goes.

### L-017 · 2026-12-01 · Release 1.0.6 · [testing] · REPEATED x9 (L-048 and L-051 merged in)
- What happened: The database test run needed four tries although the fixes were right.
- Root cause: Test data broke table rules (a done task needs a completion note), and a reminder was run "as" its own receiver, who is never notified.
- Rule: ALWAYS read a table's checks and required fields before writing test rows, and name every field in every made-up row; run scheduled jobs in tests as someone who is not the receiver. ALWAYS test database rules in a transaction that is rolled back, so live data and real inboxes are untouched.
- Check: The test prints PASS/FAIL lines and the row counts are the same before and after.
- Repeat 2026-12-11 (1.0.13, L-048): a test expected 540 minutes in a working day from memory (Settings say 570), and made-up tasks were refused because some rows left out a needed field. NEVER type a setting into a test from memory; read it there. Guard: line A1 of `scripts/db-tests/leader-day.sql`; the `task()` helper in `scripts/e2e/leader-day.mjs` names every field.
- Repeat 2026-12-16 (1.0.23), twice: (1) my script for adding the new Chinese texts looked for existing lines by wording I had typed from memory; two were worded differently in the file, so the script stopped half-way (English done, Chinese not). Nothing was published; I put both files back and started over. (2) a new trial line expected a new project to start as "active"; it starts as "planning". The trial caught it; nothing was applied. Rule added: NEVER look for a line of a kept file by wording typed from memory; find it by its key. Guard: `scripts/add-texts.py` adds texts to both language files by key, changes nothing unless every place is found in both files, refuses a key that is there already, and checks both files still hold the same texts; the trial line now reads the starting status itself.
- Repeat 2026-12-16 (1.0.24): three of my read-only look-ups in the database failed because I typed a table or column name from memory (and one more the release before). Nothing was changed and nothing was wrong in the app; it cost time. Rule added: NEVER type a table or column name into a query from memory. Guard: `bash scripts/db-read.sh cols <table>` lists the real columns, and `scripts/db-read.sh "<select>"` prints the real names by itself when a query names something that is not there (it only reads). Once more in the read-back after this release (a column name typed from memory): the guard printed the real names at once and the corrected read followed; nothing was changed.
- Repeat 2026-12-16 (1.0.24, in the test window): the new screen test stopped at its first step with "permission denied": to work out the expected team heads it called a database rule that the test's own access is not allowed to call. Its clean-up ran, nothing was left and nothing was published; it cost about a minute of the approved window. Before the window I had tried only the test's clean-up, not its look-ups. Rule added: ALWAYS run every look-up a test does outside the browser once before the timed window, not only its clean-up. Guard: `CLEAN_TRIAL=1 node scripts/e2e/assigned-to.mjs` now runs those look-ups too (line "every look-up of the timed run works without a sign-in"); the test reads the tables instead of calling the rule.
- Repeat 2026-12-17 (1.0.25): one more read-only look-up named a column from memory ("is_current"; the table says it another way). I had put the column list and the look-up into one command, so I wrote the look-up before reading the list. The guard printed the real names; nothing was changed. Rule made stricter: ALWAYS run the column list on its own and read it, then write the look-up.
- Repeat 2026-12-17 (1.0.25, in the test window): the new screen test stopped at its "Edit task" fit check although the app was right: it named a hook for the Edit form ("data-edit-task") that I had meant to add to the page and never did, so it found nothing to measure (a search of the page for that hook finds 0). Its clean-up ran, nothing was left, nothing was published; it cost about a minute of the approved window. The try-out before the window does not open pages, so it could not see this. Rule added: NEVER name a page hook in a screen test from memory; search the page for it. Fix: the test finds the Edit form by the Business box it holds. Guard: `bash scripts/check-changes.sh` now stops with "NAMES A HOOK NO PAGE HAS" when a changed or new screen test names a hook that is nowhere in the pages (tried with the faulty line: stopped; without: PASS).
- Repeat 2026-12-17 (1.0.28): two more read-only look-ups failed on a name typed from memory (a date column of the upload list; a way of joining values the language column does not take). Both times I had skipped "list the columns first" to save a step; the guard printed the real names and nothing was changed. A rule that is only remembered was skipped again, so the guard now does the step itself: `scripts/db-read.sh` sends no query on a table whose columns it has not printed in the last 12 hours; it prints them and says "NOT SENT … read them, then send it again" (tried: first send stopped with the list, second send answered).
- Merged 2026-12-16 (L-051, 1.0.18): made-up cases stayed for a minute because the trail table under the case table is locked against deletion. ALWAYS read the rules (checks and triggers) of every table a test writes to, the tables under it included, and ALWAYS run a test's clean-up once on made-up rows before the timed window. Guard: `scripts/e2e/clean-test-cases.sh`.

### L-019 · 2026-12-07 · Release 1.0.6 · [server]
- What happened: Failed invite emails were not tried again by themselves, although 1.0.6 said "tried again every hour". Found on the first live check after the site came back.
- Root cause: The retry rule was changed in the app's delivery route only; the database job that decides whether to call that route still skipped any email that had failed once.
- Rule: ALWAYS change a rule in every place that decides it (database job and app route) in the same commit, and ALWAYS run a scheduled job end to end on the live site before saying it works.
- Check: After a release, the database's call log shows a 200 answer from the route and the row's try count goes up.

### L-022 · 2026-12-10 · Microsoft sign-in · [other] · repeat of X-009
- What happened: Switching on Microsoft sign-in took five rounds: "microsoft ready" twice with nothing saved, then the Tenant ID was pasted into the Application ID box, and Earvin had to ask where the IDs are.
- Root cause: My steps said "get the three values from HR" instead of showing the exact Entra page and line for each value, and I did not offer to enter the non-secret values myself.
- Rule: ALWAYS give, for every value from another system, the exact page, the line's name, the look-alike lines to avoid and what the value looks like; and ALWAYS enter non-secret settings myself, so Earvin pastes only the secret.
- Check: After he says "ready", read the settings back before testing. Guard: scripts/check-microsoft.sh (fails when nothing is saved or the Application ID is the Tenant ID).

### L-023 · 2026-12-10 · Microsoft sign-in · [login] · repeat of X-004
- What happened: The team tried Microsoft sign-in before one real sign-in had been done, and everyone got "Microsoft sign-in didn't work". The email code failed for them too (the email sender is still in test mode), so only Earvin could sign in.
- Root cause: The secret saved in Supabase was not the secret's Value (Entra shows the Value only once, right after making it; the Secret ID beside it looks like the thing to copy). My steps did not warn about this, my set-up check said 8 of 8 PASS though it could not test the secret, and the app did not write Microsoft's reason to its log.
- Rule: ALWAYS do one real sign-in and read the sign-in log before saying a sign-in method is on; ALWAYS say "copy the Value right after making the secret, never the Secret ID"; NEVER let the team start while a sign-in path they need is still on the to-do list.
- Check: `bash scripts/check-microsoft.sh` ends with "Last real sign-in try … went through". Guard: the script now reads Supabase's sign-in log and fails with Microsoft's reason; the app logs the reason ("Microsoft sign-in: …").

### L-026 · 2026-12-10 · Test accounts · [security]
- What happened: Earvin approved the Test Leader account for about 10 minutes for a screen test. It stayed switched on for 61 minutes (11:57 am to 12:58 pm) while I chased the fault in L-025.
- Root cause: I kept working past the approved time instead of stopping at it.
- Rule: NEVER keep a test account on past the time the owner approved; when the time is nearly up, ALWAYS switch it off first and ask for more time.
- Check: In the audit log, each test account's "reactivate" is followed by a "deactivate" within the approved time.

### L-027 · 2026-12-10 · Database changes · [database] · REPEATED x2 (see L-043; guard: `scripts/db-apply.sh`)
- What happened: I applied the working-hours migration (which removes the shift list) to the live database about an hour and a half before the new pages were published. In that time the old Settings page still showed "Add shift", which would have ended in an error.
- Root cause: I applied the migration as soon as its tests passed, expecting to publish minutes later, and then lost that time to L-025.
- Rule: NEVER apply a migration that removes something the live pages still use until the new pages are tested and ready to publish in the same step; if that is not possible, ALWAYS do it in two steps (add first, publish, remove after).
- Check: The time between applying such a migration and the production deployment being Ready is a few minutes, and nothing the live pages use is missing in between.

### L-029 · 2026-12-10 · App updates · [deploy]
- What happened: The "What's new in version 1.0.6" box came back after every "Update now" tap; Earvin saw it many times, with text that was out of date after the 10 Dec changes.
- Root cause: I published several updates after 1.0.6 without raising the version number or writing What's new (the release steps say to do both); and the app showed the box after every Update tap, even for a version the device had already seen.
- Rule: ALWAYS raise APP_VERSION and add its app_releases row in the same commit as any publish that changes what people see or a rule; NEVER show What's new for a version the device has already seen; ALWAYS run a test that reads the release note after the note is applied (publish, apply the note, then test), never before (L-050 merged in).
- Check: `node scripts/e2e/whats-new.mjs` prints ALL PASS (on the old version its checks C and D fail). Guard: that test (it stops with "STOP: the What's new note for version … is not in the database yet" when run too early); README "Releasing a new version" step 2.

### L-031 · 2026-12-10 · Blank page after Save · [testing]
- What happened: I wrote "the framework's own handling" as the root cause of L-025 without finding the faulty line, and used three approved test-account windows hunting on signed-in pages. Earvin had to ask twice for the root fix.
- Root cause: I named a cause I had not proven, and did not first rebuild the fault on a small page that needs no sign-in.
- Rule: NEVER write a root cause that is not proven by a test that turns the fault on and off; ALWAYS rebuild a fault on a small public test page first and trace it to the exact line before using test accounts.
- Check: The lesson names the line or setting, and a test shows the fault with it and none without it (here: 5 to 7 of 10 saves blank before; 0 of 40 with the one line corrected).

### L-033 · 2026-12-10 · Framework upgrade · [setup]
- What happened: During the move to Next 16, lint crashed (old settings format), the type check read leftover files of deleted test pages, and my trace lines in the framework copy did not show until the build cache was cleared.
- Root cause: I ran the checks before reading the upgrade guide, and on top of an old build folder.
- Rule: ALWAYS read the upgrade guide that ships with the new version (node_modules/next/dist/docs) before changing versions; ALWAYS rebuild from a clean cache before lint, type check or reading a result after touching node_modules or deleting pages.
- Check: After a fresh build: build passes, lint has 0 errors, tsc has 0 errors.

### L-037 · 2026-12-10 · Database test · [testing]
- What happened: Two trial runs of a new database test used up 4 issue numbers and 4 case numbers on the live database (the next issue would have been ISS-9, not ISS-5). No record was kept; I put both counters back.
- Root cause: A trial that is undone does not undo number counters, and the test created numbered records the normal way.
- Rule: ALWAYS give test rows their own numbers (for example -1) in a database or screen test, NEVER let a test take the next real number; ALWAYS compare the counters before and after.
- Check: The test prints "real numbers used up: issues=0 cases=0".

### L-038 · 2026-12-10 · Rental order upload · [spec]
- What happened: Earvin could not upload the back office's rental order file on Dashboard > Business figures.
- Root cause: The box only took a small hand-made list (month, business, metric, value) although the spec said "Excel upload". It was never tried with a real file from the back office: that file is Excel, about 3 MB, one line per order.
- Rule: ALWAYS ask for a real file from the system it comes from before building an upload, and test with it; NEVER call a box "Excel upload" when it takes something else. ALWAYS read a big file in the browser and send it in parts.
- Check: `REAL=<file> EXPECT=<rows.json> npx tsx scripts/tests/rental-reader.ts` (every cell equal) and `node scripts/e2e/rental-orders.mjs` print ALL PASS.

### L-039 · 2026-12-10 · Rental orders · [database] · REPEATED x4 (2026-12-11, 2026-12-14, 2026-12-21)
- What happened: The new figures rule failed in its trial run ("returning" is an SQL word, used as a column name), and the new loader script failed on its first run (written in a form this project's scripts do not use).
- Root cause: I wrote both from scratch instead of from what the project already has. The trial run caught the first one before anything was applied.
- Rule: NEVER name a column with an SQL word (returning, order, user, end); ALWAYS search the file for a name before adding a variable, helper or column with it; ALWAYS start a new builder script from scripts/seed.ts (a main() function, ".env.local").
- Check: `PRE=<migration> bash scripts/db-test.sh <test>` finishes before the migration is applied; a new script runs once on made-up data first; `bash scripts/check-changes.sh` prints PASS.
- Repeat 2026-12-11 (1.0.15): two new test parts stopped before they started because a name was already used in the file (`x` in the database test, `row` in the screen test). Both were caught before the timed screen test; nothing was published. Guard: `scripts/check-changes.sh` now reads every changed test script (`node --check`).
- Repeat 2026-12-14 (1.0.20): a new trial line ("an upload from another folder is refused") used a variable that an earlier line had filled and later lines had changed, so it passed for the wrong reason. Seen on my own read-through before anything was applied. Rule added: NEVER let a new check use a value left by an earlier check. Guard: the line now makes its own stored file and is marked BAD unless the path it tried is that file in another folder (line U1 of `scripts/db-tests/file-versions.sql`).
- Repeat 2026-12-21 (rental file of 21 Dec): after loading the owner's new rental file I wrote a one-off helper in the scratch folder to find the orders the app has that the file no longer lists. It stopped at once: a script outside the project cannot find the project's packages. Nothing was changed (it only reads); it cost one try. I had written it from scratch again instead of adding the step to the loader that was open in front of me. Rule added: NEVER write a one-off helper outside the project folder when it needs the project's packages; add the step to the project's own script. Fix and guard: `scripts/load-rental-file.ts` now ends every load with "in the app but not in the file: N", and `ONLY_COMPARE=1` prints only that and loads nothing (tried: 2 orders, the same two the corrected helper found).

### L-040 · 2026-12-10 · Release 1.0.11 · [other] · repeat of X-006 (caught by the type check, nothing published)
- What happened: A one-line script to raise the version number emptied src/lib/version.ts.
- Root cause: The line opened the file for writing (which empties it) before reading it.
- Rule: NEVER open a kept file for writing in the same line that reads it; for a one-word change ALWAYS use a plain find-and-replace, then read `git diff` at once.
- Check: `bash scripts/check-changes.sh` prints PASS (guard: fails when a kept file is empty or lost most of its lines); `npx tsc --noEmit` exits 0.
- 2026-12-17 (1.0.25): the guard itself stopped without a word (no PASS, no reason) when a new file was already added to the commit list: it asked git for the file's last committed copy, there is none, and the script ended there. Seen at once because the PASS line was missing; nothing was published. Rule added: ALWAYS read a guard's last line, a missing PASS is a stop; ALWAYS try a guard with a new file and with an empty new file. Fix: a new file counts as 0 kept lines and the check goes on (tried with both).

### L-041 · 2026-12-10 · Test accounts · [testing] · REPEATED x2 (guard: `scripts/e2e/one-at-a-time.mjs`)
- What happened: During my approved test window another chat (the text-fit scan task) was using the Test Leader account too. Its switch-off ended my test's sign-in, and my next scan printed "PASS" with "no heading" on every page. I first took it for a fault in the Chinese pages.
- Root cause: Two chats shared one test account, and nothing showed that it was already on. A scan line with "no heading" is not a pass (L-021), but I read only the last line.
- Rule: NEVER share a test account between two chats at the same time; ALWAYS read the switch-on line (it now warns "ALREADY ON") and the audit log before blaming the app; NEVER accept a scan whose lines say "no heading".
- Check: `bash scripts/test-account.sh on` prints no "ALREADY ON" line; every scan line shows the page's real heading.
- Repeat 2026-12-17 (1.0.25, in the test window): to save time I started the whole-app scan and the approval screen test at the same moment, both signed in as Test Leader. The second sign-in ended the first one's, and the approval test stopped waiting for a page that never came. Nothing was wrong in the app, nothing was left behind; run alone it passed (59 checks). The old rule spoke of two chats only. Rule made stricter: NEVER use one test account in two tests at the same time, in one chat either; run them one after the other. Guard: `scripts/e2e/one-at-a-time.mjs`, built into the test helper and the whole-app scan: a second test asking for an account that a running test holds stops at once with "STOP: … is in use by another test"; `node scripts/e2e/one-at-a-time.mjs` proves it (6 checks, no sign-in).

### L-044 · 2026-12-10 · Release 1.0.12 · [testing] · REPEATED x10 (2026-12-11 twice, 2026-12-14 three times, 2026-12-17 three times, 2026-12-21; L-036 merged in)
- What happened: The older rental screen test failed twice although the app was right: it counted every number box on the figures page, and the new targets form added two.
- Root cause: The check pointed at "all boxes on the page" instead of the one form it is about.
- Rule: ALWAYS point a screen check at the one form or card it checks (its own data- hook); NEVER at every box, link or card of a page, at the page's source for a label (the app's text file travels with every page), or at a button an earlier step of the same test already used. ALWAYS take people's names and other data out of a wording check.
- Check: `node scripts/e2e/rental-orders.mjs` and `node scripts/e2e/leader-day.mjs` print ALL PASS twice in a row; after adding a form or card to a page, run the older tests of that page before the new ones.
- Repeat 2026-12-11 (1.0.13): the new My day test failed 3 checks although the app was right: at computer size it looked for a Nudge button the phone-size run had already used, and it searched the page source for the label "Needs follow-up". Guard: the corrected test, which reads data in the source and labels only on screen.
- Repeat 2026-12-11 (1.0.16): the new Kiosk models test failed at computer size although the app was right: the page counted 986 kiosks because the phone-size pass had uploaded 3 made-up ones and left them there. Rule added: ALWAYS let each pass of a test remove what it made before the next pass starts. Guard: `scripts/e2e/kiosk-models.mjs` removes its made-up kiosks at the end of each pass, and each pass first compares the page's count with the table.
- Repeat 2026-12-14 (1.0.18): the new Trash test waited for the "Move to Trash" button to be visible while it sits inside the closed "Edit" fold; the test stopped before its first check. Nothing wrong in the app. Rule added: ALWAYS open the fold a button sits in before waiting for it. Guard: the corrected `scripts/e2e/trash-confirm.mjs` (waits for the page heading, opens the fold, then looks for the button).
- Repeat 2026-12-14 (1.0.19): the new file versions test failed 4 checks although the app was right: it read the older versions' names while their fold was still closed (text that is not on screen reads as empty). Same family as the repeat above, which only covered waiting for a button. Rule made stricter: ALWAYS open a fold before waiting for OR reading anything inside it. Guard: `seenText()` in `scripts/e2e/helper.mjs` stops a test with "is not on screen" instead of handing back empty text; `node scripts/e2e/seen-text.mjs` proves it (needs no sign-in).
- Repeat 2026-12-14 (1.0.21): the new due date test failed 1 check at both screen sizes although the app was right: its "everything stays inside the card" check measured every box of the form, the form's hidden id box included, and a hidden box has no place on the page. Seen on the screenshot (the card was fine) inside the approved test window; nothing published. Rule added: ALWAYS measure only what is shown. Guard: `outsideOf()` in `scripts/e2e/helper.mjs` skips what is not shown, names what sticks out and stops when there is nothing to measure; `node scripts/e2e/seen-text.mjs` proves it (4 new checks, no sign-in).
- Repeat 2026-12-17 (1.0.26), twice, in the test window, the app was right both times: (1) the new Tasks page test expected the tasks inside a group in the order of their made-up names; the page lists the sooner due date first, as the spec says. (2) the proof I built into the new filter-box check forced six boxes onto one line and expected a cut choice; that is true in English only (the Chinese choices are short), so the Chinese run failed that one line. Nothing was published in between; it cost about 4 minutes of the approved window. Rule added: ALWAYS work a test's expected order out from the page's rule; ALWAYS let a check's own proof work in every language. Guard: the corrected `scripts/e2e/task-list.mjs` (order by due date inside a group; the proof forces boxes too narrow for any wording) prints ALL PASS in English and in Chinese.

- Repeat 2026-12-17 (1.0.28, in the test window): one line of the new send-once test ("five presses send the form once") passed on the old version too: it counted the sends at once, while the old pages' four other sends were still held back, waiting their turn. Seen only because I ran the test on a copy of the live version and read every line; the other lines failed there as they should. Rule added: ALWAYS run a new screen test on a copy of the live version and read every line; a check that "nothing more happened" must wait as long as the thing would take. Fix: the line waits out the hold, then counts (old version: 3 sends, FAIL; new: 1). Guard: `bash scripts/e2e/old-version.sh start|stop` builds and runs the live version beside the new one (saved in the project, X-002).
- Repeat 2026-12-21 (1.0.30, in the test window): my new check "no button or tag is still lime" failed on the Rentals page although the app was right: it counted every link and span of the page, so the chart bars (lime on purpose, the owner kept the chart colours) were counted as buttons. Seen at once; nothing was published in between; it cost about 30 seconds of the approved window. Rule made stricter: a check about buttons and tags counts only things with words on them, never pictures or chart bars. Fix and guard: `scripts/e2e/shots-buttons.mjs` leaves out anything inside a chart or a hidden picture (ALL PASS on 5 pages at 360 and 1000 px).

### L-045 · 2026-12-10 · Release 1.0.12 · [language]
- What happened: My first Chinese texts for the new pages used other words than the rest of the app for kiosk, rentals and sales. Found on my own read-through, nothing published.
- Root cause: I translated from scratch instead of looking up the app's own words first.
- Rule: ALWAYS search messages/zh-Hans.json for the app's word for a thing (kiosk, rentals, sales, Leader, Dashboard) before writing a new Chinese text.
- Check: A search of the new texts finds none of the other words; the Chinese screenshots read like the older pages.

### L-046 · 2026-12-10 · Release 1.0.12 · [ui] · REPEATED x2 (2026-12-11)
- What happened: The fold under the quiet kiosks said "Show the other 67" when 57 were folded. Seen on the screenshot before publishing.
- Root cause: The label got the whole count, not the count that is folded away, and no check read the number.
- Rule: ALWAYS give a "show N more" label the number that is really hidden, count every number in a sentence the same way as the list or cards beside it, and check those numbers in the screen test.
- Check: `node scripts/e2e/rental-story.mjs` checks the fold's number (kiosks gone quiet, things to do); `node scripts/e2e/leader-day.mjs` checks the fold's number and the story's project numbers against the cards.
- Repeat 2026-12-11 (1.0.13): the Leader's story said "7 on track" when 4 of the 7 projects had no tasks yet (their cards said so). Seen on my read-through before publishing. Guard: the new check in `leader-day.mjs`.

### L-047 · 2026-12-10 · Release 1.0.11 · [other]
- What happened: One commit (the 1.0.11 lessons) went out with a slightly different author address than the project's neutral builder address.
- Root cause: I typed the author on the command line instead of using the name and address set in the project.
- Rule: NEVER type the author for a commit; ALWAYS let git use the project's own setting, and read `git log -1 --format=%an,%ae` before pushing.
- Check: `git config user.email` shows the builder address; the last commit's author matches it.

### L-052 · 2026-12-14 · Release 1.0.18 · [testing] · REPEATED x4 (guards: `standing()` and `sinceThen()` in the test helper, asked for by `scripts/check-changes.sh`; `DRY=1` in `scripts/db-read.sh`; the "runs alone" rule in `scripts/e2e/one-at-a-time.mjs`)
- What happened: The My day test failed 2 checks although the app was right: a real task fell due in the very minute between the test's "before" and "after" readings. And my screenshot helper opened the "Delete permanently" question on a real Trash item (I pressed Cancel; nothing changed).
- Root cause: The test compared counts that include real data without checking that the real data stood still, and the helper pressed a button on whatever item came first instead of on a made-up one.
- Rule: ALWAYS check in a before/after comparison on the live database that no real row moved between the two readings, and say "run again" when one did; NEVER press a button that can change a real record in a test, not even to cancel.
- Check: `node scripts/e2e/leader-day.mjs` prints "RUN AGAIN: real task … became due" instead of a false FAIL (guard); `scripts/e2e/shots-cs-widths.mjs` presses nothing.
- Repeat 2026-12-16 (1.0.23): the new client-projects test passed all its screen checks and then failed its last line, "the real data is as before": it counted the whole projects table before and after, and two real people made real projects during the test. Nothing was wrong in the app and nothing was published. I had copied the plain count from an older test instead of following this rule. Rule made stricter: NEVER compare a plain count of a whole table before and after on the live database; ALWAYS count only what the test accounts own, and check that the real rows that stood before stand unchanged. Guard: `standing()` and `sinceThen()` in `scripts/e2e/helper.mjs` (a changed real row gives "RUN AGAIN", rows real people add are fine); `scripts/check-changes.sh` refuses a changed or new screen test that compares before and after without them.
- Repeat 2026-12-16 (1.0.24): to try out the new read helper's "only reads" refusal, I wrote a try with a line that would have renamed real people if the refusal had a fault. The builder's own safety check stopped the command before it ran; nothing was sent to the database. Rule added: NEVER try out a refusal with a line that would change real data if the refusal failed. Guard: `DRY=1 bash scripts/db-read.sh "..."` says whether a query would be sent and sends nothing.
- Repeat 2026-12-17 (1.0.27, in the test window): to save time I ran the older Trash test beside another test (two different test accounts, which is allowed). All its screen checks passed, then its last line failed: it still counted whole tables before and after, and the other test's made-up task and project were there at that moment. Nothing was wrong in the app and nothing was published in between; run alone it passed. The guard in `scripts/check-changes.sh` looks only at changed or new tests, so this older one had never been converted. Rule added: NEVER run an older test that still compares plain counts beside another test. Fix: the Trash test now counts only what its test account owns and checks the real rows with `standing()` and `sinceThen()`. Guard: `scripts/e2e/one-at-a-time.mjs` (built into the test helper) stops such a test while any other test runs, and stops any other test while it runs; the whole-app scan, which only reads, is let through; `node scripts/e2e/one-at-a-time.mjs` proves it (10 checks, no sign-in; its own proof needed a second try because its helper asked for a name the proof still held). Eight older tests still compare plain counts and now run alone until each is converted the next time it is changed.

### L-053 · 2026-12-16 · Release 1.0.22 · [testing] · REPEATED x6 (guards: `scripts/db-test.sh` starts every trial from a clean day; lines F0 and F12 of `scripts/db-tests/file-versions.sql`; line T8 of `scripts/db-tests/cs-table.sql`; the worked-out line of `scripts/e2e/rental-story.mjs`)
- What happened: An older database trial (the Leader's My day) failed one line although the app was right: it expected 7 "created" updates and found 8. It failed the same way without my change.
- Root cause: One made-up task is dated "one working day and an hour ago". Whether that moment counts as "since the working day before today" depends on the time of day the test runs, and the expected number was typed as a fixed 7.
- Rule: NEVER type a fixed expected number for something that depends on the time or day a test runs; ALWAYS work the expected number out in the test from the same dates, and when an older test fails, ALWAYS run it without the new change first to see whose fault it is.
- Check: `bash scripts/db-test.sh scripts/db-tests/leader-day.sql` exits 0 in the morning and in the afternoon (line "U created" works out 7 or 8 itself).
- Repeat 2026-12-16 (1.0.24): the older approval trial failed its morning-digest line although the app was right, with and without my change: the test accounts had been switched on for a test window earlier that day, so the app had already marked "digest sent today" for them and sent none in the trial. Rule made stricter: NEVER let a trial depend on what already happened that day. Guard: `scripts/db-test.sh` removes the test accounts' "already sent today" marks inside every trial (undone with the trial).
- Repeat 2026-12-17 (1.0.25): the older file-versions trial failed two lines although the app was right, with and without my change: it expected every real file to be "version 1", and since 1.0.19 people upload new versions (2 real files had one). Rule made stricter: NEVER let a trial expect a state of the real data; ALWAYS note the real rows at the start of the trial and compare them with themselves at the end. Guard: lines F0 and F12 now check "one current version per file" and compare every real file with itself, before and after.

- Repeat 2026-12-17 (1.0.28), three older tests, the app was right each time and each behaved the same on the live version: (1) the case-table trial expected Test Manager to head the department a made-up issue goes to; a real person heads it now. (2) the rental Dashboard test expected "money waiting" as the first thing to do; the newest rental order is 7 days old, so the page rightly puts "upload the rental file" first. (3) the Leader's My day test stops by its own safety line, because a real person now heads Test Staff's department (it would ask that person). Rule added: NEVER let a test lean on who holds a real place or on how fresh the real data is. Fix: the trial names its own head inside the trial (line T8 passes); the rental test works the first item out from the orders and its before/after check now uses `standing()` and `sinceThen()` (look-ups tried with `CLEAN_TRIAL=1`; its signed-in run with the corrected line is still to do at the next test window). Open: the My day test needs a made-up department of its own before it can run again; it was not run for 1.0.28.
- Repeat 2026-12-21 (1.0.29, in the test window): the rental Dashboard test stopped at its own start check before making anything: it needs four real quiet Kiosks with nobody on them at the top of the real list, and since the rental file of 21 Dec people are on the top ones. Nothing was wrong in the app, nothing was left (made-up counts 0), the Dashboard is not changed by 1.0.29, and the upload test checked the Dashboard and Rentals figures. The guard (its start check) worked; the fault is the test's design. Rule made stricter: a test that needs real rows in a certain state is not done; ALWAYS give it made-up rows of its own. Closed 2026-12-21: the rental Dashboard test now makes four quiet Kiosks of its own (one ₱0 order each, 45 days before the newest order) and works every number out after they are in; signed-in run: ALL PASS (143).
- Repeat 2026-12-21 (fixing that test, before the test window): its new no-sign-in trial stopped at its own start check: it expected Kiosk A to have Test BD as account manager, but Test BD is switched off and the app rightly counts nobody who is switched off. Nothing was left (the start check cleans up first). Rule added: ALWAYS work out what a test account's on/off state means for the expected result. Fix: the start check reads whether Test BD is on. Also found and fixed in the same test: the "Promised to pay" check compared with every follow-up mark in the table; it now counts the promised orders waiting for payment, read when it checks.

### L-054 · 2026-12-16 · Release 1.0.23 · [spec] · REPEATED x2 (guard: `scripts/check-test-accounts.sh`)
- What happened: In a question to Earvin I called "Contract start and end" new boxes on the Clients page. The client page already has a Contract card with both dates. Seen while reading the page, before anything was built.
- Root cause: I asked right after reading the client form, before reading the client page and the tables the answer would be saved in.
- Rule: ALWAYS read the page and the tables an answer will be saved in before asking the owner about it, and say in the question what is already there; ALWAYS correct a wrong statement to him in the next message.
- Check: The question names the existing card or box; the build writes to the existing table (here `contracts`), not to a second copy.
- Repeat 2026-12-16 (1.0.24): I told Earvin "4 of your 10 people have two team heads" and asked him which name to show. I had counted the heads but not looked at who they are: the second "head" was a switched-off test account still saved as the head of two departments. No real person has two team heads today. Corrected in my next report; his answer (show both names) stays the rule for when someone really has two. Rule made stricter: ALWAYS check who is behind a number before telling it to the owner: leave out TEST- and switched-off accounts. Guard: `bash scripts/check-test-accounts.sh` lists every real place a test account still holds (department head, supervisor, backup approver, issue type) and fails until there is none.

### L-055 · 2026-12-17 · Release 1.0.25 · [spec]
- What happened: Earvin chose iScreen on the New task form and the task was saved as iCharge. The form said nothing, and "Edit task" had no Business box to correct it.
- Root cause: The saving rule gave a task inside a project the project's business and ignored the Business box, but the form showed the box all the same, filled from the person's own switch. The form was only ever tried with a project of the same business.
- Rule: NEVER show a box whose choice the saving rule drops; ALWAYS let a form show what will be saved and say when a value comes from somewhere else; ALWAYS try every form once with a choice that differs from the default and read the saved row.
- Check: `bash scripts/db-test.sh scripts/db-tests/task-business.sql` (line B1 fails on the old rule) and `node scripts/e2e/task-business.mjs` print no BAD and ALL PASS.

### L-056 · 2026-12-17 · Release 1.0.28 · [server] · REPEAT of the imported rule "make saves safe against double taps" [#67, #85] (guard: `scripts/check-changes.sh`)
- What happened: On a slow connection one internal note on a customer service case was saved three times within one second; the owner reported it. The trail of a case cannot be edited, so the team could not remove the copies themselves.
- Root cause: None of the app's 106 saving forms stopped a second press while the first save was on its way, the database saved whatever arrived, and the case's message box kept its text after a save. The double-tap rule was in this file from the first day; no check asked for it, and no test ever pressed a button twice.
- Rule: ALWAYS build a saving form with the shared `SaveForm`; ALWAYS give a save that adds a line nobody can remove a one-time key that the database checks; ALWAYS empty a typed box after its save; ALWAYS press a new save button several times in its screen test, on a slowed connection.
- Check: `node scripts/e2e/save-once.mjs` prints ALL PASS (five presses, one send, one line; on the live version before the fix: 5 lines, 20 FAILED) and `bash scripts/db-test.sh scripts/db-tests/cs-send-once.sql` shows no BAD. Guard: `bash scripts/check-changes.sh` stops with "A SAVING FORM IS NOT A SaveForm" (tried with a faulty page).

### L-057 · 2026-12-21 · Release 1.0.29 · [server]
- What happened: The first build of 1.0.29 stopped: the upload box (it runs in the browser) took the peso formatter from `src/lib/rentals.ts`, a file that also holds the database readers, which only work on the server. The build caught it; nothing was published.
- Root cause: I took the helper from the file I knew it was in without reading what else that file brings with it.
- Rule: ALWAYS read the imports at the top of a file before importing from it into a "use client" file; NEVER put a plain helper (a formatter) in a file with server code: give it a file of its own.
- Check: `npm run build` passes. Fix: the formatter lives in `src/lib/money.ts` (no server code); `rentals.ts` hands it on, so the other pages are unchanged.

### L-058 · 2026-12-21 · Releases 1.0.30–1.0.33 · [ui] · REPEATED x2 (guard: the lime check in `scripts/check-changes.sh`)
- What happened: Earvin asked for "a darker green, not light green, for comfort viewing". It took three releases in one morning: buttons only (1.0.30), one step darker (1.0.31), then bars, tiles, charts and pale boxes (1.0.32), each after he sent a new picture.
- Root cause: My question offered "buttons and tags" as the recommended choice and showed no picture of the other places the light green was used, so the first release changed only part of what bothered him.
- Rule: ALWAYS list every place a colour is used, with one picture of each kind (buttons, bars, tiles, charts, pale boxes), before asking the owner about a look change, and recommend the whole set when his reason ("comfort viewing") covers it.
- Check: `node scripts/e2e/shots-buttons.mjs` counts anything still lime on the light pages (must be 0); its screenshots go with the question.
- Repeat 2026-12-21 (1.0.33): while making the logo darker I found the Continue button of the sign-in-link page still lime. 1.0.30 changed the app's style classes only; that page writes its colours as plain style text, so neither my search nor the screenshot check (it opens app pages only) saw it. Fixed in 1.0.33. Rule made stricter: ALWAYS search every way a colour can be written (style classes, colour codes, plain style text, pictures) in the whole project before saying a colour is changed. Guard: `bash scripts/check-changes.sh` stops with "BRIGHT LIME OUTSIDE THE DARK MENU" when the old lime code is anywhere in the pages or pictures outside its one setting (tried with the old button put back: stopped; without: PASS).

## Cross-project lessons (Office Hub + Sunny Foods + Sunny Foods Recipes, reviewed 2026-12-01 and 2026-12-17)

Patterns found by reading the office apps' lessons, commits and build chats together. The same text is in every office app's LESSONS.md. IDs: X-xxx.

### X-003 · 2026-12-01 · Both apps · [testing] · REPEATED x7
- What happened: Browser tests judged the wrong thing 7 times (Sunny L-012, L-013 ×2, OH-007 repeat; Office L-007, L-015, L-018).
- Root cause: Each app wrote its own test code from scratch: English button text, fixed pauses, "network idle", no address check, real accounts.
- Rule: ALWAYS build the shared browser test helper in Phase 1 (open exact address, click-and-wait for address, wait for the app's own element, no English text, TEST- accounts only, save results as it goes) and copy it to every new app.
- Check: The helper stops the test when the address or account is wrong.

### X-004 · 2026-12-01 · Both apps · [login] · REPEATED x7 (see L-049)
- What happened: Login broke on real devices 5 times (Office L-004 app cookies, L-006 fingerprint, L-014 chat-preview links; Sunny L-014 boss's phone and Internet Explorer; OH-004 risk in Sunny's APKs).
- Root cause: Login was tested only in a desktop test browser.
- Rule: ALWAYS test login in Phase 1, and again before go-live, on: a real Android phone browser, the Android app (close and reopen), a link opened from chat/email, and the boss's own device and browser.
- Check: The login checklist in the build status file is ticked for each of the four.

### X-006 · 2026-12-01 · Both apps · [other] · REPEATED x2 (see L-040; guard: scripts/check-changes.sh)
- What happened: Scripts rewrote whole files: a migration builder read its own output (Office L-016); adding 2 texts rewrote 4 message files (Sunny L-016).
- Root cause: Scripts loaded and wrote files back whole instead of changing only the new lines.
- Rule: NEVER let a script rewrite a whole file the project keeps; change only the needed lines and read git diff before saving or applying.
- Check: git diff --stat shows only the intended lines.

### X-007 · 2026-12-01 · Both apps · [server]
- What happened: Saves failed with no error until the first full click-through (Sunny L-017, days after the screens were built); cron calls were blocked by the login gate after go-live (Office L-001).
- Root cause: Database tests and screens were checked separately; no one clicked every save end to end when each phase finished.
- Rule: ALWAYS end each phase with a browser click-through of every save on its screens and read the saved row back, before starting the next phase.
- Check: The build status file lists each phase's click-through as done, with date.

### X-009 · 2026-12-08 · All apps · [other] · REPEATED
- What happened: Earvin had to say again "I am not a programmer, everything should be step by step". The Game Night chats asked for the same OK 2–3 times and gave one-sentence tablet checks full of code words (old archive #150 repeated).
- Root cause: Replies were written like notes for a developer, and past answers were not looked up before asking.
- Rule: ALWAYS look for the answer first (this chat, the build status file, LESSONS.md, memory) and ask each question once; ALWAYS write every action for Earvin as numbered steps with the exact link or menu path and what success looks like; NEVER use code words in messages to him.
- Check: Before sending, every message that asks him to act has numbered steps, a link or path, and a "you should see" line. Guard: Top Rule.

### X-010 · 2026-12-17 · All apps · [testing] · REPEATED x14 (Office Hub L-017 x9, Sunny L-027 x5)
- What happened: Look-ups, test rows and screen tests failed again and again on a table, column, setting or page hook typed from memory (Office Hub L-017, L-048; Sunny L-027, L-038, L-047). Nothing wrong reached the live data, but each cost a try and test-window time.
- Root cause: "List the columns first" was a rule to remember, and it was skipped "to save a step".
- Rule: NEVER type a table, column, setting, button name or page hook from memory; ALWAYS list it first in a command of its own and read the answer, and let a guard refuse a query on a table not listed yet.
- Check: Office Hub `scripts/db-read.sh` (sends nothing until the columns were listed); Sunny `scripts/try-sql.sh` (must end "TRY-SQL OK"). Recipes: no such guard yet; copy one before its next database change.

### X-011 · 2026-12-17 · All apps · [testing] · REPEATED x17 (Office Hub L-052 x4, L-053 x4, L-041 x2; Sunny L-040 x3, L-047 x4; Recipes L-014, L-019)
- What happened: Tests failed on a working app because they leaned on another test, the time of day, real people's data, or another test signed in to the same account at the same moment.
- Root cause: Expected numbers were typed as fixed values, counted by time or by whole-table totals, and tests were run side by side to save time.
- Rule: ALWAYS work an expected number out inside the test and count the same rows before and after by id; ALWAYS run tests that share an account or data one after the other; NEVER count by "the last N minutes" or a whole-table total.
- Check: Office Hub `standing()` / `sinceThen()` and `scripts/e2e/one-at-a-time.mjs`; Sunny `scripts/e2e/run-all.sh` and lint rule 10 of `check-app-guards.mjs`; Recipes `scripts/check-tests.mjs`.

### X-012 · 2026-12-17 · All apps · [testing] · repeat of the imported rule "watch a new test fail on the old code" [#129–#134]
- What happened: Checks passed that could never fail: "five presses, one send" passed on the old version too (Office Hub L-044), a list was compared with itself (Sunny L-033 note), "3 or more" was already 18 (Sunny L-047), a check used a value left by an earlier check (Office Hub L-039).
- Root cause: New checks were trusted without one run against the old or broken code.
- Rule: ALWAYS run every new check once on the old version (or with the fault put back) and see that line FAIL; ALWAYS ask of each line "which wrong result makes this fail?".
- Check: Office Hub `bash scripts/e2e/old-version.sh start`. Sunny and Recipes: no script yet; break the thing once by hand and write the FAIL line in the build notes.

### X-013 · 2026-12-17 · All apps · [server] · imported rules with no guard came true
- What happened: Two rules imported on day one happened anyway: a case note was saved three times by fast taps (Office Hub L-056: none of 106 saving forms stopped a second press), and a refused save emptied the form (Sunny L-037: 23 forms).
- Root cause: An imported rule with no guard and no test is only a wish; nobody checked the existing forms against it.
- Rule: ALWAYS turn an imported rule into a guard or a test when an app starts to use it, and check every existing place, not only the new ones.
- Check: Office Hub `bash scripts/check-changes.sh` stops a saving form that is not a `SaveForm`; `save-once.mjs` presses five times. Sunny: many buttons switch off while saving, but no guard checks every form (unverified). Recipes: not checked yet.

### X-014 · 2026-12-17 · All apps · [ui] · REPEATED x6 (Sunny L-051 x3, L-044, L-048; Office Hub L-055)
- What happened: A change reached only the places I remembered: the pack weight was still missing in 17 places after two releases (Sunny L-051); notifications and tab titles stayed English in Chinese (Sunny L-044, L-048); a form showed a choice the save then dropped (Office Hub L-055).
- Root cause: The places were remembered, not listed; texts made by the database and tab titles were never opened in the second language; forms were tried only with the default choice.
- Rule: ALWAYS search the code AND the database functions for every place a thing is shown before changing it, write that list in the build notes, and open each place in every app language; NEVER let the database write words a person reads; ALWAYS try a form once with a non-default choice and read the saved row.
- Check: Sunny `scripts/check-product-weight.mjs`, `check-notify-texts.mjs`, `check-error-texts.mjs`, t37; Office Hub `scripts/db-tests/task-business.sql`. Office Hub and Recipes: not checked yet whether texts made by the database follow the reader's language.

### X-015 · 2026-12-17 · All apps · [deploy] · REPEATED x8 (Office Hub L-027 x2, L-029, L-042; Sunny L-022, L-024, L-045, L-052)
- What happened: A database change went live 1.5 hours before its pages (Office Hub L-027, L-043); waits for the live site gave up while it was ready (Sunny L-024, Office Hub L-042); a scheduled job was called "on" with no live deployment (Sunny L-022); a live connection failed 67 times a day and nobody saw it (Sunny L-052).
- Root cause: Release steps were done when each was ready, not as one step; live checks were built on a guess about what the site answers; nobody read the error logs after a release.
- Rule: ALWAYS apply a database change and publish its pages back to back; ALWAYS check the live site through the Vercel connection or a wait that knows the pushed commit; ALWAYS read the database and server error logs after each release.
- Check: Office Hub `scripts/db-apply.sh`; Sunny `scripts/wait-live.sh`; each release's build notes say "error logs read after release: nothing new".

### X-016 · 2026-12-17 · All apps · [login] · REPEATED (see X-004; Office Hub L-022, L-023, L-049; Sunny L-036, L-043)
- What happened: Outside systems and real phones answered differently from the tests: Microsoft got the Secret ID instead of the secret's Value, then silently used the wrong one of two accounts (Office Hub L-023, L-049); a phone's first, rough location was saved (Sunny L-036); a one-time password copied by hand lost a character (Sunny L-043).
- Root cause: Each was tried with one perfect test answer and one account only.
- Rule: ALWAYS do one real try with the real outside system and read its log before saying it works; ALWAYS test the answers a real phone gives (rough first, exact later, none) and a device with two accounts; ALWAYS make passwords people copy easy to read (no look-alike letters, no symbols).
- Check: Office Hub `scripts/check-microsoft.sh`; Sunny t27 part F and t33.

### X-017 · 2026-12-17 · All apps · [security] · REPEATED x4 (Office Hub L-024, L-026, L-030, L-041)
- What happened: A real teammate used a lent test account for two weeks; a test account stayed on 61 minutes past the approved 10; a switch-on typed by hand did not let the test sign in; two tests used one account at once.
- Root cause: Test accounts on the live app had no end time and were switched by hand.
- Rule: NEVER lend a TEST- account to a real person; ALWAYS switch it with the app's own steps, switch it off at the approved time, and give one account to one test at a time.
- Check: Office Hub `scripts/test-account.sh`, `scripts/check-test-accounts.sh`, `scripts/e2e/one-at-a-time.mjs`. Sunny tests on a local copy. Recipes tests on the live site: copy these guards before its next live test.

### X-018 · 2026-12-17 · All apps · [database] · REPEATED x5 (Sunny L-053, L-041; Office Hub L-037; Recipes L-011, L-017)
- What happened: The "zero", "empty" and "refused" cases broke: an order of ₱0 stopped with "division by zero" (Sunny L-053); a settings page could not be saved with an optional box empty (Sunny L-041); refused or test rows used up real numbers (Office Hub L-037, Recipes L-011); a number reader crashed on whole numbers (Recipes L-017).
- Root cause: Saves and calculations were tested with normal values only.
- Rule: ALWAYS test every save and money calculation once with 0, empty, refused and the largest value; ALWAYS make a division safe in itself (nullif(x, 0)); ALWAYS finish every check before taking the next number.
- Check: Sunny `bash supabase/tests/smoke.sh` ("order of zero OK"); Office Hub "real numbers used up: issues=0 cases=0"; Recipes database test "ING-004".

## Archive

### L-049 · 2026-12-11 · Microsoft sign-in · [login] · repeat of X-004
- What happened: A Leader with two Microsoft accounts on one device (his own and a shared mailbox) could not get in: "Sign in with Microsoft" used the shared mailbox by itself, which has no employee record, and gave him no way to choose.
- Root cause: The button never asked Microsoft to show its account list, so Microsoft silently used the account the browser was already signed in to. Sign-in was only tried by people with one account.
- Rule: ALWAYS ask a sign-in service to show its account list (`prompt=select_account`); ALWAYS try sign-in in a browser already signed in to a second account; read a redirect's address in a test from the browser's request event.
- Check: `node scripts/e2e/microsoft-button.mjs` prints ALL PASS; `bash scripts/check-microsoft.sh` has the line "asks Microsoft to show the account list" (both fail on the old code).
- Proven 2026-12-11: after the fix, the person with two accounts signed out, chose his own account in Microsoft's list and got in (the sign-in log shows the shared mailbox at 09:35 and his own account at 09:36, Manila time).
- Archived 2026-12-21: merged into X-016 (try a device with two accounts; guards `scripts/e2e/microsoft-button.mjs` and `scripts/check-microsoft.sh` stay).

### X-001 · 2026-12-01 · Both apps · [deploy]
- What happened: Both live sites answer "402 Payment required – DEPLOYMENT_DISABLED" (Office Hub since about 30 Nov). It was found by chance while testing Office Hub 1.0.6.
- Root cause: Both apps share one Vercel team (icharge1), so one account block stops both, and nothing watches the live sites. The block's exact cause is not known yet; the move to Vercel Pro was due 1 Dec (Sunny 02-BUILD-STATUS.md).
- Rule: ALWAYS confirm the paid plans, billing and usage limits (Vercel, Supabase) before go-live, and ALWAYS give every live app an outside uptime check that alerts Earvin.
- Check: Each live address answers 200; turning a test address off makes the alert fire.
- Office Hub, 2026-12-07: done. /api/health plus .github/workflows/uptime.yml (every 15 minutes); the test alert fired as issue 1. Cause confirmed: Vercel account block, cleared when Vercel Pro and Supabase Pro were paid on 7 Dec.
- Archived 2026-12-21: no longer applies as an open lesson: done on 7 Dec 2026 (paid plans confirmed, /api/health and the uptime check every 15 minutes are in place).

### X-002 · 2026-12-01 · Both apps · [testing]
- What happened: "Guards" were reported as added (openExact, clickTo in the browser test helper), but they are not in either repo. Only check-text-fits.mjs and check-json-params.mjs are saved.
- Root cause: The browser test helper was kept in the chat's scratch folder, which is lost when the chat or cloud machine ends.
- Rule: ALWAYS save every test helper and guard in the repo (e.g. scripts/e2e/) and run it from there; a guard that is not in git does not exist.
- Check: git grep finds the guard's name in the repo before the lesson says "Guard added".
- Archived 2026-12-21: merged into the Top Rule "ALWAYS save test helpers and guards in the repo" (same rule; it names X-002).

### X-005 · 2026-12-01 · Both apps · [testing]
- What happened: Test accounts were missing or wrong: no test Leader, so a real account was used (Office L-018); test logins made in the wrong order (Sunny L-007); test rows broke table rules (Office L-017).
- Root cause: Test accounts and test data were added late, one role at a time.
- Rule: ALWAYS seed a TEST- account for every role (boss/Leader included) in Phase 1, and run database tests in a transaction that is rolled back.
- Check: The seed script lists one TEST- login per role in the spec.
- Archived 2026-12-21: merged into L-017 and X-017 (every role has a TEST- account since 7 Dec 2026; trials that are rolled back are the rule of L-017).

### X-008 · 2026-12-01 · Both apps · [other]
- What happened: The Office Hub build chat has run since 25 Nov; each new message re-reads about 286,000 tokens of history, making every step slower and costlier.
- Root cause: One chat was used for every release instead of one chat per task.
- Rule: ALWAYS start a new chat for each release or feature (named with the folder number), and keep the build status file current so the new chat resumes cleanly.
- Check: A new chat can say what is next by reading only the build status file and LESSONS.md.
- Archived 2026-12-21: merged into "Every app: start and finish" (one chat per app and per release; keep the build status file current).

### L-018 · 2026-12-01 · Release 1.0.6 · [testing]
- What happened: Page tests and the text-fit scan signed in as Earvin's real Leader account (nothing was changed, but the rule says never).
- Root cause: There is no test Leader account, so Leader-only screens were tested with the real one; the scan script even defaulted to it.
- Rule: NEVER sign a test in as a real person; use TEST- accounts only, and ask Earvin for a test account when a role has none.
- Check: scripts/check-text-fits.mjs refuses any account that does not start with TEST-.
- 2026-12-07: Earvin approved a test Leader. TEST-LDR exists; use WHO=TEST-LDR for Leader-only pages.
- Archived 2026-12-21: merged into X-003 and its Top Rule (TEST- accounts only; the test helper and the whole-app scan refuse any other account).

### L-020 · 2026-12-07 · Uptime alert · [testing]
- What happened: The "database down" test of the new health address passed twice when it should have failed.
- Root cause: The old test server was still running (the stop command used the wrong process name), so the new server with the test setting never started and the old one answered.
- Rule: ALWAYS stop a test server by its real process name (next-server) and confirm the port is free before starting another; a test that passes when it must fail means the test setting did not arrive.
- Check: The start log has no "address already in use", and the failing case really fails.
- Archived 2026-12-21: merged into L-033 and the Top Rule on old-version runs (a test that passes when it must fail means the setting or the server is not the one meant; stop a test server by its real process name and check the port is free).

### L-024 · 2026-12-10 · Test accounts · [security]
- What happened: A real teammate was using the live app through the Test CS account (signed in since 26 Nov, last used 10 Dec). Earvin asked for it to be removed.
- Root cause: Trial testers got test accounts by one-time link on 26 Nov, and those sign-ins were never ended; "deactivate the test accounts after the trial" sat on the to-do list with no date.
- Rule: NEVER lend a TEST- account to a real person on the live app; ALWAYS end the trial sign-ins and switch the lent accounts off on the day the trial ends, and give that to-do a date.
- Check: No TEST- account has a sign-in used outside the builder's own tests. Guard: scripts/seed.ts and scripts/test-login.ts refuse an account that is switched off.
- 2026-12-10: Earvin had the other six switched off too. All seven TEST- accounts are off; ask Earvin before reactivating one for a test, and switch it off again after.
- Archived 2026-12-21: merged into X-017 (never lend a TEST- account; guards `scripts/test-account.sh` and `scripts/check-test-accounts.sh`).

### L-030 · 2026-12-10 · Test accounts · [testing]
- What happened: After Earvin switched Test Leader off in the app, my switch-on did not let the test sign in ("User is banned"). The first signed-in test of the new version failed and used up part of the approved time.
- Root cause: I switched test accounts on and off with my own database lines, which skip the sign-in block that the app's own switch sets and lifts.
- Rule: ALWAYS switch a test account with `bash scripts/test-account.sh on|off` (same steps as the app); NEVER with hand-typed database lines.
- Check: The script's last line shows the account on with sign_in_blocked false, or off with sign_in_blocked true, 0 sign-ins and 0 devices.
- Archived 2026-12-21: merged into X-017 (switch a test account only with `bash scripts/test-account.sh on|off`).

### L-042 · 2026-12-10 · Release 1.0.11 · [deploy]
- What happened: After publishing, my wait-for-the-live-site check failed 20 times in a row (about 100 seconds lost). The site itself was fine.
- Root cause: I called the live address straight from the builder's machine, which is not allowed to reach it; only the Vercel connection can. I knew this and did not use it.
- Rule: ALWAYS check the live site through the Vercel connection (deployment state, then /api/health); NEVER with a plain web call from the builder's machine.
- Check: The release check shows the production deployment READY and /api/health with the new version, both read through the Vercel connection.
- Archived 2026-12-21: merged into X-015 (check the live site through the Vercel connection).

### L-043 · 2026-12-10 · Release 1.0.12 · [database] · repeat of L-027
- What happened: I applied the 1.0.12 database change about an hour and a half before the new pages were published. It filled the kiosk usage table (9,980 lines); the live Kiosk usage page read only the first 1,000 lines, so its month totals could be too low in that time.
- Root cause: I only asked "does it remove anything the live pages use?" (L-027) and not "does it change what they read?", and applied it as soon as its tests passed.
- Rule: NEVER apply a database change that removes, renames or fills something the live pages read until the new pages are tested and ready; ALWAYS apply and publish back to back.
- Check: The time between applying and the production deployment being Ready is a few minutes. Guard: `scripts/db-apply.sh` stops while src/ or messages/ differ from the live pages, until LIVE_OK="why the live pages are not affected" is given.
- Archived 2026-12-21: merged into L-027 (same rule and guard: `scripts/db-apply.sh`).

### L-005 · 2026-11-26 · Android app · [deploy]
- What happened: The phone kept reinstalling the old app.
- Root cause: Every release had the same file name; phones keep office-hub.apk, office-hub(1).apk… and the oldest was opened.
- Rule: ALWAYS name the app file with its version (office-hub-X.Y.apk) and show the version on /download.
- Check: /download link, file name and versionName all match.
- Archived 2026-12-17: merged into the Android app rule "raise the version on every APK" (its rule and check are named there).

### L-035 · 2026-12-10 · New department names · [ui] · repeat of L-010 (caught by its guard before publishing)
- What happened: The new, longer department names were cut off in 5 places (4 dropdowns, the name box in Settings and one list line). The text-fit scan failed; nobody saw it live.
- Root cause: Department pickers were ordinary dropdowns sized for short names, but the names are typed by people and can be long. A dropdown cannot wrap text.
- Rule: NEVER use an ordinary dropdown or a one-line box for text that people type (department names, type names); ALWAYS use the wrapping choice field `PickOne` (or `WrapField` for typing), and ALWAYS run the text-fit scan after any change to names in the data, not only after page changes.
- Check: `node scripts/e2e/pick-one.mjs` and the text-fit scan print PASS with the longest name ("Business Operations and Administrations") at 360 px.
- Archived 2026-12-17: merged into L-010 (same family: text that does not fit its box; its rule and check are named there).

### L-051 · 2026-12-14 · Release 1.0.18 · [testing]
- What happened: The new Customer service screen test passed its checks and then stopped at its own clean-up; five made-up cases stayed in the live database for about a minute (owned by test accounts only, removed at once).
- Root cause: The trail of a case is locked against deletion (a rule of the app), and removing a case removes its trail. I had read the rules of the case table but not those of the trail table under it, and had never run the clean-up before the timed test window.
- Rule: ALWAYS read the rules (checks and triggers) of every table a test writes to, the tables under it included, and ALWAYS run a test's clean-up once on made-up rows before the timed window.
- Check: `node scripts/e2e/cs-table.mjs` prints "made-up cases removed" after each pass and "the real data is as before". Guard: `scripts/e2e/clean-test-cases.sh` (made-up numbers and TEST- owners only, refuses anything else).
- Archived 2026-12-16: merged into L-017 (same family: read a table's rules before a test writes to it; its rule and guard are named there).

### L-050 · 2026-12-14 · Release 1.0.17 · [testing]
- What happened: The "What's new" test failed 5 checks on the new version although the app was right. Nothing was published; it cost a few minutes of an approved test window.
- Root cause: I ran it before the new version's note was in the database. The box reads its notes from there, and the note is applied only after publishing.
- Rule: ALWAYS run a test that reads the release note after the note is applied (publish, apply the note, then test); NEVER before.
- Check: `node scripts/e2e/whats-new.mjs` now stops at once with "STOP: the What's new note for version … is not in the database yet" (guard), and prints ALL PASS after the note is applied.
- Archived 2026-12-16: merged into L-029 (same release steps: publish, apply the note, then run the What's new test; its guard is named there).

### L-007 · 2026-11-26 · Testing · [testing]
- What happened: A browser test failed although the app was right.
- Root cause: [role="alert"] also matches Next.js's empty route announcer, and fixed pauses raced the server.
- Rule: ALWAYS target the app's own element (p[role="alert"]) and wait for the result, never a fixed pause.
- Check: Run the test twice; both runs must pass.
- Archived 2026-12-07: merged into L-015 (same rule: wait for the result, never a pause).

### L-012 · 2026-11-26 · Testing · [testing]
- What happened: The first text-overflow scan missed problems found by eye.
- Root cause: It skipped time fields and closed Edit sections, and did not check boxes pushed past their card edge.
- Rule: ALWAYS run scripts/check-text-fits.mjs (all pages, then OPEN=1) after UI changes, and ALWAYS look at the screenshots too.
- Check: The script prints "PASS: all text fits its boxes".
- Archived 2026-11-27: merged into L-010 (same rule: run the text-fit script and look at the screenshots).

### L-016 · 2026-12-01 · Release 1.0.6 · [database]
- What happened: Rebuilding the new migration file failed, and an old version of one function was applied again.
- Root cause: The script that copies "the latest version of each function" read its own output file, which was already in the migrations folder.
- Rule: NEVER generate a migration from the migrations folder while its own file is in it; move the file out first, then compare old and new before applying.
- Check: After a rebuild, diff the old and new file: only the intended lines differ.
- Archived 2026-12-10: merged into X-006 (scripts must not rewrite kept files; guard `scripts/check-changes.sh`).

### L-025 · 2026-12-10 · Saves · [testing] · FIXED 2026-12-10 (version 1.0.8)
- What happened: After a Save, the record was stored, but the page sometimes stayed blank (or kept the old screen) until it was reloaded: about half of the saves on the employee page. My screen tests never saw it: after each save they only read the address and opened the page again. When a test then passed once and failed once, I first blamed the test's waiting.
- Root cause: A fault in the screen-drawing engine (React) built into Next 15.5.29: when page data arrived while the engine was busy preparing the new page, it dropped the "data is ready" signal and waited forever (more boxes in a form = more often). Not our code. My first write-up here named the cause without proof (see L-031). And my tests reopened the page after every save, which hid it.
- Rule: ALWAYS check in a screen test that the page itself shows the result after a save (helper `redrawn()`), not only the address or a reopened page; when a test passes once and fails once, ALWAYS print what the page shows before changing the test; ALWAYS report an older fault at once as its own job.
- Check: `N=10 node scripts/e2e/save-redraw.mjs` prints ALL PASS (10 Dec 2026 on Next 16.5.1: 20 of 20; on Next 15.5.29: 6 of 10 FAILED). Fix: the app moved to Next 16.5.1, whose engine has the correction.
- Archived 2026-12-10: fixed in version 1.0.8. The test rule lives on in the helper `redrawn()` and `scripts/e2e/save-redraw.mjs`; proving a root cause is L-031.

### L-028 · 2026-12-10 · Steps for the team · [other] · repeat of X-009
- What happened: I told Earvin to send a teammate "the link" to sign in. The sign-in page has two buttons and only one worked that day; he used "Email me a code" seven times and could not get in.
- Root cause: My steps did not name the button.
- Rule: When a page has more than one way to do something and one is not working yet, ALWAYS name the exact button to press and say which one not to use.
- Check: Every sign-in step names the button ("Sign in with Microsoft").
- Archived 2026-12-10: merged into L-022 and X-009 (name the exact button and page for every step).

### L-034 · 2026-12-10 · Dashboard for Leaders only · [ui]
- What happened: The type check failed after I took the role checks out of the Dashboard page (a leftover closing bracket and half of an either/or line).
- Root cause: I removed the opening half of each condition with a scripted text swap and left the closing half in the page.
- Rule: ALWAYS remove both halves of a condition in the same edit, and ALWAYS run the type check right after a scripted edit of a page, before any other change.
- Check: `npx tsc --noEmit` exits 0 right after the edit.
- Archived 2026-12-10: merged into X-006 and L-040 (after a scripted edit run the type check and `scripts/check-changes.sh` at once).

### L-036 · 2026-12-10 · Screen test · [testing]
- What happened: The new role test failed twice although the app was right: it counted the test account's name "Test BD" as app wording, and it looked for the department names in the old kind of box.
- Root cause: The check read all text on the page, people's names included, and named the box type instead of "any box".
- Rule: ALWAYS take people's names and other data out of a wording check, and ALWAYS read values from every kind of box (input, textarea) when checking what a form shows.
- Check: The test prints ALL PASS twice in a row on the final build.
- Archived 2026-12-11: merged into L-044 (point a check at the one thing it checks; take names and data out of wording checks).

### L-048 · 2026-12-11 · Release 1.0.13 · [testing] · repeat of L-017
- What happened: Two new tests failed on their own data: the database test expected 540 minutes in a working day (Settings now say 08:30 to 18:00, 570), and the screen test's made-up tasks were refused because some rows left out a field the table needs.
- Root cause: I typed a setting from memory instead of reading it, and saved a list of rows that did not all name the same fields (a field one row leaves out is saved as "nothing").
- Rule: NEVER type a setting's value into a test from memory; ALWAYS read it from the database in the test, and name every field in every made-up row.
- Check: `bash scripts/db-test.sh scripts/db-tests/leader-day.sql` line A1 compares with Settings; the `task()` helper in `scripts/e2e/leader-day.mjs` names every field.
- Archived 2026-12-11: merged into L-017 (same rule, its repeat line and guards are there).

### L-021 · 2026-12-07 · Test Leader · [testing]
- What happened: The first all-pages scan as the new Test Leader ran out of time with nothing to show; every page read "no heading".
- Root cause: A new account's first sign-in lands on the privacy notice, so no page opened; and the scan printed nothing until the end, so the cause was hidden.
- Rule: ALWAYS take a new test account through first sign-in (privacy notice) before testing with it, and ALWAYS print each page's heading as a scan goes.
- Check: scripts/check-text-fits.mjs prints one line per page with its heading; none says "no heading" or "404" for a page the role may open.
- Archived 2026-12-14: merged into L-015 (its repeat line there has the same rule and guard: take a new test account through first sign-in, print each heading as a scan goes).

### L-013 · 2026-11-26 · Calendar · [ui]
- What happened: On phones the new calendar grid was invisible (zero height); only the side panel showed.
- Root cause: flex-[3_1_0] (basis 0) meant for the side-by-side computer layout also applied in the stacked phone column, so the grid shrank to nothing.
- Rule: ALWAYS put flex sizes for side-by-side layouts behind the same breakpoint as the row (e.g. min-[1100px]:flex-[3_1_0]), never on the stacked phone version.
- Check: Screenshot the page at 360 px and confirm every section has height.
- Archived 2026-12-14: merged into L-002 (same family: phone layout; its rule and check are there now).

### L-032 · 2026-12-10 · Access · [setup]
- What happened: Earvin's own Leader account had the HR and Finance switches off, while the two other Leaders had them on. He had to ask for it.
- Root cause: The seed list created the owner's account with the level only, and nobody can change their own access in the app, so it stayed that way.
- Rule: ALWAYS create the owner's account with every switch the owner should have, and ALWAYS read the access list back with the owner at go-live.
- Check: The list of Leaders shows HR and Finance on for each; the owner's line in scripts/seed.ts has both.
- Archived 2026-12-14: no longer applies: go-live is done and the access list was read back with the owner on 10 Dec 2026; the owner's line in scripts/seed.ts has both switches.
