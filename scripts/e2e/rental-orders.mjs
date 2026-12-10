// Builder screen test: the rental order upload on Dashboard > Business figures (the back office's Excel file) and the figures made from it
// on the Dashboard and on the Rentals page (owner's request, 10 Dec 2026). Leaders only.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/rental-orders.mjs
// Signs in as TEST-LDR and TEST-FIN (ask the owner before switching them on). It uploads a small made-up Excel file: 4 orders dated
// January 2001 with order IDs that start with 9900 (real ones start with the year), and removes them and its upload log at the end.
import { admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
import { SAMPLE, makeXlsx } from "../tests/rental-sample.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const file = (name, rows) => ({ name, mimeType: XLSX, buffer: Buffer.from(makeXlsx(rows)) });

const ldr = await testAccount("TEST-LDR"), fin = await testAccount("TEST-FIN");
const clean = async () => {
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

await clean();
const realBefore = (await admin.from("rental_orders").select("order_id", { count: "exact", head: true })).count;
const kiosksBefore = (await admin.from("rental_kiosks").select("kiosk_id", { count: "exact", head: true })).count;
const usageBefore = (await admin.from("kiosk_usage_monthly").select("kiosk_id", { count: "exact", head: true })).count;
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
    const pg = await ctx.newPage();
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
const realAfter = (await admin.from("rental_orders").select("order_id", { count: "exact", head: true })).count;
check("the real orders are untouched (same count before and after)", realAfter === realBefore, `${realBefore} / ${realAfter}`);
const kiosksAfter = (await admin.from("rental_kiosks").select("kiosk_id", { count: "exact", head: true })).count;
const usageAfter = (await admin.from("kiosk_usage_monthly").select("kiosk_id", { count: "exact", head: true })).count;
check("the kiosk list and the usage lines are as before", kiosksAfter === kiosksBefore && usageAfter === usageBefore, `${kiosksBefore}/${kiosksAfter} · ${usageBefore}/${usageAfter}`);
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
