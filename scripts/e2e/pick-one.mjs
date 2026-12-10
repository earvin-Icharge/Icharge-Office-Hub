// Builder screen test: the choice field for long names (src/components/PickOne.tsx) shows the whole department name on a phone,
// saves the choice, and works as a list filter (LESSONS L-010, L-035).
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/pick-one.mjs
// Signs in as TEST-HR and changes only TEST-STF's department, then puts it back (ask the owner before switching test accounts on).
import { admin, chromium, clickAndWaitResult, openExact, redrawn, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const hr = await testAccount("TEST-HR"), stf = await testAccount("TEST-STF");
const depts = await must(admin.from("departments").select("id, code, name"));
const before = (await must(admin.from("profiles").select("department_id").eq("id", stf.id).single())).department_id;
const own = depts.find((d) => d.id === before), other = depts.find((d) => d.code === "bd_iscreen");
const deptOf = async () => (await must(admin.from("profiles").select("department_id").eq("id", stf.id).single())).department_id;
const FORM = "form:has(input[name=shift_start])";
const PICK = `${FORM} button[aria-haspopup=listbox]`;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const pg = await ctx.newPage();
const signOut = await signIn(ctx, pg, hr);
try {
  const choose = async (dept) => {
    await pg.click(PICK);
    await pg.locator(`${FORM} [role=option]`, { hasText: dept.name }).click();
    const shown = await pg.locator(PICK).evaluate((el) => ({ text: el.innerText.trim(), cut: el.scrollWidth > el.clientWidth + 1 }));
    check(`the field shows the whole name "${dept.name}"`, shown.text.includes(dept.name) && !shown.cut, shown.text);
    const q = await clickAndWaitResult(pg, `${FORM} button:not([type=button])`);
    check("save answered ok", q.has("ok"), q.toString());
    check("the page shows the saved line without a reload", await redrawn(pg));
    check(`the database has the department "${dept.name}"`, (await deptOf()) === dept.id);
  };
  await openExact(pg, `/hr/employees/${stf.id}`, "main h1");
  await pg.locator(FORM).scrollIntoViewIfNeeded();
  await pg.click(PICK);
  const n = await pg.locator(`${FORM} [role=option]`).count();
  check("the list shows every department and the empty line", n === depts.length + 1, `${n} of ${depts.length + 1}`);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/pick-one-open-360.png`, fullPage: true });
  await pg.click(PICK);
  await choose(other);
  await openExact(pg, `/hr/employees/${stf.id}`, "main h1");
  await choose(own);

  // As a filter on the employee list: choose, press the form's button, and the address carries the department.
  await openExact(pg, "/hr/employees", "main h1");
  const F = "form:has(input[name=q])";
  await pg.click(`${F} button[aria-haspopup=listbox]`);
  await pg.locator(`${F} [role=option]`, { hasText: other.name }).click();
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/pick-one-filter-360.png` });
  await pg.click(`${F} button:not([type=button])`);
  await pg.waitForFunction((id) => new URL(location.href).searchParams.get("dept") === id, other.id, { timeout: 15000 }).then(() => check("the list filter sends the chosen department", true), () => check("the list filter sends the chosen department", false, pg.url()));
} finally {
  if ((await deptOf()) !== before) await must(admin.from("profiles").update({ department_id: before }).eq("id", stf.id).select("id"));
  check("TEST-STF is back in its own department", (await deptOf()) === before);
  await signOut();
  await b.close();
}
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
