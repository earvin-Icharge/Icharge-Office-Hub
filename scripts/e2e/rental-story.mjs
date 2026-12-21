// Builder screen test for version 1.0.12 (owner's request, 10 Dec 2026): the story and "What to do now" on the Dashboard and the Rentals page,
// the year and month filter, the green colours, the list of orders waiting for payment (mark, download), the month's targets,
// the kiosks gone quiet (sent to the account manager as a task since version 1.0.15; with no account manager the Leader picks the person),
// and the kiosk picker on a client. Leaders only for everything on the Dashboard.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/rental-story.mjs
// Signs in as TEST-LDR, TEST-FIN and TEST-BD (ask the owner before switching them on).
// Its made-up data: 4 orders of January 2001 (order IDs start with 9900, kiosks T9000001 and T9000002), a target for January 2001 and
// one client named "TEST story client"; four made-up quiet kiosks (T9Q00001 to T9Q00004, one ₱0 order each, dated 45 days before the newest
// real order, order IDs 9900000000000021 to 24), a client ("TEST story client quiet", owned by TEST-BD) that holds the first of them, and two
// made-up tasks (numbers -9201 and -9202, owned by TEST-FIN) on the second and third. All of it is removed at the end.
// The test leans on no real quiet kiosk: every expected number is worked out from the tables after the made-up rows are in (LESSONS L-053).
// No real task is ever sent: the send button is tried with a kiosk that is not on the list, so nobody real is asked anything and no task
// number is used (LESSONS L-037). The sending itself is proven in the database trial scripts/db-tests/rental-story.sql (S11).
import { BASE, admin, chromium, clickAndWaitResult, openExact, redrawn, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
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
const QUIET_TASKS = [-9201, -9202];
const [QA, QB, QC, QD] = ["T9Q00001", "T9Q00002", "T9Q00003", "T9Q00004"];
const NOT_LISTED = "T-NOT-ON-THE-LIST";

const ldr = await testAccount("TEST-LDR"), fin = await testAccount("TEST-FIN"), bd = await testAccount("TEST-BD");
const clean = async () => {
  const clients = await must(admin.from("clients").select("id").like("name", `${TEST_CLIENT}%`).eq("created_by", ldr.id));
  for (const c of clients) { await must(admin.from("client_kiosks").delete().eq("client_id", c.id).select("kiosk_id")); await must(admin.from("clients").delete().eq("id", c.id).select("id")); }
  await must(admin.from("rental_targets").delete().eq("month", "2001-01-01").select("month"));
  await must(admin.from("tasks").delete().in("ref", QUIET_TASKS).select("id"));
  await must(admin.from("rental_orders").delete().like("order_id", "99000000000000%").select("order_id"));          // their follow-up marks go with them
  await must(admin.from("kiosk_usage_monthly").delete().like("kiosk_id", "T9%").select("kiosk_id"));
  await must(admin.from("rental_kiosks").delete().like("kiosk_id", "T9%").select("kiosk_id"));
};
// What a quiet-kiosk send would make, counted on the test accounts and the made-up kiosks only (LESSONS L-052), and the task numbers used.
const sends = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).in("owner_id", [ldr.id, fin.id, bd.id]).not("ref", "in", `(${QUIET_TASKS.join(",")})`)),
  onKiosks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).in("quiet_kiosk", [QA, QB, QC, QD, NOT_LISTED])),
  issues: await count(admin.from("issues").select("id", { count: "exact", head: true }).or(`reported_by.eq.${ldr.id},kiosk_id.in.(${[QA, QB, QC, QD, NOT_LISTED].join(",")})`)),
});
const promisedNow = async () => (await all(() => admin.from("rental_followups").select("order_id, rental_orders!inner(state, is_office)").eq("status", "promised").order("order_id")))
  .filter((m) => /^pending payment$/i.test(m.rental_orders.state) && !m.rental_orders.is_office).length;
const lastRef = async () => (await must(admin.from("tasks").select("ref").order("ref", { ascending: false }).limit(1)))[0]?.ref ?? 0;

