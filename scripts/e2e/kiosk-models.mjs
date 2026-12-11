// Builder screen test for version 1.0.16 (owner's request, 11 Dec 2026): each kiosk's model, worked out from the back office's kiosk list.
// The Kiosk models page (summary by model, filter, search, show all), the model on each quiet kiosk of the Rentals page, the model on a
// client's kiosks, and the upload of a kiosk list on Dashboard > Business figures. Leaders only for everything on the Dashboard.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/kiosk-models.mjs
// Signs in as TEST-LDR, TEST-FIN and TEST-BD (ask the owner before switching them on).
// Its made-up data: three kiosks whose serial numbers start with TESTK-E2E (uploaded from a made-up Excel file) and one client named
// "TEST model client" (owned by TEST-BD) that holds one real kiosk. All of it is removed at the end; no task, issue or notice is made.
import { BASE, admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
import { makeXlsx } from "../tests/rental-sample.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };
async function all(make) { const out = []; for (let from = 0; ; from += 1000) { const part = await must(make().range(from, from + 999)); out.push(...part); if (part.length < 1000) return out; } }
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const TEST_CLIENT = "TEST model client";
const MADE = "TESTK-E2E";
const HEAD = [" Station SN", " IMEI", " Slots", " Rent", " return", " Exception alerts", " Low battery", " Faulty", " Franchisee name", " Merchant name", " Lock Status", " Type", " Program title", " Station Status"];
const line = (sn, slots, type, site, status) => [sn, "000000000000000", slots, 1, 1, null, 0, 0, "", site, " Normal", type, null, status];
const LINES = [HEAD, line(`${MADE}-A`, 6, 0, "TEST place A", " Online"), line(`${MADE}-B`, 12, 1, "TEST place B", " Offline"), line(`${MADE}-C`, 24, 1, "TEST place C", " Online"),
  line(`${MADE}-D`, "many", 0, "TEST place D", " Online"), line(`${MADE}-A`, 8, 0, "TEST place A again", " Online")];
const file = (name, rows) => ({ name, mimeType: XLSX, buffer: Buffer.from(makeXlsx(rows)) });
const kindOf = (k) => `${k.model ?? (k.slots == null ? "unknown" : `slots-${k.slots}`)}${k.screen ? "+screen" : ""}`;

const ldr = await testAccount("TEST-LDR"), fin = await testAccount("TEST-FIN"), bd = await testAccount("TEST-BD");
const clean = async () => {
  const clients = await must(admin.from("clients").select("id").like("name", `${TEST_CLIENT}%`).eq("created_by", ldr.id));
  for (const c of clients) { await must(admin.from("client_kiosks").delete().eq("client_id", c.id).select("kiosk_id")); await must(admin.from("clients").delete().eq("id", c.id).select("id")); }
  await must(admin.from("kiosk_list").delete().like("kiosk_id", `${MADE}%`).select("kiosk_id"));
  await must(admin.from("profiles").update({ language: "en" }).eq("id", ldr.id).select("id"));
};
const listRows = () => all(() => admin.from("kiosk_list").select("kiosk_id, slots, has_screen, model, model_set, site, online, listed_at").not("kiosk_id", "like", `${MADE}%`).order("kiosk_id"));
const real = async () => {
  const list = await listRows();
  return {
    listed: list.length, slots: list.reduce((s, k) => s + k.slots, 0), screens: list.filter((k) => k.has_screen).length, byHand: list.filter((k) => k.model_set).length,
    newest: list.reduce((m, k) => (k.listed_at > m ? k.listed_at : m), ""),
    kiosks: await count(admin.from("rental_kiosks").select("kiosk_id", { count: "exact", head: true })),
    clients: await count(admin.from("clients").select("id", { count: "exact", head: true })),
    tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true })),
    issues: await count(admin.from("issues").select("id", { count: "exact", head: true })),
    notices: await count(admin.from("notifications").select("id", { count: "exact", head: true })),
  };
};

await clean();
const before = await real();
console.log("before:", JSON.stringify(before));

