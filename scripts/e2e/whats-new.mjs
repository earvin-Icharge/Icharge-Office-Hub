// Builder screen test: the "What's new" box shows once for each version on each device (LESSONS L-029).
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/whats-new.mjs
// Signs in as TEST-LDR (a test account; ask the owner before switching it on). It only reads pages and this browser's own memory.
import { BASE, admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
// Guard (LESSONS L-050): the box reads its notes from the database. Without the note of the version under test, part B cannot pass.
const built = (await (await fetch(`${BASE}/api/health`)).json()).version;
const { data: note, error: noteError } = await admin.from("app_releases").select("version").eq("version", built).maybeSingle();
if (noteError) throw noteError;
if (!note) { console.log(`STOP: the What's new note for version ${built} is not in the database yet. Publish, apply its release note, then run this test.`); process.exit(2); }
const ldr = await testAccount("TEST-LDR");
const BOX = "#oh-whats-new";
const isNotes = (u) => new URL(u).pathname === "/api/version" && new URL(u).searchParams.has("v");
const isCheck = (u) => new URL(u).pathname === "/api/version" && !new URL(u).searchParams.has("v");

/**
 * Do something that loads a page, then say whether the box is showing. It waits for the app's own answers, not for a pause:
 * the app's version check, and the request for the notes when the app made one (both start together when the page opens).
 */
async function boxAfter(pg, load) {
  const asked = [];
  const on = (r) => { if (isNotes(r.url())) asked.push(r); };
  pg.on("request", on);
  const checked = pg.waitForResponse((r) => isCheck(r.url()), { timeout: 30000 });
  await load();
  await checked;
  pg.off("request", on);
  if (!asked.length) return (await pg.locator(BOX).count()) > 0;
  await asked[0].response();
  return pg.locator(BOX).waitFor({ timeout: 5000 }).then(() => true, () => false);
}
const memory = (pg, seen, flag) => pg.evaluate(([s, f]) => { localStorage.clear(); if (s) localStorage.setItem("oh_seen_version", s); if (f) localStorage.setItem("oh_whats_new_pending", "1"); }, [seen, flag]);
const seenNow = (pg) => pg.evaluate(() => localStorage.getItem("oh_seen_version"));

const b = await chromium.launch();
for (const [W, mobile] of [[360, true], [1280, false]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  const signOut = await signIn(ctx, pg, ldr);
  const open = () => openExact(pg, "/today", "main h1");
  await open();
  const v = await pg.evaluate(async () => (await (await fetch("/api/version")).json()).version);
  console.log(`INFO  ${W}px, this build is version ${v}`);

  // A. a device that never opened Office Hub: no box
  await memory(pg, null, false);
  check(`${W} A first visit on a device: no box`, !(await boxAfter(pg, open)));
  check(`${W} A the device remembers version ${v}`, (await seenNow(pg)) === v, String(await seenNow(pg)));

  // B. a device that last saw an older version: the box shows, stays until "Got it", then never again for this version
  await memory(pg, "1.0.0", false);
  check(`${W} B older version seen: the box shows`, await boxAfter(pg, open));
  const title = (await pg.locator(BOX).textContent().catch(() => "")) ?? "";
  check(`${W} B the box names version ${v}`, title.includes(v), title);
  check(`${W} B the box has its notes`, (await pg.locator(`div[role=dialog]:has(${BOX}) li`).count()) >= 1);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/whats-new-${W}.png` });
  check(`${W} B not tapped yet: the box shows again after a reload`, await boxAfter(pg, open));
  const showing = (await pg.locator(BOX).count()) > 0;
  if (showing) await pg.click(`div[role=dialog]:has(${BOX}) button`);
  check(`${W} B "Got it" closes the box`, showing && (await pg.locator(BOX).count()) === 0, showing ? "" : "no box to tap");
  check(`${W} B after "Got it": no box on the next page load`, !(await boxAfter(pg, open)));

  // C. the reported fault: this version was already seen, a newer build with the same version number goes live, "Update now" is tapped
  await memory(pg, v, false);
  await pg.route((u) => isCheck(u.href), async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...(await r.json()), build: "a-newer-build" } }); });
  await open();
  const banner = pg.locator("div[role=status] > button");
  await banner.waitFor({ timeout: 20000 });
  await pg.unroute((u) => isCheck(u.href));
  check(`${W} C same version, "Update now" tapped: no box`, !(await boxAfter(pg, () => banner.click())));

  // D. a device that still carries the old "show after update" flag from version 1.0.6 or earlier
  await memory(pg, v, true);
  check(`${W} D old flag left on the device: no box`, !(await boxAfter(pg, open)));
  check(`${W} D the old flag is cleared`, (await pg.evaluate(() => localStorage.getItem("oh_whats_new_pending"))) === null);

  await signOut();
  await ctx.close();
}
await b.close();
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exitCode = bad ? 1 : 0;
