// Builder screen test for the fault in LESSONS L-025 (found 10 Dec 2026): after a Save, the record is stored, but the page
// sometimes stayed blank (or kept the old screen) until it was reloaded, instead of showing the green "saved" line.
// Cause: a fault in the screen-drawing engine (React) built into Next 15.5.29. When page data arrived at the moment the engine
// was busy preparing the new page, it dropped the "data is ready" signal and waited forever. More boxes in a form = more often.
// Fixed by moving to Next 16.5.1, whose engine keeps that signal. On Next 15.5.29 this test printed 6 of 10 FAILED.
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