// What the pages must show, worked out here from the tables themselves.
const list = await listRows();
const rented = await all(() => admin.from("rental_kiosks").select("kiosk_id, name, last_day").order("kiosk_id"));
const quietSn = new Set((await must(admin.rpc("rental_quiet"))).map((q) => q.sn.toUpperCase()));
const byId = new Map(list.map((k) => [k.kiosk_id, { model: k.model, slots: k.slots, screen: k.has_screen }]));
const everyone = new Map(list.map((k) => [k.kiosk_id, { ...byId.get(k.kiosk_id), rented: false }]));
for (const k of rented) everyone.set(k.kiosk_id, { ...(byId.get(k.kiosk_id) ?? { model: null, slots: null, screen: null }), rented: true });
const want = {};
for (const [sn, k] of everyone) { const g = (want[kindOf(k)] ??= { n: 0, rented: 0, quiet: 0 }); g.n++; if (k.rented) g.rented++; if (quietSn.has(sn)) g.quiet++; }
const total = everyone.size;
const pro = list.find((k) => k.model === "12 Pro" && rented.some((r) => r.kiosk_id === k.kiosk_id));
if (!pro) throw new Error("No 12 Pro kiosk with rentals in the list; load the back office's kiosk lists first.");
const proName = rented.find((r) => r.kiosk_id === pro.kiosk_id).name;
const modelClient = (await must(admin.from("clients").insert({ name: TEST_CLIENT, type: "other", business: "icharge", status: "active", owner_id: bd.id, created_by: ldr.id }).select("id")))[0].id;
await must(admin.from("client_kiosks").insert({ client_id: modelClient, kiosk_id: pro.kiosk_id }).select("kiosk_id"));

