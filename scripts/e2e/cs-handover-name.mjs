// Builder screen test: the customer service hand-over names the department in full ("Send to Ops" is gone, owner's request 10 Dec 2026),
// with the name from Settings, and the long label fits a 360 px phone.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/cs-handover-name.mjs
// Signs in as TEST-CS (ask the owner before switching it on). It adds two test cases owned by TEST-CS with their own numbers
// (-1 and -2, so no real case number is used up, LESSONS L-037) and removes them at the end. It saves nothing through the app.
import { readFileSync } from "fs";
import { admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };

// Both languages take the name from the same place.
for (const lang of ["en", "zh-Hans"]) {
  const m = JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url))).cs;
  const texts = [m.status.sent_to_ops, m.ops, m.sendOps, m.ok.ops];
  check(`${lang}: the four hand-over texts take the department's name`, texts.every((x) => x.includes("{dept}")), texts.join(" | "));
  check(`${lang}: no short form left in the texts`, !/\bOps\b/.test(JSON.stringify(m)) && !JSON.stringify(m).includes("运营"));
}

const cs = await testAccount("TEST-CS");
const dept = (await must(admin.from("departments").select("name").eq("code", "ops").single())).name;
const REFS = [-1, -2];
const clean = () => must(admin.from("cs_cases").delete().in("ref", REFS).select("id"));
await clean();
const [sent, open] = await must(admin.from("cs_cases").insert([
  { ref: -1, channel: "hotline", customer_name: "TEST customer", kiosk_id: "TEST-K1", type_code: "kiosk_problem", owner_id: cs.id, status: "sent_to_ops" },
  { ref: -2, channel: "hotline", customer_name: "TEST customer", kiosk_id: "TEST-K2", type_code: "kiosk_problem", owner_id: cs.id, status: "open" },
]).select("id, ref").order("ref", { ascending: false }));

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const signOut = await signIn(ctx, pg, cs);
    try {
      /** Text of main, whether the page scrolls sideways, and whether the element with the name stays inside the screen. */
      const look = (sel) => pg.evaluate(([s, name]) => {
        const el = [...document.querySelectorAll(s)].find((e) => e.textContent.includes(name));
        const r = el?.getBoundingClientRect();
        return { main: document.querySelector("main").innerText, sideways: document.documentElement.scrollWidth > window.innerWidth + 1, found: !!el, text: el?.textContent.trim() ?? "", inside: !!r && r.left >= 0 && r.right <= window.innerWidth + 1 };
      }, [sel, dept]);
      const noShort = (v, where) => check(`${W} ${where}: no "Ops" short form`, !/\bOps\b/.test(v.main.replaceAll(dept, "")), (v.main.match(/.{0,25}\bOps\b.{0,25}/) ?? [""])[0]);

      await openExact(pg, "/cs?tab=all", "main h1");
      let v = await look(W >= 1180 ? "[data-cs-table] td span" : "[data-cs-cards] li span");   // since 1.0.18: a table on computer screens, cards on phones
      check(`${W} case list: the status shows "${dept}"`, v.found && v.inside, v.text);
      check(`${W} case list: the page does not scroll sideways`, !v.sideways);
      noShort(v, "case list");
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/cs-list-${W}.png`, fullPage: true });

      await openExact(pg, `/cs/${sent.id}`, "main h1");
      v = await look("main span");
      check(`${W} handed-over case: the status shows "${dept}"`, v.found && v.inside, v.text);
      check(`${W} handed-over case: the page does not scroll sideways`, !v.sideways);
      noShort(v, "handed-over case");
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/cs-sent-${W}.png`, fullPage: true });

      await openExact(pg, `/cs/${open.id}`, "main h1");
      v = await look("main form button");
      check(`${W} open case: the hand-over button shows "${dept}"`, v.found && v.inside, v.text);
      check(`${W} open case: the page does not scroll sideways`, !v.sideways);
      noShort(v, "open case");
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/cs-open-${W}.png`, fullPage: true });
    } finally { await signOut(); await ctx.close(); }
  }
} finally {
  await clean();
  check("the two test cases are removed", (await must(admin.from("cs_cases").select("id").in("ref", REFS))).length === 0);
  await b.close();
}
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
