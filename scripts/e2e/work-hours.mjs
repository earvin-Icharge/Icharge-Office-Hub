// Builder screen test: HR types a person's working hours on the employee page (migration 20261210000036).
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/work-hours.mjs
// Signs in as TEST-LDR and edits TEST-STF only (test accounts; ask the owner before switching them on). Leaves TEST-STF's hours not set.
import { admin, chromium, clickAndWaitResult, openExact, redrawn, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0, saves = 0, blank = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const row = async () => (await admin.from("hr_records").select("shift_start, shift_end, shift_days, shift_grace").eq("profile_id", stf.id).maybeSingle()).data;
const PATH = `/hr/employees/${stf.id}`;
const FORM = "form:has(input[name=shift_start])";
const b = await chromium.launch();
for (const [W, mobile] of [[360, true], [1280, false]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  const signOut = await signIn(ctx, pg, ldr);
  // Start from "not set", whatever an earlier run left behind.
  await admin.from("hr_records").update({ shift_start: null, shift_end: null, shift_days: null, shift_grace: 0 }).eq("profile_id", stf.id);
  const open = () => openExact(pg, PATH, `${FORM} input[name=shift_start]`);
  // The save is checked by the server's answer and the saved record. Whether the page redraws by itself afterwards is counted
  // separately: that is an older fault of every save in the app (LESSONS L-025), tested by scripts/e2e/save-redraw.mjs.
  const save = async () => { const q = await clickAndWaitResult(pg, `${FORM} button:not([type=button])`); saves++; if (!(await redrawn(pg))) blank++; return q; };
  const setDays = async (days) => { for (let d = 1; d <= 7; d++) await pg.locator(`${FORM} input[name=shift_days][value="${d}"]`).setChecked(days.includes(d), { force: true }); };

  await open();
  check(`${W} start and end boxes are limited to 8:00 am – 8:00 pm`, (await pg.getAttribute(`${FORM} input[name=shift_start]`, "min")) === "08:00" && (await pg.getAttribute(`${FORM} input[name=shift_end]`, "max")) === "20:00");
  check(`${W} a person with no hours shows empty time boxes`, (await pg.inputValue(`${FORM} input[name=shift_start]`)) === "" && (await pg.inputValue(`${FORM} input[name=shift_end]`)) === "");

  // 1. HR types 9:00 am – 6:00 pm, Mon–Sat, grace 10
  await pg.fill(`${FORM} input[name=shift_start]`, "09:00"); await pg.fill(`${FORM} input[name=shift_end]`, "18:00");
  await pg.fill(`${FORM} input[name=shift_grace]`, "10"); await setDays([1, 2, 3, 4, 5, 6]);
  let q = await save(); let r = await row();
  check(`${W} save 9:00–18:00 Mon–Sat grace 10`, q.has("ok") && r?.shift_start === "09:00:00" && r?.shift_end === "18:00:00" && JSON.stringify(r?.shift_days) === "[1,2,3,4,5,6]" && r?.shift_grace === 10, q.get("error") ?? JSON.stringify(r));
  await open();
  check(`${W} the saved hours show again after reload`, (await pg.inputValue(`${FORM} input[name=shift_start]`)) === "09:00" && (await pg.inputValue(`${FORM} input[name=shift_end]`)) === "18:00"
    && (await pg.isChecked(`${FORM} input[name=shift_days][value="6"]`)) && !(await pg.isChecked(`${FORM} input[name=shift_days][value="7"]`)) && (await pg.inputValue(`${FORM} input[name=shift_grace]`)) === "10");
  if (SHOTS) await pg.locator(`${FORM} fieldset`).scrollIntoViewIfNeeded().then(() => pg.screenshot({ path: `${SHOTS}/hours-${W}.png` }));

  // 2. the browser itself stops a time before 8:00 am
  await pg.fill(`${FORM} input[name=shift_start]`, "07:00");
  check(`${W} the time box refuses 7:00 am`, await pg.$eval(`${FORM} input[name=shift_start]`, (el) => !el.checkValidity()));
  // 3. and the server refuses it too (limit removed from the box on purpose)
  await pg.$eval(`${FORM} input[name=shift_start]`, (el) => el.removeAttribute("min"));
  q = await save(); r = await row();
  check(`${W} the server refuses 7:00 am and keeps the old hours`, (q.get("error") ?? "").includes("8:00 am to 8:00 pm") && r?.shift_start === "09:00:00", q.get("error") ?? "saved");
  // the reason is written on the page when that address is opened
  await openExact(pg, `${PATH}?error=${encodeURIComponent(q.get("error") ?? "")}`, "p[role=alert]");
  const alertText = (await pg.locator("p[role=alert]").first().textContent()) ?? "";
  check(`${W} the page shows the reason`, alertText.includes("8:00 am to 8:00 pm"), alertText.includes("8:00 am to 8:00 pm") ? "" : alertText);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/refused-${W}.png` });

  // 4. clearing both times = not set
  await open(); await pg.fill(`${FORM} input[name=shift_start]`, ""); await pg.fill(`${FORM} input[name=shift_end]`, "");
  q = await save(); r = await row();
  check(`${W} empty times save as "not set"`, q.has("ok") && r?.shift_start === null && r?.shift_end === null && r?.shift_days === null && r?.shift_grace === 0, q.get("error") ?? JSON.stringify(r));

  await openExact(pg, "/settings", "main h1");
  check(`${W} Settings has no Shifts list any more`, (await pg.locator("form:has(input[name=start_time])").count()) === 0);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/settings-${W}.png`, fullPage: true });
  await signOut();
  await ctx.close();
}
await b.close();
if (blank) console.log(`NOTE  ${blank} of ${saves} saves were stored but the page did not redraw by itself (known older fault, LESSONS L-025; not part of this change)`);
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exitCode = bad ? 1 : 0;
