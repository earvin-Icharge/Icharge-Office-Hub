// Shared browser-test helper (LESSONS X-003, L-015): TEST- accounts only, exact addresses, and waits for the result itself
// (the address or the app's own element), never for a pause, "network idle" or a page "load" event.
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("dotenv").config({ path: new URL("../../.env.local", import.meta.url).pathname, quiet: true });
const { createClient } = require("@supabase/supabase-js");
export const { chromium } = require("playwright");
export const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
export const BASE = process.env.BASE || "http://localhost:3107";
import { oneAtATime } from "./one-at-a-time.mjs";

/** A test account by employee ID. Refuses anything that is not a TEST- account, or one that is switched off. */
export async function testAccount(employeeId) {
  if (!employeeId.startsWith("TEST-")) throw new Error("Tests use TEST- accounts only.");
  oneAtATime(employeeId);                                // one test per test account at a time (LESSONS L-041)
  const { data, error } = await admin.from("profiles").select("id, email, active").eq("employee_id", employeeId).single();
  if (error) throw error;
  return data;
}

/** Sign a browser page in as a test account (one-time link, then the Continue button). Returns a function that signs out and removes the test device. */
export async function signIn(ctx, pg, account) {
  if (!account.active) throw new Error(`${account.email} is switched off. Ask the owner before switching a test account on.`);
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: account.email });
  if (error) throw error;
  await pg.goto(`${BASE}/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
  await pg.click("button[type=submit]");
  await pg.waitForFunction(() => !location.pathname.startsWith("/auth"), null, { timeout: 30000 });
  if (new URL(pg.url()).pathname === "/privacy") { await pg.click("section form button"); await pg.waitForFunction(() => location.pathname !== "/privacy", null, { timeout: 30000 }); }
  const key = (await ctx.cookies()).find((c) => c.name === "oh_device")?.value;
  return async () => {
    await pg.evaluate(() => fetch("/auth/signout", { method: "POST" })).catch(() => {});
    if (key) await admin.from("user_devices").delete().eq("device_key", key).eq("profile_id", account.id);
  };
}

/** Open an exact address and wait for the app's own element. */
export async function openExact(pg, path, selector) {
  await pg.goto(BASE + path, { waitUntil: "commit" });
  await pg.waitForSelector(selector, { timeout: 20000 });
  if (new URL(pg.url()).pathname !== new URL(BASE + path).pathname) throw new Error(`Wanted ${path}, got ${new URL(pg.url()).pathname}`);
}

/**
 * Click a save button and wait for the server's own answer to that save: the address it sends the page to, with ?ok= or ?error=.
 * This is the result itself. It does not depend on the page redrawing (see redrawn() and scripts/e2e/save-redraw.mjs, LESSONS L-025).
 */
export async function clickAndWaitResult(pg, selector) {
  const answer = pg.waitForResponse((r) => r.request().method() === "POST" && r.headers()["x-action-redirect"] !== undefined, { timeout: 30000 });
  await pg.click(selector);
  const to = (await answer).headers()["x-action-redirect"].replace(/;(push|replace)$/, "");
  return new URL(to, BASE).searchParams;
}

/** After a save: true when the page itself shows the green "saved" line or the red reason without a reload. */
export async function redrawn(pg, ms = 8000) {
  return pg.locator("p[role=status], p[role=alert]").first().waitFor({ timeout: ms }).then(() => true, () => false);
}

/**
 * The text of everything a selector matches, as a list. Stops the test when one of them is not on screen (for example inside a closed
 * fold): text that is not shown reads as empty and makes a right page look wrong. Open the fold first, then read (LESSONS L-044).
 */
export async function seenText(pg, selector) {
  const all = pg.locator(selector), out = [];
  for (let i = 0; i < await all.count(); i++) {
    if (!(await all.nth(i).isVisible())) throw new Error(`STOP: "${selector}" is not on screen (inside a closed fold?). Open it first, then read it.`);
    out.push(await all.nth(i).innerText());
  }
  return out;
}

/**
 * Which of the things a selector matches reach outside a box, as a list of names (empty list = all inside). Only things that are
 * shown count: a hidden box (type=hidden, or inside a closed fold) has no place on the page and reads as "outside" (LESSONS L-044).
 * Stops the test when nothing shown matches, so a check cannot pass or fail on nothing.
 */
export async function outsideOf(pg, itemsSelector, boxSelector) {
  const box = pg.locator(boxSelector);
  if (await box.count() !== 1 || !(await box.isVisible())) throw new Error(`STOP: the box "${boxSelector}" is not on screen exactly once.`);
  const c = await box.boundingBox(), all = pg.locator(itemsSelector), out = [];
  let seen = 0;
  for (let i = 0; i < await all.count(); i++) {
    const el = all.nth(i);
    if (!(await el.isVisible())) continue;
    seen++;
    const r = await el.boundingBox();
    if (r.x < c.x - 1 || r.x + r.width > c.x + c.width + 1) out.push(await el.evaluate((x) => `${x.tagName.toLowerCase()}${x.getAttribute("name") ? `[name=${x.getAttribute("name")}]` : ""}`));
  }
  if (!seen) throw new Error(`STOP: nothing shown matches "${itemsSelector}" (inside a closed fold?). Open it first.`);
  return out;
}

/**
 * For the before/after check at the end of a test on the live database (LESSONS L-052): real people work while a test runs, so a plain
 * count of a table before and after proves nothing (seen 16 Dec 2026: two real projects were made during a test, and the count "failed").
 * standing() notes every row of a table with its last-change time; sinceThen() says how many of the rows that stood before were changed or
 * removed, and how many rows are new. A test may only ever add and remove its own made-up rows, so "changed" must be 0; rows added by real
 * people are fine. When "changed" is not 0 nobody can tell who did it: the test says RUN AGAIN, it does not say PASS or FAIL.
 */
export async function standing(table, key = "id", mark = "updated_at") {
  const out = new Map();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from(table).select(`${key}, ${mark}`).order(key).range(from, from + 999);
    if (error) throw error;
    for (const r of data) out.set(String(r[key]), String(r[mark]));
    if (data.length < 1000) return out;
  }
}
export function sinceThen(before, after) {
  return { changed: [...before].filter(([k, v]) => after.get(k) !== v).length, added: [...after.keys()].filter((k) => !before.has(k)).length };
}
