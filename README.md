# iCharge Office Hub

Work + HR app for iCharge staff. The full plan is in [SPEC.md](SPEC.md).

## Build status
All steps 1–12 of SPEC.md are built. Current website version: 1.0.6 (1 Dec 2026: fixes from the full check; see `supabase/migrations/20261201000033_full_check_fixes.sql`). Live at icharge-office-hub.vercel.app since 25 Nov 2026. (Down 30 Nov to 7 Dec 2026: Vercel account block; Vercel Pro and Supabase Pro paid 7 Dec, 1.0.6 deployed the same day.) Android app: direct download at /download (see mobile/README.md). Step 13 store apps (Capacitor) stay optional.

Done: Supabase SMTP (sign-in codes) and Vercel env `RESEND_API_KEY` (app emails).

## Still to do (needs the owner)
| Item | Why |
|---|---|
| Sign in with Microsoft: switched on 10 Dec 2026, but Microsoft refuses the secret saved in Supabase (sign-in log: AADSTS7000215, 4 tries by the team, 10 Dec). Owner: make a NEW client secret in Entra, paste its **Value** (not the Secret ID) into Supabase > Authentication > Sign In / Providers > Azure, then sign in once on a phone browser and in the Android app (close and reopen). Builder: `bash scripts/check-microsoft.sh` must end with "Last real sign-in try … went through" | Until then nobody can sign in with Microsoft (LESSONS L-023, X-004) |
| Verify icharge.com.ph in Resend (DNS records), then set the sender in Supabase SMTP and Vercel env `EMAIL_FROM` | Codes and emails reach every staff inbox, not only earvin@. Proven 10 Dec 2026: five teammates asked for a code and every send was refused by Resend (test mode) |
| Settings: office pin, field sites, CEO, iScreen BD commission % | Location checks, leave approval, BD plan |
| HR: set each employee's status to Regular (with the regularization date) | Incentive leave (5 days) starts only for regular employees |
| Departments BD and Operations still have a switched-off test account as Head. Owner: set the real Heads in Settings > Departments and heads | Approvals for those departments need a real Head |

All seven test accounts (TEST-MGR, TEST-HR, TEST-FIN, TEST-STF, TEST-BD, TEST-CS, TEST-LDR) were switched off and signed out on 10 Dec 2026 at the owner's request (Spec 14.1, LESSONS L-024). Automated tests that sign in need a Leader to reactivate the needed test account first (Settings > Access) and switch it off again after; `seed` and `test-login` refuse a switched-off account.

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
2. Add a row to `app_releases` with the same version and What's new (English + 简体中文).
3. Push to a branch: Vercel makes a private test link. Check it.
4. Merge to `main`: it goes live, and open apps show "New version ready · Update now".
5. Problem? Vercel › Deployments › previous one › Instant Rollback.
