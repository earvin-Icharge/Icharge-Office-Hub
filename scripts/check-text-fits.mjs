// Builder check (LESSONS L-010 to L-012, L-039): every page, on a 360 px phone and a 1280 px computer, for text cut off or
// spilling out of its box, and fields or buttons pushed past the edge of their card.
// Run against a local build:  npm run build && npx next start -p 3107   then
//   node scripts/check-text-fits.mjs            (all pages)
//   OPEN=1 ONLY=/settings,/hr/checklists node scripts/check-text-fits.mjs   (with every Edit section opened)
// The rules themselves are in scripts/text-fits-find.mjs; prove a rule change with  node scripts/e2e/text-fits-selftest.mjs  (no sign-in needed).
// Signs in as a TEST- account (WHO=TEST-LDR for Leader-only pages) with the service key from .env.local and removes its test device afterwards.
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("dotenv").config({ path: new URL("../.env.local", import.meta.url).pathname, quiet: true });
const { createClient } = require("@supabase/supabase-js");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { chromium } = require("playwright");
import { FIND } from "./text-fits-find.mjs";
const BASE = process.env.BASE || "http://localhost:3107";
// Tests never act as a real person (LESSONS: use the marked test accounts). Leader-only pages need WHO set to a test Leader account.
const WHO = process.env.WHO || "TEST-HR";
if (!WHO.startsWith("TEST-")) { console.error("Refusing to run as a real account. Use a TEST- account."); process.exit(1); }
const first = async (t, f = (q) => q) => (await f(admin.from(t).select("id")).limit(1).maybeSingle()).data?.id;
const emp = await first("profiles", (q) => q.eq("employee_id", "TEST-STF"));
const PAGES = process.env.ONLY ? process.env.ONLY.split(",") : ["/today", "/tasks", "/tasks/new", "/calendar", "/projects", "/projects/new", "/meetings", "/meetings/new", "/issues", "/issues/new", "/issues/report", "/issues/types",
  "/clients", "/clients/new", "/clients/usage", "/clients/payouts", "/cs", "/cs/new", "/cs/refunds", "/cs/settings", "/cs/quality", "/team",
  "/hr/employees", "/hr/employees/" + emp, "/hr/checklists", "/hr/attendance", "/hr/attendance/sites", "/hr/leave", "/hr/leave?tab=balances", "/hr/leave/holidays", "/hr/discipline", "/performance",
  "/dashboard", "/dashboard/metrics", "/reports", "/settings", "/settings/access", "/settings/updates", "/settings/backup", "/audit", "/trash", "/profile", "/notifications"];
const PUBLIC = process.env.ONLY ? [] : ["/login", "/download", "/privacy"];
const b = await chromium.launch();
const report = [];
for (const [W, mobile] of [[360, true], [1280, false]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: mobile, hasTouch: mobile });
  const pg = await ctx.newPage();
  for (const path of PUBLIC) { await pg.goto(BASE + path, { waitUntil: "load" }); await pg.waitForTimeout(400); const r = await pg.evaluate(FIND); r.forEach((x) => report.push(`${W} ${path} :: ${x}`)); }
  const { data: p } = await admin.from("profiles").select("id, email").eq("employee_id", WHO).single();
  const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email: p.email });
  await pg.goto(`${BASE}/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
  // The link page has a Continue button (L-014); never wait for "network idle", the app polls in the background (L-015).
  await pg.click("button[type=submit]"); await pg.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 30000 });
  // A test account's first sign-in lands on the privacy notice: agree, as a new employee would (test accounts only, see WHO above).
  if (new URL(pg.url()).pathname === "/privacy") { await pg.click("section form button"); await pg.waitForURL((u) => u.pathname !== "/privacy", { timeout: 30000 }); console.error(`${WHO} agreed to the privacy notice -> ${new URL(pg.url()).pathname}`); }
  const key = (await ctx.cookies()).find((c) => c.name === "oh_device")?.value;
  for (const path of PAGES) {
    await pg.goto(BASE + path, { waitUntil: "load" }); await pg.waitForSelector("main h1", { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(400);
    if (process.env.OPEN) await pg.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    const r = await pg.evaluate(FIND); r.forEach((x) => report.push(`${W} ${path} :: ${x}`));
    // Progress as it goes (L-015), with the page heading so a hidden page ("404") is seen.
    console.error(`${W} ${path} :: ${r.length} problem(s) :: ${await pg.locator("main h1").first().textContent({ timeout: 2000 }).catch(() => "no heading")}`);
  }
  await pg.evaluate(() => fetch("/auth/signout", { method: "POST" })).catch(() => {});
  if (key) await admin.from("user_devices").delete().eq("device_key", key).eq("profile_id", p.id);
  await ctx.close();
}
await b.close();
console.log(report.length ? report.join("\n") : "PASS: all text fits its boxes");
process.exitCode = report.length ? 1 : 0;
