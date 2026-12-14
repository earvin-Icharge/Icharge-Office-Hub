// Builder screen test for version 1.0.17 (owner's request, 14 Dec 2026): on the Dashboard, choosing iCharge or iScreen gives that
// business the whole width of the page; "All business" stays as it was (the two panels side by side on a computer screen).
// On a phone nothing changes: one column, the same parts in the same order.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/dashboard-wide.mjs
// Signs in as TEST-LDR only (ask the owner before switching it on). It taps the business switch, which saves the test account's own
// choice; the choice it had before is put back at the end. It makes no task, issue, notice or other record.
import { admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };
const SWITCH = ["all", "icharge", "iscreen"];   // the order of the switch's buttons
const FIGS = ["rentals-day", "sales-day", "kiosks", "repeat"];

const ldr = await testAccount("TEST-LDR");
const choice = async () => (await must(admin.from("profiles").select("default_business").eq("id", ldr.id).single())).default_business;
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true })),
  issues: await count(admin.from("issues").select("id", { count: "exact", head: true })),
  notices: await count(admin.from("notifications").select("id", { count: "exact", head: true })),
  orders: await count(admin.from("rental_orders").select("order_id", { count: "exact", head: true })),
});
const was = await choice();
const before = await real();
console.log("before:", JSON.stringify(before), "choice:", was);

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    await must(admin.from("profiles").update({ default_business: "all" }).eq("id", ldr.id).select("id"));
    const ctx = await b.newContext({ viewport: { width: W, height: 900 } });
    const pg = await ctx.newPage();
    const signOut = await signIn(ctx, pg, ldr);
    try {
      /** Where a part is on the page (null when it is not there). */
      const box = (sel) => pg.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top + scrollY), b: Math.round(r.bottom + scrollY), w: Math.round(r.width) }; }, sel);
      const figs = () => pg.evaluate((names) => names.map((n) => document.querySelector(`[data-panel="icharge"] [data-fig="${n}"]`)?.textContent ?? "?").join(" | "), FIGS);
      const todo = () => pg.locator('[data-panel="icharge"] [data-action]').count();
      const noSideways = () => pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      /** Tap the switch and wait for the page itself to show the new choice (no reload). */
      const choose = async (k) => { await pg.locator("main [role=group] button[aria-pressed]").nth(SWITCH.indexOf(k)).click(); await pg.waitForSelector(`[data-panels="${k}"]`, { timeout: 20000 }); };
      const shot = async (k) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/wide-${k}-${W}.png`, fullPage: true }); };
      const big = W >= 1024;

      // 1. All business: as it was.
      await openExact(pg, "/dashboard", '[data-panels="all"]');
      const whole = await box("[data-panels]");
      const table = await box("main table");
      let ic = await box('[data-panel="icharge"]'), is = await box('[data-panel="iscreen"]');
      check(`${W} All business: both panels show`, !!ic && !!is);
      if (big) check(`${W} All business: the two panels are side by side, half the width each`, ic.t === is.t && ic.r <= is.l && Math.abs(ic.w - is.w) <= 2 && ic.w < whole.w * 0.55, `${ic.w} + ${is.w} of ${whole.w}`);
      else check(`${W} All business: the two panels are one above the other, each the whole width`, ic.b <= is.t && ic.w === whole.w && is.w === whole.w, `${ic.w}, ${is.w} of ${whole.w}`);
      let story = await box('[data-panel="icharge"] [data-story]'), acts = await box('[data-panel="icharge"] [data-actions]'), tiles = await box('[data-panel="icharge"] [data-part="tiles"]'), rep = await box('[data-panel="icharge"] [data-part="repeat"]');
      check(`${W} All business, iCharge: story, things to do, tiles, repeat customers, one under the other`, !!story && !!acts && story.b <= acts.t && acts.b <= tiles.t && tiles.b <= rep.t, JSON.stringify({ story: story?.t, acts: acts?.t, tiles: tiles.t, rep: rep.t }));
      check(`${W} All business: no sideways scroll`, await noSideways());
      const figsAll = await figs(), todoAll = await todo();
      const phoneOrder = { story: story.t, acts: acts.t, tiles: tiles.t, rep: rep.t };
      await shot("all");

      // 2. iCharge: the whole width.
      await choose("icharge");
      ic = await box('[data-panel="icharge"]'); is = await box('[data-panel="iscreen"]');
      check(`${W} iCharge: the page shows the choice without a reload, and the choice is saved`, !!ic && (await choice()) === "icharge");
      check(`${W} iCharge: the iScreen panel is gone`, is === null);
      check(`${W} iCharge: the panel takes the whole width (as wide as the department table's card below it)`, ic.w === whole.w && ic.l === whole.l, `${ic.w} of ${whole.w}`);
      story = await box('[data-panel="icharge"] [data-story]'); acts = await box('[data-panel="icharge"] [data-actions]'); tiles = await box('[data-panel="icharge"] [data-part="tiles"]'); rep = await box('[data-panel="icharge"] [data-part="repeat"]');
      if (big) {
        check(`${W} iCharge: the story is on the left, "What to do now" on the right, starting at the same height`, story.r <= acts.l && Math.abs(story.t - acts.t) <= 1, JSON.stringify({ story, acts }));
        check(`${W} iCharge: the two columns are the same width`, Math.abs(story.w - acts.w) <= 2, `${story.w} / ${acts.w}`);
        check(`${W} iCharge: the tiles and the repeat-customer bar are under the story, in the left column`, tiles.t >= story.b && tiles.l === story.l && tiles.r <= acts.l && rep.t >= tiles.b && rep.l === story.l && rep.r <= acts.l, JSON.stringify({ tiles, rep }));
        check(`${W} iCharge: no empty gap between the story and the tiles`, tiles.t - story.b <= 16, `${tiles.t - story.b}px`);
        check(`${W} iCharge: both columns stay inside the panel`, story.l >= ic.l && acts.r <= ic.r && Math.max(acts.b, rep.b) <= ic.b);
      } else {
        check(`${W} iCharge on a phone: the same parts in the same order as before`, story.b <= acts.t && acts.b <= tiles.t && tiles.b <= rep.t, JSON.stringify({ story: story.t, acts: acts.t, tiles: tiles.t, rep: rep.t }));
        check(`${W} iCharge on a phone: each part is as wide as the story`, acts.w === story.w && tiles.w === story.w && rep.w === story.w, [story.w, acts.w, tiles.w, rep.w].join(" "));
        check(`${W} iCharge on a phone: the parts start where they did under All business`, story.t === phoneOrder.story && acts.t === phoneOrder.acts && tiles.t === phoneOrder.tiles && rep.t === phoneOrder.rep, `${JSON.stringify(phoneOrder)} / ${JSON.stringify({ story: story.t, acts: acts.t, tiles: tiles.t, rep: rep.t })}`);
      }
      check(`${W} iCharge: the figures are the same as under All business`, (await figs()) === figsAll && !figsAll.includes("?"), `${await figs()} / ${figsAll}`);
      check(`${W} iCharge: the same number of things to do as under All business (${todoAll})`, (await todo()) === todoAll && todoAll >= 1 && todoAll <= 3, await todo());
      check(`${W} iCharge: the filter, the Rentals link and the department table are still there`, await pg.locator('[data-panel="icharge"] nav[data-period]').count() === 1 && await pg.locator('[data-panel="icharge"] [data-rental-source] a').count() === 1 && await pg.locator("main table").count() === 1);
      check(`${W} iCharge: the department table has not moved sideways`, (await box("main table")).l === table.l && (await box("main table")).w === table.w);
      check(`${W} iCharge: no sideways scroll`, await noSideways());
      await shot("icharge");

      // 3. A year picked while iCharge is chosen keeps the wide layout.
      const year = await pg.locator('[data-panel="icharge"] nav[data-period] a[data-year]').getAttribute("data-year");
      await openExact(pg, `/dashboard?year=${year}`, '[data-panels="icharge"] nav[data-period="year"]');
      check(`${W} iCharge, whole year ${year}: still the whole width`, (await box('[data-panel="icharge"]')).w === whole.w && (await pg.locator('[data-panel="icharge"] [data-panel-grid="two"]').count()) === 1);
      await openExact(pg, "/dashboard", '[data-panels="icharge"]');

      // 4. iScreen: the whole width.
      await choose("iscreen");
      ic = await box('[data-panel="icharge"]'); is = await box('[data-panel="iscreen"]');
      check(`${W} iScreen: the page shows the choice without a reload, and the choice is saved`, !!is && (await choice()) === "iscreen");
      check(`${W} iScreen: the iCharge panel is gone`, ic === null);
      check(`${W} iScreen: the panel takes the whole width`, is.w === whole.w && is.l === whole.l, `${is.w} of ${whole.w}`);
      const slots = await box('[data-panel="iscreen"] [data-part="slots"]'), tl = await box('[data-panel="iscreen"] [data-part="tiles"]');
      if (big) check(`${W} iScreen: the slot meter is on the left, the three tiles on the right`, slots.r <= tl.l && Math.abs(slots.t - tl.t) <= 1 && Math.abs(slots.w - tl.w) <= 2 && tl.r <= is.r, JSON.stringify({ slots, tl }));
      else check(`${W} iScreen on a phone: the slot meter above the tiles, same width`, slots.b <= tl.t && slots.w === tl.w, JSON.stringify({ slots, tl }));
      check(`${W} iScreen: 20 slot boxes and 3 tiles`, await pg.locator('[data-panel="iscreen"] [data-part="slots"] [role=img] > span').count() === 20 && await pg.locator('[data-panel="iscreen"] [data-part="tiles"] > div').count() === 3);
      check(`${W} iScreen: no sideways scroll`, await noSideways());
      await shot("iscreen");

      // 5. Back to All business: as at the start.
      await choose("all");
      ic = await box('[data-panel="icharge"]'); is = await box('[data-panel="iscreen"]');
      check(`${W} Back to All business: both panels, the same sizes as at the start`, !!ic && !!is && (big ? ic.r <= is.l && ic.w < whole.w * 0.55 : ic.w === whole.w && ic.b <= is.t) && (await figs()) === figsAll, `${ic?.w}, ${is?.w}`);
    } finally { await signOut(); await ctx.close(); }
  }
} finally {
  await must(admin.from("profiles").update({ default_business: was }).eq("id", ldr.id).select("id"));
  check(`The test account's own choice is back (${was})`, (await choice()) === was);
  const after = await real();
  check("Real data is the same before and after", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  await b.close();
}
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
