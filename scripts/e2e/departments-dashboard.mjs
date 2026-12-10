// Builder screen test (owner's rules, 10 Dec 2026):
//   1. Only Leaders see the Dashboard and the monthly business figures (menu and pages).
//   2. Business Development is two departments (iCharge, iScreen); people of both use the client tracker, others do not.
//   3. The department names are the new ones, and "BD" is spelled in whole.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/departments-dashboard.mjs
// Signs in as TEST- accounts only (ask the owner before switching them on). It reads pages; it saves nothing through the app.
// For check 2 it puts TEST-STF into the iScreen department for the length of the run and puts it back at the end.
import { admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };

const depts = await must(admin.from("departments").select("id, code, name"));
const names = depts.map((d) => d.name);
const iscreen = depts.find((d) => d.code === "bd_iscreen");
if (!iscreen) throw new Error("The iScreen department is missing: apply migration 20261210000041 first.");
const stfRow = await must(admin.from("profiles").select("id, department_id").eq("employee_id", "TEST-STF").single());

/** The heading of a page the person may not open is the framework's "404". */
const heading = async (pg, path) => {
  await pg.goto(new URL(path, pg.url()).href, { waitUntil: "commit" });
  await pg.waitForSelector("h1", { timeout: 20000 });
  return (await pg.locator("h1").first().textContent())?.trim() ?? "";
};
const menuHas = (pg, href) => pg.locator(`nav a[href="${href}"]`).count().then((n) => n > 0);

const b = await chromium.launch();
try {
  await must(admin.from("profiles").update({ department_id: iscreen.id }).eq("id", stfRow.id).select("id"));   // TEST-STF = an iScreen Business Development person, for this run only

  // who            Dashboard?  Clients?
  const ROLES = [
    ["TEST-LDR", true, true],
    ["TEST-MGR", false, false],   // Manager, Head of Business Operations and Administrations
    ["TEST-HR", false, false],    // HR access, now in the combined department
    ["TEST-FIN", false, true],    // Finance reads all clients (unchanged)
    ["TEST-BD", false, true],     // Manager, Head of Business Development – iCharge
    ["TEST-STF", false, true],    // Staff, in Business Development – iScreen for this run
  ];
  for (const [who, dash, clients] of ROLES) {
    const acc = await testAccount(who);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    const pg = await ctx.newPage();
    const signOut = await signIn(ctx, pg, acc);
    try {
      await openExact(pg, "/today", "main h1");
      check(`${who}: Dashboard in the menu = ${dash}`, (await menuHas(pg, "/dashboard")) === dash);
      check(`${who}: Clients in the menu = ${clients}`, (await menuHas(pg, "/clients")) === clients);
      const h1 = await heading(pg, "/dashboard"), h2 = await heading(pg, "/dashboard/metrics");
      check(`${who}: Dashboard page ${dash ? "opens" : "is hidden"}`, (h1 !== "404") === dash, h1);
      check(`${who}: monthly figures page ${dash ? "opens" : "is hidden"}`, (h2 !== "404") === dash, h2);
      const h3 = await heading(pg, "/clients");
      check(`${who}: Clients page ${clients ? "opens" : "is hidden"}`, (h3 !== "404") === clients, h3);
      if (who === "TEST-STF" || who === "TEST-BD") { const h = await heading(pg, "/clients/new"); check(`${who}: can start a new client`, h !== "404", h); }
      if (who === "TEST-HR") { const h = await heading(pg, "/clients/new"); check(`${who}: cannot start a new client`, h === "404", h); }
      if (who === "TEST-LDR") {
        // The new department names show where departments are listed, and the old ones are gone.
        await openExact(pg, "/settings", "main h1");
        const text = await pg.evaluate(() => document.querySelector("main").innerText + [...document.querySelectorAll("main input, main textarea")].map((i) => i.value).join("\n"));
        for (const n of ["Business Operations and Administrations", "Business Development – iCharge", "Business Development – iScreen"]) check(`Settings lists "${n}"`, text.includes(n) && names.includes(n));
        for (const n of ["Admin / HR", "Operations\n"]) check(`Settings no longer lists "${n.trim()}" as a department`, !names.includes(n.trim()));
        // "BD" spelled in whole on the pages that used the short form.
        for (const path of ["/clients", "/clients/payouts", "/clients/new", "/settings", "/dashboard"]) {
          await openExact(pg, path, "main h1");
          // The test account's own name ("Test BD") is a person's name, not app wording.
          const t = (await pg.evaluate(() => document.querySelector("main").innerText)).replaceAll("Test BD", "");
          check(`${path}: no "BD" short form`, !/(^|[^A-Za-z-])BD([^A-Za-z-]|$)/.test(t), (t.match(/.{0,20}(^|[^A-Za-z-])BD([^A-Za-z-]|$).{0,20}/) ?? [""])[0].trim());
        }
        if (SHOTS) for (const W of [360, 1280]) {
          await pg.setViewportSize({ width: W, height: 800 });
          for (const [n, path] of [["dashboard", "/dashboard"], ["figures", "/dashboard/metrics"], ["payouts", "/clients/payouts"], ["settings", "/settings"], ["access", "/settings/access"]]) {
            await openExact(pg, path, "main h1");
            await pg.screenshot({ path: `${SHOTS}/${n}-${W}.png`, fullPage: true });
          }
        }
      }
    } finally { await signOut(); await ctx.close(); }
  }
} finally {
  await must(admin.from("profiles").update({ department_id: stfRow.department_id }).eq("id", stfRow.id).select("id"));
  const back = await must(admin.from("profiles").select("department_id").eq("id", stfRow.id).single());
  check("TEST-STF is back in its own department", back.department_id === stfRow.department_id);
  await b.close();
}
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
