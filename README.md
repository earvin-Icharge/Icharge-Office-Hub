# iCharge Office Hub

Work + HR app for iCharge staff. The full plan is in [SPEC.md](SPEC.md).

## Build status
All steps 1–12 of SPEC.md are built. Current website version: 1.0.11 (10 Dec 2026: rental orders from the back office feed the Dashboard, see "Rental orders" below; 1.0.10, same day: "Send to Ops" shows the department's full name; 1.0.9, same day: new departments and the Dashboard for Leaders only, see "Departments and Dashboard" below; 1.0.8, same day: the blank page after Save is fixed, the app runs on Next 16.5.1; 1.0.7, same day: working hours typed by HR, "At work" attendance, What's new shown once per version; 1.0.6 was the 1 Dec 2026 fixes from the full check, `supabase/migrations/20261201000033_full_check_fixes.sql`). Live at icharge-office-hub.vercel.app since 25 Nov 2026. (Down 30 Nov to 7 Dec 2026: Vercel account block; Vercel Pro and Supabase Pro paid 7 Dec, 1.0.6 deployed the same day.) Android app: direct download at /download (see mobile/README.md). Step 13 store apps (Capacitor) stay optional.

Lessons review done: 10 Dec 2026 (release 1.0.11: rental orders), 4 new lessons (L-038 to L-041; L-040 is a repeat of X-006, caught by the type check before publishing; new guards: `scripts/check-changes.sh`, and `scripts/test-account.sh on` warns when the account is already on). Earlier the same day (release 1.0.10: "Send to Ops" in full), 1 new lesson (L-037). Earlier the same day (release 1.0.9: departments, Dashboard for Leaders only): 3 new lessons (L-034 to L-036; L-035 is a repeat of L-010, caught by the text-fit scan before publishing). Earlier the same day (release 1.0.8): 4 new lessons (L-030 to L-033), L-025 closed.

Done: Supabase SMTP (sign-in codes) and Vercel env `RESEND_API_KEY` (app emails).

## Still to do (needs the owner)
| Item | Why |
|---|---|
| Sign in with Microsoft: WORKING since 10 Dec 2026 11:15 (new secret pasted; first two teammates signed in; `bash scripts/check-microsoft.sh` 9 of 9 PASS). Owner: confirm one sign-in in the Android app (close and reopen) and on a phone browser | Not yet seen on a phone or in the Android app (LESSONS X-004) |
| Verify icharge.com.ph in Resend (DNS records), then set the sender in Supabase SMTP and Vercel env `EMAIL_FROM` | Codes and emails reach every staff inbox, not only earvin@. Proven 10 Dec 2026: five teammates asked for a code and every send was refused by Resend (test mode) |
| Settings: office pin, field sites, CEO, iScreen Business Development commission % | Location checks, leave approval, Business Development plan |
| HR: set each employee's status to Regular (with the regularization date) | Incentive leave (5 days) starts only for regular employees |
| Lint shows 26 warnings from two checks that are new in Next 16's lint rules (`react-hooks/purity`, `react-hooks/set-state-in-effect`) on code that was already there and works. Builder: review them as their own job | Kept as warnings in `eslint.config.mjs` so the move to Next 16 changed no working code |
| Heads of departments. "Business Development – iCharge" and "Business Operations and Administrations" still have a switched-off test account as Head; "Business Development – iScreen" has none. Owner: set the real Heads in Settings > Departments and heads | A Business Development Head sees their own department's clients and gets its renewal alerts; the Head of Business Operations and Administrations gets its issues, the kiosk usage upload and the field sites list |

Working hours (10 Dec 2026): no shift list any more. HR types each person's own hours on the employee page (HR > Employees > person > Working hours): start and end from 8:00 am to 8:00 pm, and working days. The hours are information only. Migration `20261210000036_personal_work_hours.sql`; database test `bash scripts/db-test.sh scripts/db-tests/work-hours.sql`; screen test `node scripts/e2e/work-hours.mjs`.

Attendance (10 Dec 2026): the app's time-in is for monitoring (mostly field work), not the official timing system. A person with no time-in and no approved leave on one of their working days counts as at work ("At work" on Team, Dashboard and Attendance; no time record is made). Late, undertime and absences are not counted anywhere. Migrations `20261210000037_at_work_no_late.sql` (apply before publishing the pages) and `20261210000038_at_work_no_late_cleanup.sql` (apply after the pages are live); database test `bash scripts/db-test.sh scripts/db-tests/at-work.sql`; screen test `node scripts/e2e/at-work.mjs`.

Blank page after Save (fixed 10 Dec 2026, version 1.0.8): the cause was a fault in the screen-drawing engine (React) built into Next 15.5.29. When page data arrived at the moment the engine was busy preparing the new page, it dropped the "data is ready" signal and waited forever; forms with many boxes hit it most. Proven on a small public test page: 5 to 7 of 10 saves blank; with only that one line corrected, 0 of 40. Next 16.5.1 has the correction built in, so the app moved to Next 16.5.1 (React 19.3.1). With it, the sign-in gate file is now `src/proxy.ts` (was `src/middleware.ts`; same code), lint settings use the new format, and `N=10 node scripts/e2e/save-redraw.mjs` prints ALL PASS (LESSONS L-025).