// What only this test can make: its made-up orders, tasks, target month, clients and Kiosk lines. All 0 before and after.
const made = async () => ({
  orders: await count(admin.from("rental_orders").select("order_id", { count: "exact", head: true }).like("order_id", "99000000000000%")),
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).in("ref", QUIET_TASKS)),
  targets: await count(admin.from("rental_targets").select("month", { count: "exact", head: true }).eq("month", "2001-01-01")),
  clients: await count(admin.from("clients").select("id", { count: "exact", head: true }).like("name", `${TEST_CLIENT}%`).eq("created_by", ldr.id)),
  kiosks: await count(admin.from("rental_kiosks").select("kiosk_id", { count: "exact", head: true }).like("kiosk_id", "T9%")),
  usage: await count(admin.from("kiosk_usage_monthly").select("kiosk_id", { count: "exact", head: true }).like("kiosk_id", "T9%")),
});
// The real rows that stand now must stand unchanged at the end; rows real people add meanwhile are fine (LESSONS L-052).
const STOOD = [["tasks", "id", "updated_at"], ["issues", "id", "updated_at"], ["clients", "id", "updated_at"], ["rental_orders", "order_id", "updated_at"], ["rental_followups", "order_id", "at"], ["rental_targets", "month", "set_at"]];
const stand = async () => Object.fromEntries(await Promise.all(STOOD.map(async ([table, key, mark]) => [table, await standing(table, key, mark)])));

await clean();
const madeBefore = await made(), stood = await stand(), sentBefore = await sends(), refBefore = await lastRef();
console.log("before, made-up:", JSON.stringify(madeBefore), "| test accounts:", JSON.stringify(sentBefore));
if (process.env.CLEAN_TRIAL) {
  // No sign-in: every look-up of the before/after check is run once (L-017).
  const moved = Object.entries(await stand()).map(([table, rows]) => [table, sinceThen(stood[table], rows).changed]);
  check("trial: nothing made-up is there, and the look-ups of the before/after check work", Object.values(madeBefore).every((n) => n === 0) && moved.every(([, n]) => n === 0), JSON.stringify(moved));
  console.log("trial: now the set-up with the made-up rows, its start check and the look-ups of the signed-in part, then the clean-up (no sign-in)");
}

// The newest and oldest real order, read before anything made-up is put in (the made-up orders are all older than the newest).
const newest = (await must(admin.from("rental_orders").select("day").order("ordered_at", { ascending: false }).limit(1)))[0].day;
const oldest = (await must(admin.from("rental_orders").select("day").order("ordered_at").limit(1)))[0].day;
const year = newest.slice(0, 4);
const dayNo = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000);
const dayOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
// Four made-up quiet kiosks: one ₱0 order each, 45 days before the newest order (quiet means: rentals in the last 90 days, none in the last 30).
const quietDay = dayOf(dayNo(newest) - 45), quietMonth = `${quietDay.slice(0, 7)}-01`;
const QUIET_ORDERS = [QA, QB, QC, QD].map((sn, i) => ({ order_id: `990000000000002${i + 1}`, user_id: "UTQ001", source: "APP", ordered_at: `${quietDay}T12:00:00+08:00`, duration_seconds: 600,
  rent_site: `TEST quiet kiosk ${i + 1}`, rent_sn: sn, order_amount: 0, payment_amount: 0, state: "Completed", currency: "PHP" }));

