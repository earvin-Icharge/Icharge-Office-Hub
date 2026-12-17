// Builder check (LESSONS L-010 to L-012): every page, on a 360 px phone and a 1280 px computer, for text cut off or
// spilling out of its box, and fields or buttons pushed past the edge of their card.
// Run against a local build:  npm run build && npx next start -p 3107   then
//   node scripts/check-text-fits.mjs            (all pages)
//   OPEN=1 ONLY=/settings,/hr/checklists node scripts/check-text-fits.mjs   (with every Edit section opened)
// Self-test of the scan (no sign-in):  SELFTEST=1 node scripts/check-text-fits.mjs
// Signs in as a TEST- account (WHO=TEST-LDR for Leader-only pages) with the service key from .env.local and removes its test device afterwards.
import { createRequire } from "module";
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
require("dotenv").config({ path: new URL("../.env.local", import.meta.url).pathname, quiet: true });
const { createClient } = require("@supabase/supabase-js");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3107";
// Tests never act as a real person (LESSONS: use the marked test accounts). Leader-only pages need WHO set to a test Leader account.
const WHO = process.env.WHO || "TEST-HR";
if (!WHO.startsWith("TEST-")) { console.error("Refusing to run as a real account. Use a TEST- account."); process.exit(1); }
if (!process.env.SELFTEST) { const { oneAtATime } = await import("./e2e/one-at-a-time.mjs"); try { oneAtATime(WHO); } catch (e) { console.error(e.message); process.exit(1); } }   // one test per test account at a time (LESSONS L-041)
const first = async (t, f = (q) => q) => (await f(admin.from(t).select("id")).limit(1).maybeSingle()).data?.id;
const emp = await first("profiles", (q) => q.eq("employee_id", "TEST-STF"));
const PAGES = process.env.ONLY ? process.env.ONLY.split(",") : ["/today", "/tasks", "/tasks/new", "/calendar", "/projects", "/projects/new", "/meetings", "/meetings/new", "/issues", "/issues/new", "/issues/report", "/issues/types",
  "/clients", "/clients/new", "/clients/usage", "/clients/payouts", "/cs", "/cs/new", "/cs/refunds", "/cs/settings", "/cs/quality", "/team",
  "/hr/employees", "/hr/employees/" + emp, "/hr/checklists", "/hr/attendance", "/hr/attendance/sites", "/hr/leave", "/hr/leave?tab=balances", "/hr/leave/holidays", "/hr/discipline", "/performance",
  "/dashboard", "/dashboard/metrics", "/reports", "/settings", "/settings/access", "/settings/updates", "/settings/backup", "/audit", "/trash", "/profile", "/notifications"];
