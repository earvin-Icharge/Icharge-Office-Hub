// Builder helper (LESSONS L-010, repeat of 14 Dec 2026): screenshots of the Customer service list and the Leader's project list at
// in-between screen widths, where the text-fit scan (360 and 1280 px) does not look. It prints whether a page scrolls sideways and
// whether the table or the cards show. It only opens pages; it presses nothing.
// Run against a local build:  SHOTS=<folder> node scripts/e2e/shots-cs-widths.mjs      Signs in as TEST-LDR (ask the owner first).
import { chromium, openExact, signIn, testAccount } from "./helper.mjs";
const S = process.env.SHOTS, ldr = await testAccount("TEST-LDR");
if (!S) throw new Error("Give SHOTS=<folder for the screenshots>.");
const b = await chromium.launch();
for (const W of [1000, 1180]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage(); const out = await signIn(ctx, pg, ldr);
  try {
    await openExact(pg, "/cs?tab=all", "[data-cs-list]");
    await pg.locator("[data-cs-list]").screenshot({ path: `${S}/cs-${W}.png` });
    console.log(W, "cs sideways:", await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), "table visible:", await pg.locator("[data-cs-table]").isVisible());
    await openExact(pg, "/today", "[data-leader-projects]");
    await pg.locator("[data-leader-projects]").screenshot({ path: `${S}/projects-${W}.png` });
    console.log(W, "today sideways:", await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
  } finally { await out(); await ctx.close(); }
}
await b.close();