// The made-up orders, put in the way the builder's loader does, and the kiosk list brought up to date.
await must(admin.from("rental_orders").insert([...ORDERS, ...QUIET_ORDERS]).select("order_id"));
{ const { error } = await admin.rpc("rental_usage_refresh", { p_months: ["2001-01-01", quietMonth] }); if (error) throw error; }
// Quiet kiosks: an account manager for A (a client owned by TEST-BD), an open task for B and a finished one for C (both owned by TEST-FIN).
const quietClient = (await must(admin.from("clients").insert({ name: `${TEST_CLIENT} quiet`, type: "other", business: "icharge", status: "active", owner_id: bd.id, created_by: ldr.id }).select("id")))[0].id;
await must(admin.from("client_kiosks").insert({ client_id: quietClient, kiosk_id: QA }).select("kiosk_id"));
const soon = new Date(Date.now() + 3 * 86400000).toISOString(), nowIso = new Date().toISOString();
const quietTask = (ref, sn, more) => ({ ref, title: `TEST check quiet kiosk ${ref}`, description: "TEST", owner_id: fin.id, assigned_by: ldr.id, business: "icharge", priority: "normal", due_at: soon,
  status: "todo", assign_state: "accepted", acknowledged_at: nowIso, created_at: nowIso, updated_at: nowIso, waiting_on: null, needs_approval: false, approval_state: "none",
  completion_note: null, completed_at: null, quiet_kiosk: sn, ...more });                    // every row names every field (LESSONS L-017)
const madeTasks = await must(admin.from("tasks").insert([quietTask(QUIET_TASKS[0], QB, {}), quietTask(QUIET_TASKS[1], QC, { status: "done", completion_note: "TEST note: unplugged by the venue", completed_at: nowIso })]).select("id, ref"));
const taskB = madeTasks.find((t) => t.ref === QUIET_TASKS[0]).id;

