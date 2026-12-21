// Builder screen test: the rental order upload on Dashboard > Business figures (the back office's Excel file) and the figures made from it
// on the Dashboard and on the Rentals page (owner's request, 10 Dec 2026). Leaders only.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/rental-orders.mjs
// Signs in as TEST-LDR and TEST-FIN (ask the owner before switching them on). It uploads a small made-up Excel file: 4 orders dated
// January 2001 with order IDs that start with 9900 (real ones start with the year), and removes them and its upload log at the end.
// Version 1.0.29 (a full file removes the orders it no longer lists): a made-up file that drops one made-up order must say why nothing
// was removed (real orders are newer, so a 2001 file is never "the newest file"); the list of removed orders is checked on an upload whose
// last step already ran (the database answers a second call with what the first one did), so no real order can ever be in reach.
// The real rows are compared with themselves before and after (standing / sinceThen, LESSONS L-052). CLEAN_TRIAL=1: look-ups only.
import { randomUUID } from "node:crypto";
import { admin, chromium, openExact, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
import { SAMPLE, makeXlsx } from "../tests/rental-sample.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const file = (name, rows) => ({ name, mimeType: XLSX, buffer: Buffer.from(makeXlsx(rows)) });

const ldr = await testAccount("TEST-LDR"), fin = await testAccount("TEST-FIN");
const clean = async () => {
  await must(admin.from("rental_orders_removed").delete().like("order_id", "99000000000000%").select("order_id"));
  await must(admin.from("rental_orders").delete().like("order_id", "99000000000000%").select("order_id"));
  await must(admin.from("rental_uploads").delete().eq("uploaded_by", ldr.id).select("id"));
  // An upload also lists the test kiosks and their usage (version 1.0.12): those lines go too.
  await must(admin.from("kiosk_usage_monthly").delete().like("kiosk_id", "T9%").select("kiosk_id"));
  await must(admin.from("rental_kiosks").delete().like("kiosk_id", "T9%").select("kiosk_id"));
};
const testOrders = () => must(admin.from("rental_orders").select("order_id, user_id, source, ordered_at, duration_seconds, rent_site, rent_sn, payment_amount, state, is_office").like("order_id", "99000000000000%").order("order_id"));
/** Every row of a query, past the 1,000-row page. */
async function all(make) { const out = []; for (let from = 0; ; from += 1000) { const part = await must(make().range(from, from + 999)); out.push(...part); if (part.length < 1000) return out; } }
const perDay = (total, days) => (total / days).toLocaleString("en-US", { maximumFractionDigits: total / days >= 100 ? 0 : 1 });

// What the test makes, counted by its own marks; and the real rows, which must stand unchanged at the end.
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };
const made = async () => ({
  orders: await count(admin.from("rental_orders").select("order_id", { count: "exact", head: true }).like("order_id", "99000000000000%")),
  removed: await count(admin.from("rental_orders_removed").select("order_id", { count: "exact", head: true }).like("order_id", "99000000000000%")),
  uploads: await count(admin.from("rental_uploads").select("id", { count: "exact", head: true }).eq("uploaded_by", ldr.id)),
  kiosks: await count(admin.from("rental_kiosks").select("kiosk_id", { count: "exact", head: true }).like("kiosk_id", "T9%")),
  usage: await count(admin.from("kiosk_usage_monthly").select("kiosk_id", { count: "exact", head: true }).like("kiosk_id", "T9%")),
});
const STOOD = [["rental_orders", "order_id", "updated_at"], ["rental_kiosks", "kiosk_id", "last_day"], ["rental_followups", "order_id", "at"]];
const stand = async () => Object.fromEntries(await Promise.all(STOOD.map(async ([table, key, mark]) => [table, await standing(table, key, mark)])));
const lang = (await must(admin.from("profiles").select("language").eq("id", ldr.id)))[0]?.language ?? "en";
const RENTING = lang === "zh-Hans" ? "租借中" : "Renting";

