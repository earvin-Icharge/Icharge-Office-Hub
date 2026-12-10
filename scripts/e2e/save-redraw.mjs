// Builder screen test for an OPEN FAULT (LESSONS L-025, found 10 Dec 2026): after a Save, the record is stored, but the page
// sometimes stays blank (or keeps the old screen) until it is reloaded, instead of showing the green "saved" line.
// Cause: the framework's own handling of "save, then return to the page" (Next 15.5.29, its built-in React 19.2 canary of
// 18 Aug 2025): all page data arrives, then its screen-update scheduler goes idle without drawing. Same on the version before this change.
// This test must print ALL PASS before that fault is called fixed.
// Run against a local build:  npm run build && npx next start -p 3107   then   N=10 node scripts/e2e/save-redraw.mjs
// Signs in as TEST-LDR and saves TEST-STF's page unchanged (test accounts only; ask the owner before switching them on).
import { chromium, clickAndWaitResult, openExact, redrawn, signIn, testAccount } from "./helper.mjs";
const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const FORM = "form:has(input[name=employee_id])";
const N = Number(process.env.N || 10);
const b = await chromium.launch();
let bad = 0;
for (const W of [360, 1280]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 500, hasTouch: W < 500 });
  const pg = await ctx.newPage();
  const signOut = await signIn(ctx, pg, ldr);
  for (let i = 0; i < N; i++) {
    await openExact(pg, `/hr/employees/${stf.id}`, `${FORM} input[name=employee_id]`);
    const q = await clickAndWaitResult(pg, `${FORM} button:not([type=button])`);
    const ok = q.has("ok") && (await redrawn(pg));
    if (!ok) bad++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${W} save ${i + 1}: ${q.has("ok") ? "stored" : `refused (${q.get("error")})`}, page ${ok ? "shows the result" : "did NOT redraw"}`);
  }
  await signOut();
  await ctx.close();
}
await b.close();
console.log(bad ? `${bad} of ${2 * N} FAILED` : "ALL PASS");
process.exitCode = bad ? 1 : 0;
