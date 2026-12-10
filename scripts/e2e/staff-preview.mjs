// Builder helper: phone-size pictures of what a Staff member sees (for the owner). Reads pages only; saves nothing.
// Run against a local build:  npm run build && npx next start -p 3107   then   OUT=<folder> node scripts/e2e/staff-preview.mjs
// Signs in as TEST-STF (a test account; ask the owner before switching it on).
import { chromium, openExact, signIn, testAccount } from "./helper.mjs";
const OUT = process.env.OUT;
if (!OUT) throw new Error("Set OUT to the folder for the pictures.");
const stf = await testAccount("TEST-STF");
const PAGES = [["1-my-day", "/today"], ["2-tasks", "/tasks"], ["3-attendance", "/hr/attendance"], ["4-leave", "/hr/leave"], ["5-own-employee-page", `/hr/employees/${stf.id}`],
  ["6-performance", "/performance"], ["7-employees-list", "/hr/employees"], ["8-reports", "/reports"]];
const HIDDEN = ["/team", "/dashboard", "/settings", "/settings/access", "/audit", "/trash"];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
const signOut = await signIn(ctx, pg, stf);
for (const [name, path] of PAGES) {
  await openExact(pg, path, "main h1");
  await pg.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log(`SHOWN   ${path} :: ${(await pg.locator("main h1").first().textContent())?.trim()}`);
}
await openExact(pg, "/today", "main h1");
await pg.click("header button[aria-expanded]");
await pg.waitForSelector("div[role=dialog] nav a");
console.log(`MENU    ${(await pg.locator("div[role=dialog] nav a").allTextContents()).map((x) => x.trim()).join(" | ")}`);
await pg.screenshot({ path: `${OUT}/0-menu.png`, fullPage: true });
// Pages a Staff member must not see: the app answers with its "not found" page.
for (const path of HIDDEN) {
  await pg.goto(new URL(path, pg.url()).href, { waitUntil: "commit" });
  await pg.waitForSelector("main h1, h1");
  console.log(`HIDDEN? ${path} :: ${(await pg.locator("h1").first().textContent())?.trim()}`);
}
await signOut();
await b.close();