await clean();
const stood = await stand(), madeBefore = await made();
const realBefore = stood.rental_orders.size;
if (process.env.CLEAN_TRIAL) {
  const moved = Object.entries(await stand()).map(([table, rows]) => [table, sinceThen(stood[table], rows).changed]);
  check("trial: nothing made-up is there, and the look-ups of the before/after check work", Object.values(madeBefore).every((n) => n === 0) && moved.every(([, n]) => n === 0), JSON.stringify([madeBefore, moved]));
  console.log(bad ? `TRIAL FAILED (${bad})` : "TRIAL PASS");
  process.exit(bad ? 1 : 0);
}
// What the latest month in the real orders must show (worked out here from the table itself).
const newest = (await must(admin.from("rental_orders").select("day, month").order("ordered_at", { ascending: false }).limit(1)))[0];
const oldest = (await must(admin.from("rental_orders").select("day").order("ordered_at").limit(1)))[0];
let want = null;
if (newest) {
  const rows = await all(() => admin.from("rental_orders").select("user_id, rent_sn, payment_amount").eq("month", newest.month).eq("is_office", false).order("order_id"));
  const days = Number(newest.day.slice(8)) - (oldest.day.slice(0, 7) === newest.day.slice(0, 7) ? Number(oldest.day.slice(8)) - 1 : 0);
  want = { month: newest.month.slice(0, 7), rentals: rows.length, days, sales: rows.reduce((s, r) => s + Number(r.payment_amount), 0), kiosks: new Set(rows.map((r) => r.rent_sn)).size, customers: new Set(rows.map((r) => r.user_id)).size };
}
console.log(`real orders in the table: ${realBefore}${want ? `, latest month ${want.month}` : ""}`);