const b = await chromium.launch();
try {
  // Not Leaders: the Kiosk models page is hidden. The owner of a client still sees the model of the client's kiosk.
  for (const [who, acc] of [["TEST-FIN", fin], ["TEST-BD", bd]]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 800 } }); const pg = await ctx.newPage(); const out = await signIn(ctx, pg, acc);
    try {
      await pg.goto(`${BASE}/dashboard/rentals/kiosks`, { waitUntil: "commit" }); await pg.waitForSelector("h1", { timeout: 20000 });
      const h = (await pg.locator("h1").first().textContent())?.trim();
      check(`${who}: /dashboard/rentals/kiosks is hidden`, h === "404", h);
      if (who === "TEST-BD") {
        await openExact(pg, `/clients/${modelClient}`, "[data-kiosk-model]");
        const shownModel = await pg.locator("[data-kiosk-model]").first().getAttribute("data-kiosk-model");
        const words = (await pg.locator("[data-kiosk-model]").first().textContent())?.trim();
        check("TEST-BD: the client's kiosk shows its model", shownModel === "12 Pro" && words.includes("12 Pro") && words.includes("with screen"), `${shownModel} / ${words}`);
        if (SHOTS) await pg.screenshot({ path: `${SHOTS}/client-bd-360.png`, fullPage: true });
      }
    } finally { await out(); await ctx.close(); }
  }

  // The Leader, at phone size and at computer size.
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage(); const out = await signIn(ctx, pg, ldr);
    const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png`, fullPage: true }); };
    try {
      // The Kiosk models page: one line per kind, with the same numbers as the tables.
      await openExact(pg, "/dashboard/rentals/kiosks", "[data-kiosk-models]");
      check(`${W}: kiosks in the list`, (await pg.getAttribute("[data-kiosk-models]", "data-kiosk-models")) === String(list.length), await pg.getAttribute("[data-kiosk-models]", "data-kiosk-models"));
      const kinds = await pg.$$eval("[data-kind]", (els) => els.map((e) => [e.getAttribute("data-kind"), e.getAttribute("data-kind-n")]));
      const wantKinds = Object.entries(want).map(([k, g]) => [k, `${g.n}/${g.rented}/${g.quiet}`]);
      const same = kinds.length === wantKinds.length && wantKinds.every(([k, n]) => kinds.some(([k2, n2]) => k2 === k && n2 === n));
      check(`${W}: every kind of kiosk with its numbers (in the list / with rentals / gone quiet)`, same, kinds.map((x) => x.join("=")).join("  "));
      check(`${W}: the 24-slot note is shown`, (await pg.locator("[data-note-24]").count()) === 1);
      check(`${W}: the first ${Math.min(60, total)} of ${total} kiosks are listed`, (await pg.getAttribute("[data-kiosk-showing]", "data-kiosk-showing")) === `${Math.min(60, total)}/${total}`, await pg.getAttribute("[data-kiosk-showing]", "data-kiosk-showing"));
      check(`${W}: no sideways scroll on the Kiosk models page`, !(await sideways()));
      await shot("models");
      await openExact(pg, "/dashboard/rentals/kiosks?all=1", `[data-kiosk-showing="${total}/${total}"]`);
      check(`${W}: "Show all" lists every kiosk`, (await pg.locator("[data-kiosk-sn]").count()) === total, await pg.locator("[data-kiosk-sn]").count());

      // One kind picked: only its kiosks.
      await openExact(pg, "/dashboard/rentals/kiosks", "[data-kiosk-models]");
      await pg.click('[data-kind="12 Pro+screen"] a');
      await pg.waitForSelector('[data-kind="12 Pro+screen"] a[aria-current="true"]', { timeout: 20000 });
      const proN = want["12 Pro+screen"].n;
      check(`${W}: picking "12 Pro" lists its ${proN} kiosks`, (await pg.getAttribute("[data-kiosk-showing]", "data-kiosk-showing")) === `${Math.min(60, proN)}/${proN}`, await pg.getAttribute("[data-kiosk-showing]", "data-kiosk-showing"));
      const others = await pg.$$eval("[data-kiosk-sn]", (els) => els.filter((e) => e.getAttribute("data-kiosk-model") !== "12 Pro").length);
      check(`${W}: no other model among them`, others === 0, others);

      // Search by serial number.
      await openExact(pg, `/dashboard/rentals/kiosks?q=${pro.kiosk_id}`, `[data-kiosk-sn="${pro.kiosk_id}"]`);
      const hit = pg.locator(`[data-kiosk-sn="${pro.kiosk_id}"]`);
      const hitWords = (await hit.textContent()) ?? "";
      check(`${W}: a kiosk found by its serial number shows place, model and screen`, (await hit.getAttribute("data-kiosk-model")) === "12 Pro" && hitWords.includes("12 Pro") && hitWords.includes("with screen") && (!proName || hitWords.includes(proName)));
      await openExact(pg, "/dashboard/rentals/kiosks?q=no-such-kiosk-zz", '[data-kiosk-rows="0"]');
      check(`${W}: a search with no match says so`, (await pg.locator("[data-kiosk-sn]").count()) === 0);

      // The Rentals page: every quiet kiosk shows its model, the same as in the list.
      await openExact(pg, "/dashboard/rentals", "[data-quiet]");
      const quietShown = await pg.$$eval("[data-quiet-sn]", (els) => els.map((e) => [e.getAttribute("data-quiet-sn").toUpperCase(), e.querySelector("[data-quiet-model]")?.getAttribute("data-quiet-model") ?? null]));
      const wrong = quietShown.filter(([sn, m]) => m !== (byId.get(sn)?.model ?? ""));
      check(`${W}: each of the ${quietShown.length} quiet kiosks shows its model`, quietShown.length === quietSn.size && wrong.length === 0, `${quietShown.length} rows, ${wrong.length} wrong`);
      check(`${W}: the Rentals page links to the Kiosk models page`, (await pg.getAttribute("[data-models-link]", "href")) === "/dashboard/rentals/kiosks");
      check(`${W}: no sideways scroll on the Rentals page`, !(await sideways()));
      await pg.locator("#quiet").scrollIntoViewIfNeeded(); await shot("quiet");

      // Business figures: the upload of a kiosk list.
      const box = "[data-kiosk-upload]";
      await openExact(pg, "/dashboard/metrics", box);
      const inApp = Number(await pg.getAttribute("[data-kiosk-state]", "data-kiosk-state"));
      check(`${W}: Business figures says how many kiosks are in the list`, inApp === (await count(admin.from("kiosk_list").select("kiosk_id", { count: "exact", head: true }))), inApp);
      await pg.setInputFiles(`${box} input[data-kiosk-file]`, file("TEST not the list.xlsx", LINES.map((r) => r.filter((_, i) => i !== 2))));
      await pg.waitForSelector(`${box} p[role=alert]`, { timeout: 20000 });
      check(`${W}: a file without the Slots column is refused and says which column`, ((await pg.locator(`${box} p[role=alert]`).textContent()) ?? "").includes("Slots"));
      await pg.setInputFiles(`${box} input[data-kiosk-file]`, file("TEST kiosk list.xlsx", LINES));
      await pg.waitForSelector('[data-kiosk-upload="ready"]', { timeout: 20000 });
      check(`${W}: the file is read: 5 kiosks, 2 with a screen, 3 without`, (await pg.getAttribute("[data-kiosk-found]", "data-kiosk-found")) === "5/2/3", await pg.getAttribute("[data-kiosk-found]", "data-kiosk-found"));
      await pg.click("[data-kiosk-send]");
      await pg.waitForSelector('[data-kiosk-upload="done"]', { timeout: 60000 });
      check(`${W}: saved: 3 new, 2 lines named`, (await pg.getAttribute("[data-kiosk-done]", "data-kiosk-done")) === "3/0/2", await pg.getAttribute("[data-kiosk-done]", "data-kiosk-done"));
      check(`${W}: the two lines that were not saved are listed`, (await pg.locator(`${box} [data-bad] li`).count()) === 2);
      const grew = await pg.waitForSelector(`[data-kiosk-state="${inApp + 3}"]`, { timeout: 15000 }).then(() => true, () => false);
      check(`${W}: the page itself shows the new number of kiosks after the upload, without a reload`, grew, await pg.getAttribute("[data-kiosk-state]", "data-kiosk-state"));
      check(`${W}: no sideways scroll on Business figures`, !(await sideways()));
      await pg.locator(box).scrollIntoViewIfNeeded(); await shot("upload");
      const made = await must(admin.from("kiosk_list").select("kiosk_id, model, slots, has_screen, site, online, uploaded_by").like("kiosk_id", `${MADE}%`).order("kiosk_id"));
      check(`${W}: the made-up kiosks are saved with their model`, made.map((k) => `${k.kiosk_id.slice(-1)}=${k.model}`).join(",") === "A=iCharge 6,B=12 Pro,C=null" && made.every((k) => k.uploaded_by === ldr.id) && made[1].online === false,
        made.map((k) => `${k.kiosk_id.slice(-1)}=${k.model}`).join(","));
      await openExact(pg, `/dashboard/rentals/kiosks?q=${MADE}`, '[data-kiosk-rows="3"]');
      const madeWords = await pg.$$eval("[data-kiosk-sn]", (els) => els.map((e) => e.textContent));
      check(`${W}: they are on the Kiosk models page with place and model`, madeWords.length === 3 && madeWords[0].includes("TEST place A") && madeWords[0].includes("iCharge 6") && madeWords[2].includes("24 Max or 24 Pro Max"));
      // The same file a second time: nothing new, nothing counted twice.
      await openExact(pg, "/dashboard/metrics", box);
      await pg.setInputFiles(`${box} input[data-kiosk-file]`, file("TEST kiosk list.xlsx", LINES));
      await pg.waitForSelector('[data-kiosk-upload="ready"]', { timeout: 20000 });
      await pg.click("[data-kiosk-send]");
      await pg.waitForSelector('[data-kiosk-upload="done"]', { timeout: 60000 });
      check(`${W}: the same file again: nothing new`, (await pg.getAttribute("[data-kiosk-done]", "data-kiosk-done")) === "0/0/2", await pg.getAttribute("[data-kiosk-done]", "data-kiosk-done"));
      // This pass leaves nothing behind for the next one (LESSONS L-044).
      await must(admin.from("kiosk_list").delete().like("kiosk_id", `${MADE}%`).select("kiosk_id"));
    } finally { await out(); await ctx.close(); }
  }

  // Chinese, phone size: the three pages show no raw text key and do not scroll sideways.
  await must(admin.from("profiles").update({ language: "zh-Hans" }).eq("id", ldr.id).select("id"));
  {
    const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const pg = await ctx.newPage(); const out = await signIn(ctx, pg, ldr);
    try {
      for (const [path, hook, name] of [["/dashboard/rentals/kiosks", "[data-kiosk-models]", "models"], ["/dashboard/rentals", "[data-quiet-model]", "quiet"], ["/dashboard/metrics", "[data-kiosk-upload]", "upload"]]) {
        await openExact(pg, path, hook);
        const words = await pg.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText);
        check(`Chinese: ${path} has no raw text key`, !/\bdash\.[a-z]/.test(words));
        check(`Chinese: ${path} does not scroll sideways`, !(await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
        if (SHOTS) { await pg.locator(hook).first().scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${SHOTS}/${name}-zh-360.png`, fullPage: true }); }
      }
      check("Chinese: the Kiosk models page is in Chinese", ((await pg.goto(`${BASE}/dashboard/rentals/kiosks`), await pg.locator("h1").first().textContent()) ?? "").includes("设备型号"));
    } finally { await out(); await ctx.close(); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (kiosk list, kiosks, clients, tasks, issues, notices)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