Departments and Dashboard (10 Dec 2026, version 1.0.9, owner's decisions): (1) Admin / HR and Operations are one department, "Business Operations and Administrations" (code `ops`; the old `hr` department is gone and its people moved). (2) Business Development is two departments: "Business Development – iCharge" (code `bd`) and "Business Development – iScreen" (code `bd_iscreen`); people of both use the client tracker, each Head sees only their own department's clients and gets only its reminders; "BD" is spelled in whole in the app. The one list of Business Development codes is `is_bd_code()` in the database and `BD_CODES` in `src/lib/nav.ts`: keep them the same. (3) Only Leaders see the Dashboard (strict rule): menu, page, the database numbers (`dashboard_counts`) and the monthly business figures (`/dashboard/metrics`, `save_business_metric`, reading `business_metrics`). Migrations `20261210000041_departments_business_development.sql` (apply before publishing the pages) and `20261210000042_dashboard_leaders_only.sql` (apply after the pages are live); database test `bash scripts/db-test.sh scripts/db-tests/departments-dashboard.sql`; screen test `node scripts/e2e/departments-dashboard.mjs` (needs TEST-LDR, TEST-MGR, TEST-HR, TEST-FIN, TEST-BD and TEST-STF switched on). Department names can be long, so every department picker is the wrapping choice field `src/components/PickOne.tsx` (never an ordinary dropdown) and the name box in Settings wraps; screen test `node scripts/e2e/pick-one.mjs` (TEST-HR and TEST-STF).

Rental orders (10 Dec 2026, version 1.0.11, owner's request): the back office's rental order Excel file is uploaded by a Leader on Dashboard > Enter monthly figures (`src/app/(app)/dashboard/metrics/RentalUpload.tsx`). The browser reads the file (`src/lib/xlsx-read.ts`, `src/lib/rental-file.ts`; columns are found by name) and sends it in parts of 1,000 orders to `upload_rental_orders`; `rental_figures` works out everything the Dashboard's iCharge tiles and the new Rentals page (`/dashboard/rentals`) show. Leaders only at every level (page, upload, tables, figures). Main Office orders are left out of the figures (owner decision). Migration `20261210000046_rental_orders.sql`. Tests: `bash scripts/db-test.sh scripts/db-tests/rental-orders.sql` (made-up orders, exact numbers), `npx tsx scripts/tests/rental-reader.ts` (the file reader; with `REAL=` and `EXPECT=` it compares every cell of a real export), `node scripts/e2e/rental-orders.mjs` (TEST-LDR, TEST-FIN; uploads 4 made-up orders and removes them). A file the owner sends by chat is loaded with `npx tsx scripts/load-rental-file.ts <file.xlsx>` (same reader, same database step; the file is never saved in the repo). Guard for scripted edits: `bash scripts/check-changes.sh` (LESSONS L-040).

"Send to Ops" (10 Dec 2026, version 1.0.10, owner's request): the customer service hand-over button, status, saved line and the line in a case's history show the department's full name. The name is read from the department list (code `ops`: `src/lib/departments.ts` for the pages, `send_case_to_ops` in the database), so it follows a rename in Settings; the texts carry `{dept}`. Migration `20261210000044_handover_department_name.sql`; database test `bash scripts/db-test.sh scripts/db-tests/cs-handover-name.sql`; screen test `node scripts/e2e/cs-handover-name.mjs` (TEST-CS). Database tests must give their test rows their own numbers (e.g. -1): number counters are not undone with a trial (LESSONS L-037).

All seven test accounts (TEST-MGR, TEST-HR, TEST-FIN, TEST-STF, TEST-BD, TEST-CS, TEST-LDR) were switched off and signed out on 10 Dec 2026 at the owner's request (Spec 14.1, LESSONS L-024). Automated tests that sign in need the needed test account switched on first and off again after, with the owner's OK and inside the time he approved: `bash scripts/test-account.sh on|off TEST-XXX "reason"` does the same steps as Settings > Access (LESSONS L-030); `seed` and `test-login` refuse a switched-off account.

## Where things are
| What | Where |
|---|---|
| Database tables, access rules (RLS), sign-up email check | `supabase/migrations/` |
| Sign-in code email (English + 简体中文) | `supabase/templates/otp-code.html` |
| Screens | `src/app/` |
| Menu and who sees each item | `src/lib/nav.ts` |
| English / Chinese text | `messages/en.json`, `messages/zh-Hans.json` |
| Test accounts and test sign-in link (builder only, never deployed) | `scripts/seed.ts`, `scripts/test-login.ts` |
| Apply a database file (builder only) | `scripts/db-apply.sh` |
| Uptime alert: GitHub checks `/api/health` every 15 minutes and opens the issue "Office Hub is DOWN" for the owner (since 7 Dec 2026; the owner confirmed the test alert email arrived) | `.github/workflows/uptime.yml`, `scripts/uptime-check.sh`, `src/app/api/health/route.ts` |

## Builder commands
```bash
npm run dev                 # run on http://localhost:3000
npm run seed                # create departments + all test accounts (OVERWRITES their listed fields)
npm run seed -- TEST-LDR    # add or reset ONE test account, nothing else is touched
npm run test-login staff    # one-time sign-in link: manager | hr | finance | staff | bd | cs | leader
```
Secrets go in `.env.local` (see `.env.example`). Never commit it.

## Releasing a new version
1. Raise `APP_VERSION` in `src/lib/version.ts`.
2. Add a row to `app_releases` with the same version and What's new (English + 简体中文). Do both for every publish that changes what people see or a rule; the box shows once per version on each device (LESSONS L-029).
3. Push to a branch: Vercel makes a private test link. Check it.
4. Merge to `main`: it goes live, and open apps show "New version ready · Update now".
5. Problem? Vercel › Deployments › previous one › Instant Rollback.