const PUBLIC = process.env.ONLY ? [] : ["/login", "/download", "/privacy"];
// Places where a text is shortened with "…" on purpose, because the same page shows it in full: page -> the shortened elements.
// Everywhere else a text that does not fit its box is a finding, with or without "…".
const SHORT_ON_PURPOSE = { "/calendar": "main span.truncate" }; // month grid chips; the day's panel beside the grid has the whole title
const FIND = (shortOk) => {
  const out = [];
  const vis = (el) => { const d = el.closest("details:not([open])"); if (d && !el.closest("summary")) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const label = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}`;
  const canvas = document.createElement("canvas").getContext("2d");
  // 1. fields whose text is cut
  for (const el of document.querySelectorAll("main input, main select, main textarea, body > div input")) {
    if (!vis(el) || ["checkbox", "radio", "hidden", "date", "time", "datetime-local", "month", "file"].includes(el.type)) continue;
    if (el.tagName === "TEXTAREA") { if (el.value && el.scrollHeight > el.clientHeight + 2) out.push(`TEXTAREA CUT ${label(el)} "${el.value.slice(0, 40)}" needs ${el.scrollHeight}px tall has ${el.clientHeight}px`); continue; }
    const s = getComputedStyle(el); canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text = el.tagName === "SELECT" ? el.options[el.selectedIndex]?.text ?? "" : el.value || el.placeholder || "";
    const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (el.tagName === "SELECT" ? 20 : 0);
    const w = canvas.measureText(text).width;
    if (text && w > room + 2) out.push(`FIELD CUT ${label(el)} "${text.slice(0, 50)}" needs ${Math.round(w)}px has ${Math.round(room)}px`);
  }
  // 1b. boxes (fields, buttons) pushed past the edge of the card they sit in
  const cardOf = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if ((s.borderLeftWidth !== "0px" && s.borderLeftStyle !== "none") || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent")) return e; } return null; };
  for (const el of document.querySelectorAll("main input, main select, main textarea, main button, main a")) {
    if (!vis(el) || el.type === "hidden" || el.classList.contains("sr-only")) continue;
    const c = cardOf(el); if (!c) continue;
    const cs = getComputedStyle(c); if (/(auto|scroll)/.test(cs.overflowX)) continue;
    const r = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
    if (r.right > cr.right + 1.5) out.push(`BOX PAST EDGE ${label(el)} "${(el.value || el.textContent || "").trim().slice(0, 30)}" by ${Math.round(r.right - cr.right)}px`);
  }
  // 2. text spilling out of the nearest box (border or background)
  const box = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if ((s.borderLeftWidth !== "0px" && s.borderLeftStyle !== "none") || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") || /(auto|scroll|hidden)/.test(s.overflowX)) return e; } return null; };
  const walker = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const txt = n.textContent.trim(); if (!txt) continue;
    const el = n.parentElement; if (!el || !vis(el)) continue;
    if (el.closest(".sr-only")) continue; // a label for screen readers only: it is not on screen (same as 1b above)
    const b = box(el); if (!b) continue;
    if (shortOk && b.matches(shortOk) && getComputedStyle(b).overflowX === "hidden" && getComputedStyle(b).textOverflow === "ellipsis") continue; // shortened with "…" on purpose (see SHORT_ON_PURPOSE)
    const bs = getComputedStyle(b); if (/(auto|scroll)/.test(bs.overflowX) && b.scrollWidth > b.clientWidth) continue; // sideways-scroll tables are fine
    const range = document.createRange(); range.selectNodeContents(n);
    const br = b.getBoundingClientRect();
    for (const r of range.getClientRects()) {
      if (r.width === 0) continue;
      if (r.right > br.right + 1.5 || r.left < br.left - 1.5) {
        const key = txt.slice(0, 40); if (seen.has(key)) break; seen.add(key);
        out.push(`TEXT OUT "${txt.slice(0, 50)}" in <${b.tagName.toLowerCase()} class="${String(b.className).slice(0, 50)}"> by ${Math.round(Math.max(r.right - br.right, br.left - r.left))}px`);
        break;
      }
    }
    // clipped by overflow hidden without ellipsis
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "hidden" && getComputedStyle(el).textOverflow !== "ellipsis" && !seen.has("c" + txt.slice(0, 40))) {
      seen.add("c" + txt.slice(0, 40)); out.push(`TEXT CLIPPED "${txt.slice(0, 50)}" in <${el.tagName.toLowerCase()}>`);
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`PAGE WIDER THAN SCREEN ${document.documentElement.scrollWidth}/${innerWidth}`);
  return out;
};
// Stamp for the release guard (LESSONS L-010, repeat of 16 Dec 2026): a whole-app run by the Test Leader with no finding, on pages
// that are all saved in git, is written down with the pages' version in git. scripts/db-apply.sh asks for it before a release note
// is applied, so the scan cannot be left for after publishing. Pages with unsaved changes get no stamp.
const ROOT = new URL("..", import.meta.url).pathname;
const git = (cmd) => execSync(`git -C "${ROOT}" ${cmd}`, { encoding: "utf8" }).trim();
const stampText = () => (git("status --porcelain -- src messages") ? null : `${git("rev-parse HEAD:src")} ${git("rev-parse HEAD:messages")}`);
const b = await chromium.launch();
// Self-test of the scan itself, no sign-in and no server:  SELFTEST=1 node scripts/check-text-fits.mjs
// Made-up markup proves the scan still finds a real spill and a real cut, and leaves alone only what is right on screen.
if (process.env.SELFTEST) {
  const pg = await (await b.newContext({ viewport: { width: 360, height: 600 } })).newPage();
  const dots = "display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  await pg.setContent(`<main><div style="width:200px;border:1px solid #000;padding:4px;font:14px sans-serif">
    <label class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap">Label for screen readers only</label>
    <span class="truncate" style="${dots};background:#ddf">A title shortened with three dots on purpose here</span>
    <span class="other" style="${dots};background:#dfd">A name with three dots where it is not allowed</span>
    <p style="white-space:nowrap;margin:0">A line that really runs out of its card and must be found</p>
    <div style="overflow:hidden"><span style="white-space:nowrap">A line cut off without dots that must be found too</span></div>
  </div></main>`);
  const withList = await pg.evaluate(FIND, "main span.truncate"), without = await pg.evaluate(FIND, null);
  const has = (r, w) => r.some((x) => x.includes(w));
  const checks = [
    ["leaves alone a label for screen readers (not on screen)", !has(withList, "screen readers")],
    ["leaves alone a text shortened on purpose on a listed page", !has(withList, "on purpose")],
    ["finds the same shortened text on a page that is not listed", has(without, "on purpose")],
    ["finds a shortened text in a place that is not listed", has(withList, "not allowed")],
    ["finds a line that runs out of its card", has(withList, "really runs out")],
    ["finds a line cut off without dots", has(withList, "cut off without")],
    ["the stamp is the pages' version in git, or nothing while pages have unsaved changes", (() => { const dirty = !!git("status --porcelain -- src messages"), st = stampText(); return dirty ? st === null : /^[0-9a-f]{40} [0-9a-f]{40}$/.test(st) && st === `${git("rev-parse HEAD:src")} ${git("rev-parse HEAD:messages")}`; })()],
  ];
  for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  const bad = checks.filter(([, ok]) => !ok).length;
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  await b.close(); process.exit(bad ? 1 : 0);
}
const report = [];
let noHeading = 0;
for (const [W, mobile] of [[360, true], [1280, false]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: mobile, hasTouch: mobile });
  const pg = await ctx.newPage();
  for (const path of PUBLIC) { await pg.goto(BASE + path, { waitUntil: "load" }); await pg.waitForTimeout(400); const r = await pg.evaluate(FIND, null); r.forEach((x) => report.push(`${W} ${path} :: ${x}`)); }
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
    const r = await pg.evaluate(FIND, SHORT_ON_PURPOSE[path] ?? null); r.forEach((x) => report.push(`${W} ${path} :: ${x}`));
    // Progress as it goes (L-015), with the page heading so a hidden page ("404") is seen.
    const heading = await pg.locator("main h1").first().textContent({ timeout: 2000 }).catch(() => "no heading");
    if (heading === "no heading") noHeading++;
    console.error(`${W} ${path} :: ${r.length} problem(s) :: ${heading}`);
  }
  await pg.evaluate(() => fetch("/auth/signout", { method: "POST" })).catch(() => {});
  if (key) await admin.from("user_devices").delete().eq("device_key", key).eq("profile_id", p.id);
  await ctx.close();
}
await b.close();
if (noHeading) report.push(`${noHeading} page(s) showed no heading: the sign-in was lost or a page is hidden, so this run proves nothing (L-041)`);
console.log(report.length ? report.join("\n") : "PASS: all text fits its boxes");
if (!report.length && !process.env.ONLY && !process.env.OPEN && WHO === "TEST-LDR") {
  const st = stampText();
  if (st) { writeFileSync(`${ROOT}.text-fit-scan`, `${st} ${WHO} ${new Date().toISOString()}\n`); console.log("Stamp written for the release guard (.text-fit-scan)."); }
  else console.log("No stamp: src/ or messages/ have changes that are not saved in git. Save them, then run the scan again.");
}
process.exitCode = report.length ? 1 : 0;
