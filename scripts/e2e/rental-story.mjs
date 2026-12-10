// Builder screen test for version 1.0.12 (owner's request, 10 Dec 2026): the story and "What to do now" on the Dashboard and the Rentals page,
// the year and month filter, the green colours, the list of orders waiting for payment (mark, download), the month's targets,
// the kiosks gone quiet (send to the department), and the kiosk picker on a client. Leaders only for everything on the Dashboard.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/rental-story.mjs
// Signs in as TEST-LDR, TEST-FIN and TEST-BD (ask the owner before switching them on).
// Its made-up data: 4 orders of January 2001 (order IDs start with 9900, kiosks T9000001 and T9000002), a target for January 2001 and
// one client named "TEST story client". All of it is removed at the end. No issue is ever sent: the send button is tried with a kiosk
// that is not on the list, so nothing reaches a real department and no issue number is used (LESSONS L-037).
import { BASE, admin, chromium, clickAndWaitResult, openExact, redrawn, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };
async function all(make) { const out = []; for (let from = 0; ; from += 1000) { const part = await must(make().range(from, from + 999)); out.push(...part); if (part.length < 1000) return out; } }
const num = (n) => Number(n).toLocaleString("en-US");
const peso = (n) => `₱${Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const perDay = (total, days) => (total / days).toLocaleString("en-US", { maximumFractionDigits: total / days >= 100 ? 0 : 1 });
const GREENS = ["rgb(197, 232, 138)", "rgb(166, 220, 75)", "rgb(143, 210, 32)", "rgb(95, 165, 14)", "rgb(47, 107, 10)"];
const TEST_CLIENT = "TEST story client";
const order = (n, user, sn, site, at, amount, paid, state) => ({ order_id: `990000000000001${n}`, user_id: user, source: "APP", ordered_at: at, duration_seconds: 600, rent_site: site, rent_sn: sn,
  order_amount: amount, payment_amount: paid, state, currency: "PHP" });
const ORDERS = [
  order(1, "UT0001", "T9000001", "TEST Mall", "2001-01-05T09:15:00+08:00", 58, 58, "Completed"),
  order(2, "UT0002", "T9000002", "TEST Clinic", "2001-01-06T10:00:00+08:00", 499, 0, "Pending payment"),
  order(3, "UT0001", "T9000001", "TEST Mall", "2001-01-07T11:00:00+08:00", 42, 42, "Completed"),
  order(4, "UT0003", "T9000001", "TEST Mall", "2001-01-08T12:00:00+08:00", 150, 0, "Pending payment"),
];
const UNPAID = ORDERS[1].order_id;

const ldr = await testAccount("TEST-LDR"), fin = await testAccount("TEST-FIN"), bd = await testAccount("TEST-BD");
const clean = async () => {
  const clients = await must(admin.from("clients").select("id").like("name", `${TEST_CLIENT}%`).eq("created_by", ldr.id));
  for (const c of clients) { await must(admin.from("client_kiosks").delete().eq("client_id", c.id).select("kiosk_id")); await must(admin.from("clients").delete().eq("id", c.id).select("id")); }
  await must(admin.from("rental_targets").delete().eq("month", "2001-01-01").select("month"));
  await must(admin.from("rental_orders").delete().like("order_id", "99000000000000%").select("order_id"));          // their follow-up marks go with them
  await must(admin.from("kiosk_usage_monthly").delete().like("kiosk_id", "T9%").select("kiosk_id"));
  await must(admin.from("rental_kiosks").delete().like("kiosk_id", "T9%").select("kiosk_id"));
};
const real = async () => ({
  orders: await count(admin.from("rental_orders").select("order_id", { count: "exact", head: true })),
  issues: await count(admin.from("issues").select("id", { count: "exact", head: true })),
  marks: await count(admin.from("rental_followups").select("order_id", { count: "exact", head: true })),
  targets: await count(admin.from("rental_targets").select("month", { count: "exact", head: true })),
  clients: await count(admin.from("clients").select("id", { count: "exact", head: true })),
  kiosks: await count(admin.from("rental_kiosks").select("kiosk_id", { count: "exact", head: true })),
  usage: await count(admin.from("kiosk_usage_monthly").select("kiosk_id", { count: "exact", head: true })),
});

await clean();
const before = await real();
console.log("before:", JSON.stringify(before));

// What the real orders must show, worked out here from the table itself (not by the app's own figures rule).
const newest = (await must(admin.from("rental_orders").select("day").order("ordered_at", { ascending: false }).limit(1)))[0].day;
const oldest = (await must(admin.from("rental_orders").select("day").order("ordered_at").limit(1)))[0].day;
const year = newest.slice(0, 4);
const inYear = await all(() => admin.from("rental_orders").select("user_id, rent_sn, payment_amount, month").gte("day", `${year}-01-01`).lte("day", `${year}-12-31`).eq("is_office", false).order("order_id"));
const dayNo = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000);
const yearDays = dayNo(newest) - dayNo(oldest > `${year}-01-01` ? oldest : `${year}-01-01`) + 1;
const yearSales = inYear.reduce((s, r) => s + Number(r.payment_amount), 0);
const yearMonths = new Set(inYear.map((r) => r.month)).size;
const pending = await all(() => admin.from("rental_orders").select("order_id, order_amount, day").ilike("state", "pending payment").eq("is_office", false).order("order_id"));
const cut = new Date(Date.parse(`${newest}T00:00:00Z`) - 90 * 86400000).toISOString().slice(0, 10);
const cut30 = new Date(Date.parse(`${newest}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
const recent = await all(() => admin.from("rental_orders").select("rent_sn, day").gt("day", cut).eq("is_office", false).order("order_id"));
const lastOf = new Map(); for (const r of recent) if (!lastOf.has(r.rent_sn) || lastOf.get(r.rent_sn) < r.day) lastOf.set(r.rent_sn, r.day);
const quiet = [...lastOf].filter(([, d]) => d <= cut30).length;
console.log(`real orders: ${before.orders}, newest ${newest}, ${year}: ${inYear.length} rentals in ${yearDays} days, waiting for payment ${pending.length}, quiet kiosks ${quiet}`);