// What the orders must show now, worked out here from the table itself (not by the app's own figures rule), made-up rows included.
const inYear = await all(() => admin.from("rental_orders").select("user_id, rent_sn, payment_amount, month").gte("day", `${year}-01-01`).lte("day", `${year}-12-31`).eq("is_office", false).order("order_id"));
const yearDays = dayNo(newest) - dayNo(oldest > `${year}-01-01` ? oldest : `${year}-01-01`) + 1;
const yearSales = inYear.reduce((s, r) => s + Number(r.payment_amount), 0);
const yearMonths = new Set(inYear.map((r) => r.month)).size;
const pending = await all(() => admin.from("rental_orders").select("order_id, order_amount, day").ilike("state", "pending payment").eq("is_office", false).order("order_id"));
const unpaidAll = pending.length, unpaidAmount = pending.reduce((s, r) => s + Number(r.order_amount), 0);
const cut = dayOf(dayNo(newest) - 90), cut30 = dayOf(dayNo(newest) - 30);
const recent = await all(() => admin.from("rental_orders").select("rent_sn, day, payment_amount").gt("day", cut).eq("is_office", false).order("order_id"));
const lastOf = new Map(), paidOf = new Map(), rentalsOf = new Map();
for (const r of recent) {
  if (!lastOf.has(r.rent_sn) || lastOf.get(r.rent_sn) < r.day) lastOf.set(r.rent_sn, r.day);
  paidOf.set(r.rent_sn, (paidOf.get(r.rent_sn) ?? 0) + Math.round(Number(r.payment_amount) * 100));  rentalsOf.set(r.rent_sn, (rentalsOf.get(r.rent_sn) ?? 0) + 1);
}
// The quiet kiosks in the page's order: what they earned before, then their rentals, then the serial number.
const quietList = [...lastOf].filter(([, d]) => d <= cut30).map(([sn]) => sn).sort((a, b2) => paidOf.get(b2) - paidOf.get(a) || rentalsOf.get(b2) - rentalsOf.get(a) || (a < b2 ? -1 : 1));
const quiet = quietList.length;
// Who is dealing with each quiet kiosk, read from the tables (not by the app's own rule): account managers and tasks, the made-up ones included.
const links = await must(admin.from("client_kiosks").select("kiosk_id, clients!inner(owner_id, business, status, deleted_at)"));
const activePeople = new Set((await must(admin.from("profiles").select("id").eq("active", true))).map((x) => x.id));
const hasManager = new Set(links.filter((l) => l.clients.business === "icharge" && l.clients.status !== "ended" && !l.clients.deleted_at && activePeople.has(l.clients.owner_id)).map((l) => l.kiosk_id));
const quietTasks = await must(admin.from("tasks").select("quiet_kiosk, status, created_at").not("quiet_kiosk", "is", null).is("deleted_at", null).neq("status", "cancelled"));
const manilaDay = (at) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const openTask = (sn) => quietTasks.some((t) => t.quiet_kiosk === sn.toUpperCase() && t.status !== "done");
const doneTask = (sn) => !openTask(sn) && quietTasks.some((t) => t.quiet_kiosk === sn.toUpperCase() && t.status === "done" && manilaDay(t.created_at) > lastOf.get(sn));
const want = { open: quietList.filter(openTask).length, checked: quietList.filter(doneTask).length, none: quietList.filter((sn) => !hasManager.has(sn.toUpperCase()) && !openTask(sn)).length };
const folded = [QA, QB, QC, QD].some((sn) => quietList.indexOf(sn) > 4);
console.log(`orders: newest ${newest}, ${year}: ${inYear.length} rentals in ${yearDays} days, waiting for payment ${pending.length}, quiet kiosks ${quiet} (made-up ones on ${quietDay}${folded ? ", in the fold" : ""})`);
// The test's own start check: its four made-up kiosks are on the list as made, and nobody else deals with them.
const mine = [QA, QB, QC, QD].map((sn) => [quietList.includes(sn), hasManager.has(sn), openTask(sn), doneTask(sn)].map(Number).join(""));
// A switched-off account is nobody's account manager (the app's rule): TEST-BD is off in the trial without sign-in.
const asMade = `1${activePeople.has(bd.id) ? 1 : 0}00 1010 1001 1000`;
if (mine.join(" ") !== asMade) await clean().then(() => { throw new Error(`The made-up quiet kiosks are not as made (on the list, manager, open task, finished task): ${mine.join(" ")}`); });
if (process.env.CLEAN_TRIAL) {
  try {
    const looked = [await sends(), await promisedNow(), (await must(admin.from("tasks").select("ref").gt("ref", refBefore))).length];
    check("trial: the set-up works, its start check passes, and the look-ups of the signed-in part work", true, JSON.stringify(looked));
  } finally { await clean(); }
  const left = await made(), now = await stand();
  const moved = Object.entries(now).map(([table, rows]) => [table, sinceThen(stood[table], rows).changed]).filter(([, n]) => n > 0);
  check("trial: the clean-up removed every made-up row, and no real row changed", Object.values(left).every((n) => n === 0) && moved.length === 0, `${JSON.stringify(left)} ${JSON.stringify(moved)}`);
  console.log(bad ? `TRIAL FAILED (${bad})` : "TRIAL PASS");
  process.exit(bad ? 1 : 0);
}
const names = Object.fromEntries((await must(admin.from("profiles").select("id, name").in("id", [bd.id, fin.id]))).map((x) => [x.id, x.name]));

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
      // The page's rule (src/lib/rental-story.ts): when the newest order is 3 or more days old, "upload the rental file" comes first, then the
      // money waiting. Whether that is so today is worked out here from the orders, not expected as a fixed state of the real data (LESSONS L-053).
      const lastOrder = (await must(admin.from("rental_orders").select("ordered_at").order("ordered_at", { ascending: false }).limit(1)))[0].ordered_at;
      const fileIsOld = Math.floor((Date.now() - Date.parse(lastOrder)) / 86400000) >= 3;
      check(`${W} Dashboard: at most three things to do, the money waiting first (after "upload the rental file" when the file is 3 or more days old)`,
        acts.length >= 1 && acts.length <= 3 && acts.includes("stale") === fileIsOld && acts.filter((a) => a !== "stale")[0] === "unpaid" && (!fileIsOld || acts[0] === "stale"), `${acts.join(",")} | file old: ${fileIsOld}`);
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

      // Kiosks gone quiet: the number from the orders; each goes to its account manager as a task, and with none the Leader picks the person.
      check(`${W} Rentals: kiosks gone quiet, counted from the orders`, Number(await pg.locator("[data-quiet]").getAttribute("data-quiet")) === quiet && await pg.locator("[data-quiet-sn]").count() === quiet, `${await pg.locator("[data-quiet]").getAttribute("data-quiet")} / ${quiet}`);
      check(`${W} Rentals: five quiet kiosks are open, the fold names the right number of others`, quiet <= 5 || (await text("#quiet details summary")).includes(String(quiet - 5)), await text("#quiet details summary").catch(() => "no fold"));
      check(`${W} Rentals: four things to do are open, the rest is one tap away`, await pg.locator("[data-actions] > ul > [data-action]").count() <= 4 && await pg.locator("[data-actions-more] [data-action]").count() === await pg.locator("[data-actions] [data-action]").count() - await pg.locator("[data-actions] > ul > [data-action]").count());
      const quietRow = (sn) => `[data-quiet-sn="${sn}"]`;
      // The made-up kiosks earned ₱0, so they may sit in the fold: open it before reading or pressing anything there (LESSONS L-044).
      if (folded) { await pg.click("#quiet details summary"); for (const sn of [QA, QB, QC, QD]) await pg.waitForSelector(quietRow(sn), { state: "visible", timeout: 10000 }); }
      check(`${W} Rentals: with a person, checked, no account manager yet: counted from the tables`, await pg.locator("[data-quiet-count]").getAttribute("data-quiet-count") === `${want.open}/${want.checked}/${want.none}`, `${await pg.locator("[data-quiet-count]").getAttribute("data-quiet-count")} / ${want.open}/${want.checked}/${want.none}`);
      check(`${W} Rentals: a kiosk on a client names the client's owner as account manager, and its button sends to that person without a list`,
        await pg.locator(quietRow(QA)).getAttribute("data-quiet-manager") === "yes" && (await text(`${quietRow(QA)} [data-quiet-who]`)).includes(names[bd.id]) && (await text(`${quietRow(QA)} form button`)).includes(names[bd.id]) && await pg.locator(`${quietRow(QA)} [data-quiet-pick]`).count() === 0, await text(`${quietRow(QA)} [data-quiet-who]`));
      check(`${W} Rentals: a kiosk with an open task shows the task and who has it, and no Send button`,
        await pg.locator(`${quietRow(QB)} a[data-quiet-open]`).getAttribute("href") === `/tasks/${taskB}` && (await text(`${quietRow(QB)} [data-quiet-open]`)).includes(names[fin.id]) && await pg.locator(`${quietRow(QB)} form`).count() === 0, await text(`${quietRow(QB)} [data-quiet-open]`));
      check(`${W} Rentals: a kiosk whose check is finished shows the result, and can be sent again`,
        (await text(`${quietRow(QC)} [data-quiet-result]`)).includes("TEST note: unplugged by the venue") && await pg.locator(`${quietRow(QC)} form[data-quiet-pick]`).count() === 1, await text(`${quietRow(QC)} [data-quiet-result]`));
      const sendForms = pg.locator("[data-quiet-sn] form");
      check(`${W} Rentals: every quiet kiosk without an open task has a Send button`, await sendForms.count() === quiet - want.open, `${await sendForms.count()} / ${quiet - want.open}`);
      check(`${W} Rentals: "send the 10 biggest" covers the next ${Math.min(10, quiet - want.open)}, with one list for the ones that have no account manager`,
        await pg.locator("[data-quiet-top]").getAttribute("data-quiet-top") === String(Math.min(10, quiet - want.open)) && await pg.locator("[data-quiet-top] button:not([type=button])").count() === 1 && await pg.locator('[data-quiet-top] input[name="to"]').count() === 1);
      // No account manager and nobody picked: the form does not leave the page, and the list of people opens.
      const send = `${quietRow(QD)} form[data-quiet-pick] button:not([type=button])`;
      const url0 = pg.url();
      await pg.click(send);
      await pg.waitForSelector(`${quietRow(QD)} [role=listbox]`, { timeout: 10000 });
      check(`${W} Rentals: no account manager and nobody picked: nothing is sent, the list of people opens`, pg.url() === url0 && await pg.locator("#quiet p[role=alert]").count() === 0 && await pg.locator(`${quietRow(QD)} [role=option]`).count() >= 3, await pg.locator(`${quietRow(QD)} [role=option]`).count());
      await pg.locator(`${quietRow(QD)} [role=option]`, { hasText: names[fin.id] }).click();
      check(`${W} Rentals: the picked person goes with the form`, await pg.locator(`${quietRow(QD)} input[name="to"]`).inputValue() === fin.id);
      await pg.locator(`${quietRow(QD)} input[name="sn"]`).evaluate((el) => { el.value = "T-NOT-ON-THE-LIST"; });
      const sent = await clickAndWaitResult(pg, send);
      check(`${W} Rentals: sending a kiosk that is not on the list is refused with the reason`, sent.get("error") === "This kiosk is not on the quiet list any more." && !sent.get("sent"), sent.toString());
      check(`${W} Rentals: the page itself shows the reason`, await redrawn(pg) && await pg.locator("#quiet p[role=alert]").isVisible());
      const sent2 = await sends(), refs = (await must(admin.from("tasks").select("ref").gt("ref", refBefore))).map((r) => r.ref).sort((x, y) => x - y);
      check(`${W} Rentals: no task and no issue was made, and no task number was used up`,
        JSON.stringify(sent2) === JSON.stringify({ ...sentBefore, onKiosks: sentBefore.onKiosks + 2 }) && refs.every((r, i) => r === refBefore + i + 1), `${JSON.stringify(sent2)} | numbers after T-${refBefore}: ${refs.join(",") || "none"}`);
      await shot("story-rentals-quiet");
      // What the page says after a send (the address a real send comes back to), and the task opens from the list.
      await openExact(pg, `/dashboard/rentals?sent=${QUIET_TASKS[0]}&to=${encodeURIComponent(names[fin.id])}&due=${manilaDay(soon)}`, "#quiet p[role=status]");
      const said = await text("#quiet p[role=status]");
      check(`${W} Rentals: after a send the page names the person and the task`, said.includes(names[fin.id]) && said.includes(`T-${QUIET_TASKS[0]}`), said);
      await openExact(pg, `/tasks/${taskB}`, "main h1");
      check(`${W} the task opens from the list for the Leader`, (await text("main")).includes(`TEST check quiet kiosk ${QUIET_TASKS[0]}`));
      await openExact(pg, "/dashboard/rentals", "[data-quiet]");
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
      // Orders waiting for payment marked "Promised to pay", read from the tables now (real marks too), the test's own one included.
      const promised = await promisedNow();
      check(`${W} unpaid: the "Promised to pay" view shows the promised orders, this one included`, await pg.locator("[data-order]").count() === Math.min(50, promised) && await pg.locator(`[data-order="${UNPAID}"]`).count() === (promised <= 50 ? 1 : 0) && (await text("[data-unpaid-shown]")).startsWith(`${num(promised)} order`), `${await pg.locator("[data-order]").count()} / ${promised} · ${await text("[data-unpaid-shown]")}`);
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
const madeAfter = await made(), now3 = await stand();
const moved = Object.keys(stood).map((table) => [table, sinceThen(stood[table], now3[table]).changed]).filter(([, n]) => n > 0);
console.log("after, made-up:", JSON.stringify(madeAfter));
if (moved.length) console.log(`RUN AGAIN: real rows changed while the test ran (${moved.map(([t, n]) => `${t}: ${n}`).join(", ")}); nobody can tell from here who did it.`);
else check("nothing made-up is left, and no real order, issue, task, mark, target or client was changed", JSON.stringify(madeAfter) === JSON.stringify(madeBefore) && Object.values(madeAfter).every((n) => n === 0), JSON.stringify(madeAfter));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad || moved.length ? 1 : 0);