const b = await chromium.launch();
try {
  // Not a Leader: the page is hidden.
  {
    const ctx = await b.newContext({ viewport: { width: 360, height: 800 } }); const pg = await ctx.newPage(); const out = await signIn(ctx, pg, fin);
    try {
      await pg.goto((process.env.BASE || "http://localhost:3107") + "/dashboard/rentals", { waitUntil: "commit" });
      await pg.waitForSelector("h1", { timeout: 20000 });
      const h = (await pg.locator("h1").first().textContent())?.trim();
      check("TEST-FIN: the Rentals page is hidden", h === "404", h);
    } finally { await out(); await ctx.close(); }
  }

  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    // The upload box names its upload with crypto.randomUUID(); the test can give it a known name for one upload (the staged step below).
    await ctx.addInitScript(() => { const own = crypto.randomUUID.bind(crypto); crypto.randomUUID = () => window.__uploadId ?? own(); });
    const pg = await ctx.newPage();
    const seen = (sel) => pg.waitForSelector(sel, { timeout: 15000 }).then(() => true, () => false);
    const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    const out = await signIn(ctx, pg, ldr);
    const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const box = "section[data-stage]";
    const stage = (s) => pg.waitForSelector(`${box}[data-stage="${s}"]`, { timeout: 60000 });
    try {
      await clean();
      await openExact(pg, "/dashboard/metrics", "main h1");
      check(`${W} figures page: the rental order upload box is there`, await pg.locator(box).count() === 1);
      check(`${W} figures page: the old small-list upload is gone`, await pg.locator('main input[accept*="csv"]').count() === 0);
      const typed = await pg.locator('main form:not(:has([data-target-input])) input[type="number"]').evaluateAll((els) => els.map((e) => e.name).join(","));
      check(`${W} figures page: four figures are still typed by hand`, typed === "kiosk_locations,slots_sold,proposals_waiting,ad_sales_month", typed);

      // A file that is not Excel, and a file without one of the columns: a clear reason, nothing saved.
      await pg.setInputFiles(`${box} input[type=file]`, { name: "figures.xlsx", mimeType: XLSX, buffer: Buffer.from("month,business,metric,value\n2001-01,icharge,x,1\n") });
      await pg.waitForSelector(`${box} p[role=alert]`, { timeout: 20000 });
      check(`${W} not an Excel file: refused with a reason, nothing to upload`, await pg.locator(`${box}[data-stage="idle"] button`).count() === 0, (await pg.locator(`${box} p[role=alert]`).textContent()).slice(0, 40));
      await pg.setInputFiles(`${box} input[type=file]`, file("missing.xlsx", SAMPLE.map((r) => r.filter((_, i) => i !== 12))));
      await pg.waitForFunction((s) => document.querySelector(`${s} p[role=alert]`)?.textContent.includes("Payment amount"), box, { timeout: 20000 });
      check(`${W} a file without the "Payment amount" column: the column is named`, true);
      check(`${W} nothing was saved by the refused files`, (await testOrders()).length === 0);

      // The made-up file: read in the browser, then saved.
      await pg.setInputFiles(`${box} input[type=file]`, file("TEST rental orders.xlsx", SAMPLE));
      await stage("ready");
      const found = await pg.locator(`${box} p`).filter({ hasText: "TEST rental orders.xlsx" }).textContent();
      check(`${W} the file is read in the browser: 4 orders found`, /\b4\b/.test(found.replace("TEST rental orders.xlsx", "")), found.replace("TEST rental orders.xlsx", "").trim());
      check(`${W} nothing is saved before the Upload button`, (await testOrders()).length === 0);
      await pg.click(`${box} button`);
      await stage("done");
      check(`${W} the page itself shows the saved line`, await pg.locator(`${box} p[role=status]`).isVisible(), (await pg.locator(`${box} p[role=status]`).textContent()).trim());
      let rows = await testOrders();
      check(`${W} 4 orders are in the table`, rows.length === 4, rows.length);
      const [a, , c] = rows;
      check(`${W} first order as in the file (Philippine time kept)`, a.user_id === "UT0001" && a.source === "APP" && a.ordered_at.startsWith("2001-01-05T01:15:00") && a.duration_seconds === 2099 && Number(a.payment_amount) === 58 && a.state === "Completed" && a.rent_sn === "T9000001",
        JSON.stringify(a));
      check(`${W} an order with no source and no kiosk name is kept`, c.source === null && c.rent_site === "" && c.state === "Renting", JSON.stringify([c.source, c.rent_site, c.state]));
      await pg.waitForFunction(() => /TEST rental orders\.xlsx/.test(document.querySelector("[data-rental-state]")?.textContent ?? ""), null, { timeout: 20000 });
      check(`${W} the "last upload" line shows the file without a reload`, true);
      check(`${W} figures page does not scroll sideways`, !(await sideways()));
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/figures-${W}.png`, fullPage: true });

      // A newer file: the unpaid order is now paid, one line cannot be read, the rest has no change.
      const newer = SAMPLE.map((r) => [...r]);
      newer[2][12] = 499; newer[2][13] = " Completed";
      newer.push(["9900000000000009", "UT0009", " APP", "not a date", " 00 Hrs：01 Mins：00 Secs", "TEST Mall", "T9000001", "", null, "P9", "Ana", 29, 29, " Completed", null, null, null, null, null, "PHP"]);
      await pg.setInputFiles(`${box} input[type=file]`, file("TEST newer.xlsx", newer));
      await stage("ready");
      await pg.click(`${box} button`);
      await stage("done");
      rows = await testOrders();
      check(`${W} newer file: the order is brought up to date, not doubled`, rows.length === 4 && rows[1].state === "Completed" && Number(rows[1].payment_amount) === 499, JSON.stringify([rows.length, rows[1].state, rows[1].payment_amount]));
      check(`${W} newer file: the line that cannot be read is named, the rest is kept`, await pg.locator(`${box} [data-bad="1"] li`).count() === 1, (await pg.locator(`${box} [data-bad] li`).first().textContent().catch(() => "none")));
      const log = await must(admin.from("rental_uploads").select("file_name, rows_read, rows_new, rows_updated, rows_bad").eq("uploaded_by", ldr.id).order("started_at"));
      const listed = await must(admin.from("rental_kiosks").select("kiosk_id, name").like("kiosk_id", "T9%").order("kiosk_id"));
      const usage = await must(admin.from("kiosk_usage_monthly").select("kiosk_id, rentals, sales").eq("month", "2001-01-01").order("kiosk_id"));
      check(`${W} the upload lists the kiosks and their month (rentals, paid amount) for the clients' payouts`, listed.map((k) => k.kiosk_id).join() === "T9000001,T9000002,T9000003" && usage.map((u) => `${u.rentals}:${Number(u.sales)}`).join() === "2:58,1:499,1:0",
        JSON.stringify([listed.map((k) => k.kiosk_id), usage.map((u) => `${u.rentals}:${Number(u.sales)}`)]));
      check(`${W} upload log: 4 new, then 1 brought up to date and 1 refused`, log.length === 2 && log[0].rows_new === 4 && log[1].rows_new === 0 && log[1].rows_updated === 1 && log[1].rows_bad === 1, JSON.stringify(log.map((l) => [l.rows_read, l.rows_new, l.rows_updated, l.rows_bad])));
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/figures-bad-${W}.png`, fullPage: true });

      // Version 1.0.29. A file that no longer lists one made-up order (the second): nothing is removed, and the box says why.
      await pg.setInputFiles(`${box} input[type=file]`, file("TEST one dropped.xlsx", SAMPLE.filter((_, i) => i !== 2)));
      await stage("ready");
      await pg.click(`${box} button`);
      await stage("done");
      const kept = await seen(`${box} [data-kept="older_file"]`);
      check(`${W} a file without one order: the box says nothing was removed, and why`, kept, kept ? (await pg.locator(`${box} [data-kept]`).textContent()).trim().slice(0, 90) : "no such line");
      check(`${W} ... and the order is still there`, (await testOrders()).length === 4, (await testOrders()).length);
      check(`${W} ... and the "last upload" line says 1 not removed`, await seen(`[data-rental-state] [data-last-kept="1"]`));
      check(`${W} ... no "removed" list is shown`, await pg.locator(`${box} [data-removed]`).count() === 0);
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/figures-kept-${W}.png`, fullPage: true });

      // The list of removed orders: an upload whose last step already removed one made-up order (staged below). The box sends the file
      // under that upload's name, and the database answers its last step with what the first one did; it can reach no other order.
      const staged = randomUUID();
      await must(admin.from("rental_uploads").insert({ id: staged, file_name: "TEST staged.xlsx", uploaded_by: ldr.id, finished_at: new Date().toISOString(), rows_missing: 1, rows_removed: 1, removal: "done" }).select("id"));
      await must(admin.from("rental_orders_removed").insert({ order_id: "9900000000000098", upload_id: staged, ordered_at: "2001-01-06T02:00:00Z", state: "Renting", order_amount: 29, payment_amount: 0, kept: {} }).select("order_id"));
      await pg.evaluate((id) => { window.__uploadId = id; }, staged);
      await pg.setInputFiles(`${box} input[type=file]`, file("TEST staged.xlsx", SAMPLE));
      await stage("ready");
      await pg.click(`${box} button`);
      await stage("done");
      await pg.evaluate(() => { delete window.__uploadId; });
      const list = await seen(`${box} [data-removed="1"]`);
      const line = list ? (await pg.locator(`${box} [data-removed-line]`).allTextContents()).map((x) => x.trim()) : [];
      check(`${W} removed orders: the box names how many and lists each (day, state in the reader's language, paid)`, list && line.length === 1 && line[0].includes(RENTING) && line[0].includes("₱0") && line[0].includes("2001"), JSON.stringify(line));
      check(`${W} ... and the "last upload" line says 1 removed`, await seen(`[data-rental-state] [data-last-removed="1"]`));
      check(`${W} ... no order was removed by sending the last step again`, (await testOrders()).length === 4, (await testOrders()).length);
      check(`${W} figures page does not scroll sideways with the new lines`, !(await sideways()));
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/figures-removed-${W}.png`, fullPage: true });
      await clean();

      if (want) {
        // The Dashboard's iCharge tiles come from the orders.
        await openExact(pg, "/dashboard", "main h1");
        const fig = async (k) => (await pg.locator(`[data-fig="${k}"]`).first().textContent()).trim();
        check(`${W} Dashboard: rentals a day from the orders`, await fig("rentals-day") === perDay(want.rentals, want.days), `${await fig("rentals-day")} / ${perDay(want.rentals, want.days)}`);
        check(`${W} Dashboard: rental sales a day from the orders`, await fig("sales-day") === `₱${perDay(want.sales, want.days)}`, `${await fig("sales-day")} / ₱${perDay(want.sales, want.days)}`);
        check(`${W} Dashboard: kiosks with rentals`, await fig("kiosks") === want.kiosks.toLocaleString("en-US"), await fig("kiosks"));
        check(`${W} Dashboard: repeat customers is a percentage`, /^\d+%$/.test(await fig("repeat")), await fig("repeat"));
        check(`${W} Dashboard does not scroll sideways`, !(await sideways()));
        if (SHOTS) await pg.screenshot({ path: `${SHOTS}/dashboard-${W}.png`, fullPage: true });
        await pg.click("[data-rental-source] a");
        await pg.waitForFunction(() => location.pathname === "/dashboard/rentals", null, { timeout: 20000 });
        await pg.waitForSelector("[data-month]", { timeout: 20000 });

        // The Rentals page: latest month first, then one month back.
        check(`${W} Rentals: opens on the latest month`, await pg.locator("[data-month]").getAttribute("data-month") === want.month, await pg.locator("[data-month]").getAttribute("data-month"));
        check(`${W} Rentals: rentals of the month`, await fig("rentals") === want.rentals.toLocaleString("en-US"), `${await fig("rentals")} / ${want.rentals}`);
        check(`${W} Rentals: sales of the month`, await fig("sales") === `₱${want.sales.toLocaleString("en-US", { maximumFractionDigits: 0 })}`, await fig("sales"));
        check(`${W} Rentals: customers of the month`, await fig("customers") === want.customers.toLocaleString("en-US"), await fig("customers"));
        check(`${W} Rentals: the story, the chart and the cards are drawn`, await pg.locator("[data-story]").count() === 1 && await pg.locator("[data-chart]").count() === 1 && await pg.locator("main section h2").count() >= 8, await pg.locator("main section h2").count());
        check(`${W} Rentals does not scroll sideways`, !(await sideways()));
        if (SHOTS) await pg.screenshot({ path: `${SHOTS}/rentals-${W}.png`, fullPage: true });
        // The month chip just before the chosen one (version 1.0.12: a year and month filter).
        const before1 = new Date(Date.UTC(Number(want.month.slice(0, 4)), Number(want.month.slice(5)) - 2, 1)).toISOString().slice(0, 7);
        if (before1.slice(0, 4) !== want.month.slice(0, 4)) { await pg.click(`nav[data-period] a[href$="year=${before1.slice(0, 4)}"]`); await pg.waitForSelector(`nav[data-period] [data-year="${before1.slice(0, 4)}"]`, { timeout: 20000 }); }
        const prev = pg.locator(`nav[data-period] a[href$="month=${before1}"]`);
        const href = await prev.getAttribute("href");
        await prev.click();
        await pg.waitForFunction((m) => document.querySelector("[data-month]")?.getAttribute("data-month") === m, href.slice(-7), { timeout: 20000 });
        const before = await all(() => admin.from("rental_orders").select("order_id").eq("month", `${href.slice(-7)}-01`).eq("is_office", false).order("order_id"));
        check(`${W} Rentals: one month back shows that month's rentals`, await fig("rentals") === before.length.toLocaleString("en-US"), `${href.slice(-7)}: ${await fig("rentals")} / ${before.length}`);
        if (SHOTS) await pg.screenshot({ path: `${SHOTS}/rentals-prev-${W}.png`, fullPage: true });
      }
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await clean(); await out(); await ctx.close(); }
  }
} finally { await b.close(); await clean(); }
const madeAfter = await made(), now3 = await stand();
const moved = Object.keys(stood).map((table) => [table, sinceThen(stood[table], now3[table]).changed]).filter(([, n]) => n > 0);
console.log(`real orders before: ${realBefore}, after: ${now3.rental_orders.size}; made-up after: ${JSON.stringify(madeAfter)}`);
if (moved.length) console.log(`RUN AGAIN: real rows changed or went while the test ran (${moved.map(([t, n]) => `${t}: ${n}`).join(", ")}); nobody can tell from here who did it.`);
else check("nothing made-up is left, and no real order, Kiosk or follow-up mark was changed or removed", Object.values(madeAfter).every((n) => n === 0), JSON.stringify(madeAfter));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad || moved.length ? 1 : 0);