// The made-up orders, put in the way the builder's loader does, and the kiosk list brought up to date.
await must(admin.from("rental_orders").insert(ORDERS).select("order_id"));
{ const { error } = await admin.rpc("rental_usage_refresh", { p_months: ["2001-01-01"] }); if (error) throw error; }
const unpaidAll = pending.length + 2, unpaidAmount = pending.reduce((s, r) => s + Number(r.order_amount), 0) + 649;

const b = await chromium.launch();
try {
  // Not Leaders: every Dashboard page of the rentals is hidden and the download is refused. Finance still sees the kiosk usage.
  for (const [who, acc] of [["TEST-FIN", fin], ["TEST-BD", bd]]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 800 } }); const pg = await ctx.newPage(); const out = await signIn(ctx, pg, acc);
    try {
      for (const path of ["/dashboard", "/dashboard/rentals", "/dashboard/rentals/unpaid", "/dashboard/metrics"]) {
        await pg.goto(BASE + path, { waitUntil: "commit" }); await pg.waitForSelector("h1", { timeout: 20000 });
        const h = (await pg.locator("h1").first().textContent())?.trim();
        check(`${who}: ${path} is hidden`, h === "404", h);
      }
      const dl = await pg.evaluate(async () => { const r = await fetch("/api/export/unpaid"); return [r.status, (await r.text()).length]; });
      check(`${who}: the download of orders waiting for payment is refused`, dl[0] === 403 && dl[1] < 40, dl.join(" / "));
      const got = await pg.evaluate(async () => { const r = await fetch("/dashboard/rentals/unpaid"); return (await r.text()).includes("9900000000000012"); });
      check(`${who}: no order of the list is in the hidden page`, got === false);
      if (who === "TEST-FIN") {
        await openExact(pg, "/clients/usage", "main h1");
        const text = await pg.locator("main").textContent();
        check(`${who}: kiosk usage opens and shows months filled from the orders`, !/404/.test(await pg.locator("main h1").textContent()) && /\d{1,3}(,\d{3})+/.test(text));
        if (SHOTS) await pg.screenshot({ path: `${SHOTS}/usage-fin-360.png`, fullPage: true });
      } else {
        await openExact(pg, "/clients/new", "[data-kiosk-picker]");
        await pg.fill("[data-kiosk-find]", "t90000");
        await pg.waitForSelector("[data-kiosk-hits] button", { timeout: 10000 });
        check(`${who}: the kiosk picker on a new client finds kiosks from the orders`, await pg.locator("[data-kiosk-hits] button").count() >= 2, await pg.locator("[data-kiosk-hits] button").count());
      }
    } finally { await out(); await ctx.close(); }
  }

  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    const out = await signIn(ctx, pg, ldr);
    const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const text = async (sel) => ((await pg.locator(sel).first().textContent()) ?? "").trim();
    const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png`, fullPage: true }); };
    try {
      // ── Dashboard: the story, three things to do, the filter ──
      await openExact(pg, "/dashboard", "main h1");
      check(`${W} Dashboard: the story is there with a verdict`, await pg.locator("[data-story]").count() === 1 && await pg.locator("[data-story] [data-trend]").count() === 1, await pg.locator("[data-story] [data-trend]").getAttribute("data-trend").catch(() => "none"));
      const acts = await pg.locator("[data-actions] [data-action]").evaluateAll((els) => els.map((e) => e.getAttribute("data-action")));
      check(`${W} Dashboard: at most three things to do, the money waiting first`, acts.length >= 1 && acts.length <= 3 && acts[0] === "unpaid", acts.join(","));
      check(`${W} Dashboard: opens on the latest month`, await pg.locator("nav[data-period] [data-month]").getAttribute("data-month") === newest.slice(0, 7));
      check(`${W} Dashboard does not scroll sideways`, !(await sideways()));
      await shot("story-dashboard");
      await pg.click(`nav[data-period] a[href="/dashboard?year=${year}"]`);
      await pg.waitForSelector('nav[data-period="year"]', { timeout: 20000 });
      check(`${W} Dashboard, whole year: rentals a day of ${year}`, await text('[data-fig="rentals-day"]') === perDay(inYear.length, yearDays), `${await text('[data-fig="rentals-day"]')} / ${perDay(inYear.length, yearDays)}`);
      check(`${W} Dashboard, whole year: sales a day of ${year}`, await text('[data-fig="sales-day"]') === `₱${perDay(yearSales, yearDays)}`, `${await text('[data-fig="sales-day"]')} / ₱${perDay(yearSales, yearDays)}`);
      check(`${W} Dashboard, whole year: kiosks with rentals`, await text('[data-fig="kiosks"]') === num(new Set(inYear.map((r) => r.rent_sn)).size), await text('[data-fig="kiosks"]'));
      await shot("story-dashboard-year");

      // ── Rentals page ──
      await pg.click("[data-rental-source] a");
      await pg.waitForFunction(() => location.pathname === "/dashboard/rentals", null, { timeout: 20000 });
      await pg.waitForSelector('nav[data-period="year"]', { timeout: 20000 });
      check(`${W} Rentals: the link from the Dashboard keeps the year`, new URL(pg.url()).search === `?year=${year}`, new URL(pg.url()).search);
      check(`${W} Rentals, whole year: rentals`, await text('[data-fig="rentals"]') === num(inYear.length), `${await text('[data-fig="rentals"]')} / ${num(inYear.length)}`);
      check(`${W} Rentals, whole year: sales`, await text('[data-fig="sales"]') === peso(yearSales), `${await text('[data-fig="sales"]')} / ${peso(yearSales)}`);
      check(`${W} Rentals, whole year: customers`, await text('[data-fig="customers"]') === num(new Set(inYear.map((r) => r.user_id)).size), await text('[data-fig="customers"]'));
      check(`${W} Rentals, whole year: one bar a month`, await pg.locator("[data-chart] [role=img] > div").count() === yearMonths, `${await pg.locator("[data-chart] [role=img] > div").count()} / ${yearMonths}`);
      check(`${W} Rentals, whole year does not scroll sideways`, !(await sideways()));
      await shot("story-rentals-year");

      await openExact(pg, "/dashboard/rentals", "main h1");
      check(`${W} Rentals: story, things to do, four tiles, one chart`, await pg.locator("[data-story]").count() === 1 && await pg.locator("[data-actions] [data-action]").count() >= 2 && await pg.locator("[data-tiles] [data-fig]").count() === 4 && await pg.locator("[data-chart]").count() === 1,
        (await pg.locator("[data-actions] [data-action]").evaluateAll((els) => els.map((e) => e.getAttribute("data-action")))).join(","));
      const bars = pg.locator("[data-chart] [role=img] > div");
      check(`${W} Rentals: one bar a day of the month so far`, await bars.count() === Number(newest.slice(8)), await bars.count());
      await bars.nth(0).click(); const r0 = await text("[data-chart] [data-readout]");
      await bars.nth(1).click(); const r1 = await text("[data-chart] [data-readout]");
      check(`${W} Rentals: tapping a bar reads it out`, r0 !== "" && r1 !== "" && r0 !== r1, `${r0} | ${r1}`);
      const colours = await pg.locator("[data-chart] [role=img] > div > div, [data-top-kiosks] [aria-hidden] > span, [data-when] [role=img] > div > div").evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).backgroundColor))]);
      check(`${W} Rentals: every bar is one of the five iCharge greens`, colours.length >= 2 && colours.every((c) => GREENS.includes(c)), colours.join(" "));
      const dark = await pg.locator("main section, main [data-tiles] > div").evaluateAll((els) => els.filter((e) => { const m = getComputedStyle(e).backgroundColor.match(/\d+/g).map(Number); return m.length === 3 && m[0] + m[1] + m[2] < 300; }).length);
      check(`${W} Rentals: no dark card or tile`, dark === 0, dark);
      check(`${W} Rentals: "More figures" is closed until it is opened`, await pg.locator("details[data-more]").evaluate((d) => !d.open) && !(await pg.locator("[data-staff]").isVisible()));

      // Kiosks gone quiet: the number from the orders, a Send button each, and the send answers with a reason for a kiosk that is not on the list.
      check(`${W} Rentals: kiosks gone quiet, counted from the orders`, Number(await pg.locator("[data-quiet]").getAttribute("data-quiet")) === quiet && await pg.locator("[data-quiet-sn]").count() === quiet, `${await pg.locator("[data-quiet]").getAttribute("data-quiet")} / ${quiet}`);
      check(`${W} Rentals: five quiet kiosks are open, the fold names the right number of others`, quiet <= 5 || (await text("#quiet details summary")).includes(String(quiet - 5)), await text("#quiet details summary").catch(() => "no fold"));
      check(`${W} Rentals: four things to do are open, the rest is one tap away`, await pg.locator("[data-actions] > ul > [data-action]").count() <= 4 && await pg.locator("[data-actions-more] [data-action]").count() === await pg.locator("[data-actions] [data-action]").count() - await pg.locator("[data-actions] > ul > [data-action]").count());
      const sendForms = pg.locator("[data-quiet-sn] form");
      check(`${W} Rentals: every quiet kiosk without an open issue has a Send button`, await sendForms.count() >= 1 && await pg.locator("[data-quiet] > form button").count() === 1, await sendForms.count());
      await sendForms.first().locator('input[name="sn"]').evaluate((el) => { el.value = "T-NOT-ON-THE-LIST"; });
      const sent = await clickAndWaitResult(pg, "[data-quiet-sn] form button >> nth=0");
      check(`${W} Rentals: sending a kiosk that is not on the list is refused with the reason`, sent.get("error") === "This kiosk is not on the quiet list any more." && !sent.get("sent"), sent.toString());
      check(`${W} Rentals: the page itself shows the reason`, await redrawn(pg) && await pg.locator("#quiet p[role=alert]").isVisible());
      check(`${W} Rentals: no issue was made`, (await real()).issues === before.issues);
      check(`${W} Rentals does not scroll sideways`, !(await sideways()));
      await shot("story-rentals");
      await pg.click("details[data-more] > summary");
      await pg.waitForSelector("[data-staff]", { state: "visible", timeout: 10000 });
      check(`${W} Rentals: "More figures" opens with the staff table`, await pg.locator('[data-more] [data-fig="office"]').isVisible());
      check(`${W} Rentals with "More figures" open does not scroll sideways`, !(await sideways()));
      await shot("story-rentals-more");

      // ── Targets: saved on Business figures, shown as pace in the story of that month ──
      await must(admin.from("rental_targets").delete().eq("month", "2001-01-01").select("month"));
      await openExact(pg, "/dashboard/metrics?month=2001-01", "[data-target-input]");
      await pg.fill('[data-target-input="rentals"]', "8"); await pg.fill('[data-target-input="sales"]', "200");
      const saved = await clickAndWaitResult(pg, 'form:has([data-target-input]) button');
      check(`${W} targets: saved`, saved.get("ok") === "1" && await redrawn(pg), saved.toString());
      const tgt = (await must(admin.from("rental_targets").select("rentals, sales, set_by").eq("month", "2001-01-01")))[0];
      check(`${W} targets: in the table as typed`, tgt?.rentals === 8 && Number(tgt?.sales) === 200 && tgt?.set_by === ldr.id, JSON.stringify(tgt));
      await pg.fill('[data-target-input="rentals"]', "0");
      await pg.locator('[data-target-input="rentals"]').evaluate((el) => el.removeAttribute("min"));
      const refused = await clickAndWaitResult(pg, 'form:has([data-target-input]) button');
      check(`${W} targets: 0 is refused with the reason`, refused.get("error") === "A target is a number above 0.", refused.toString());
      await shot("story-targets");

      await openExact(pg, "/dashboard/rentals?month=2001-01", "[data-story]");
      check(`${W} January 2001 (made-up): 4 rentals, ₱100, 3 customers, 2 kiosks`, await text('[data-fig="rentals"]') === "4" && await text('[data-fig="sales"]') === "₱100" && await text('[data-fig="customers"]') === "3" && await text('[data-fig="kiosks"]') === "2",
        [await text('[data-fig="rentals"]'), await text('[data-fig="sales"]'), await text('[data-fig="customers"]'), await text('[data-fig="kiosks"]')].join(" "));
      check(`${W} January 2001: the story shows both targets at 50%`, await text('[data-targets] [data-target="rentals"]') === "50%" && await text('[data-targets] [data-target="sales"]') === "50%", `${await text('[data-targets] [data-target="rentals"]').catch(() => "none")}`);
      check(`${W} January 2001: nothing earlier to compare with, said in words`, await pg.locator("[data-movers] ul").count() === 0 && await pg.locator("[data-story] [data-trend]").count() === 0);
      await shot("story-rentals-2001");

      // ── The kiosk picker on a client, and the sales by client ──
      await openExact(pg, "/clients/new", "[data-kiosk-picker]");
      await pg.fill('form input[name="name"]', `${TEST_CLIENT} ${W}`);
      await pg.fill("[data-kiosk-find]", "test mall");
      await pg.waitForSelector("[data-kiosk-hits] button", { timeout: 10000 });
      check(`${W} kiosk picker: finds a kiosk by part of its name`, /T9000001/.test(await text("[data-kiosk-hits] button")), await text("[data-kiosk-hits] button"));
      await pg.click("[data-kiosk-hits] button >> nth=0");
      await pg.fill("[data-kiosk-find]", "zztest9");
      await pg.click("[data-kiosk-hits] li:last-child button");
      check(`${W} kiosk picker: a kiosk that is not in the orders can be added as typed`, await pg.locator("[data-kiosk-count]").getAttribute("data-kiosk-count") === "2" && await pg.locator('input[name="kiosks"]').inputValue() === "T9000001\nZZTEST9", JSON.stringify(await pg.locator('input[name="kiosks"]').inputValue()));
      check(`${W} kiosk picker does not scroll sideways`, !(await sideways()));
      await shot("story-kiosk-picker");
      await pg.click("[data-kiosk-picker] ul li:last-child button[aria-label]");
      check(`${W} kiosk picker: × takes a kiosk off`, await pg.locator("[data-kiosk-count]").getAttribute("data-kiosk-count") === "1");
      const made = await clickAndWaitResult(pg, "main form:has([data-kiosk-picker]) > button");
      check(`${W} client saved with its kiosk`, made.get("ok") === "created", made.toString());
      const client = (await must(admin.from("clients").select("id, client_kiosks(kiosk_id)").eq("name", `${TEST_CLIENT} ${W}`)))[0];
      check(`${W} client: the kiosk is linked in the table`, client?.client_kiosks.length === 1 && client.client_kiosks[0].kiosk_id === "T9000001", JSON.stringify(client?.client_kiosks));
      await openExact(pg, `/clients/${client.id}`, "main h1");
      check(`${W} client page: the kiosk shows with its name`, /TEST Mall/.test(await pg.locator("main").textContent()));
      await openExact(pg, "/dashboard/rentals?month=2001-01", "[data-clients]");
      const byClient = await text("[data-clients]");
      check(`${W} January 2001: sales by client (₱100 from 3 rentals), 1 kiosk not linked`, byClient.includes(`${TEST_CLIENT} ${W}`) && byClient.includes("₱100") && /1 kiosk, ₱0/.test(byClient), byClient.slice(0, 200));
      await must(admin.from("client_kiosks").delete().eq("client_id", client.id).select("kiosk_id")); await must(admin.from("clients").delete().eq("id", client.id).select("id"));

      // ── Orders waiting for payment ──
      await openExact(pg, "/dashboard/rentals/unpaid", "[data-unpaid-ages]");
      check(`${W} unpaid: all orders and their amount, counted from the orders`, (await text('[data-age="all"]')).startsWith(peso(unpaidAmount)) && (await text("[data-unpaid-shown]")).startsWith(`${num(unpaidAll)} orders`), `${await text('[data-age="all"]')} / ${peso(unpaidAmount)} · ${num(unpaidAll)}`);
      check(`${W} unpaid: 50 orders a page, newest first`, await pg.locator("[data-order]").count() === Math.min(50, unpaidAll));
      check(`${W} unpaid does not scroll sideways`, !(await sideways()));
      await shot("story-unpaid");
      const lastPage = Math.ceil(unpaidAll / 50);
      await openExact(pg, `/dashboard/rentals/unpaid?page=${lastPage}`, `[data-order="${UNPAID}"]`);
      check(`${W} unpaid: the oldest order is on the last page (${lastPage})`, await pg.locator("[data-page]").getAttribute("data-page") === String(lastPage) && await pg.locator(`[data-order="${UNPAID}"] [data-mark]`).getAttribute("data-mark") === "todo");
      const card = `[data-order="${UNPAID}"]`;
      await pg.click(`${card} summary`);
      await pg.check(`${card} input[name="status"][value="promised"]`);
      await pg.fill(`${card} input[name="note"]`, "TEST note: pays on Friday");
      const marked = await clickAndWaitResult(pg, `${card} form button`);
      check(`${W} unpaid: the mark is saved and the page comes back to the same page`, marked.get("ok") === "1" && marked.get("page") === String(lastPage), marked.toString());
      await pg.waitForSelector(`${card} [data-mark="promised"]`, { timeout: 10000 });
      check(`${W} unpaid: the order shows "Promised to pay", the note and who marked it`, /TEST note: pays on Friday/.test(await text(card)) && await pg.locator("p[role=status]").isVisible());
      const row = (await must(admin.from("rental_followups").select("status, note, by_id").eq("order_id", UNPAID)))[0];
      check(`${W} unpaid: the mark is in the table`, row?.status === "promised" && row?.note === "TEST note: pays on Friday" && row?.by_id === ldr.id, JSON.stringify(row));
      await openExact(pg, "/dashboard/rentals/unpaid?show=promised", "[data-unpaid-shown]");
      check(`${W} unpaid: the "Promised to pay" view shows that one order`, await pg.locator("[data-order]").count() === 1 + before.marks && (await text("[data-unpaid-shown]")).includes("₱499"), await text("[data-unpaid-shown]"));
      const csv = await pg.evaluate(async () => { const r = await fetch("/api/export/unpaid?age=&show=promised"); return { status: r.status, name: r.headers.get("content-disposition"), text: await r.text() }; });
      check(`${W} download: the same view, the 16-digit order number kept whole`, csv.status === 200 && csv.name.includes(`${newest}_Unpaid-orders.csv`) && csv.text.includes(`"=""${UNPAID}"""`) && csv.text.includes("Promised to pay") && csv.text.includes("TEST note: pays on Friday") && csv.text.includes("TEST Clinic"),
        `${csv.status} ${csv.name} ${csv.text.split("\n").length} lines`);
      const whole = await pg.evaluate(async () => { const r = await fetch("/api/export/unpaid"); return (await r.text()).trim().split("\n").length; });
      check(`${W} download: the whole list has every order (past 1,000 lines)`, whole === unpaidAll + 1, `${whole} / ${unpaidAll + 1}`);
      await pg.click(`${card} summary`);
      await pg.check(`${card} input[name="status"][value=""]`);
      const cleared = await clickAndWaitResult(pg, `${card} form button`);
      check(`${W} unpaid: the mark can be taken back`, cleared.get("ok") === "1" && (await must(admin.from("rental_followups").select("order_id").eq("order_id", UNPAID))).length === 0, cleared.toString());
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await out(); await ctx.close(); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (orders, issues, marks, targets, clients, kiosks, usage lines)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
