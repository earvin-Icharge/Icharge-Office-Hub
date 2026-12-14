// Builder helper: pictures of the files card on given pages, at 360 and 1280 px, to look at by eye (LESSONS L-010). It presses nothing.
// Run against a local build:  PAGES=/tasks/<id>,/projects/<id> SHOTS=<folder> node scripts/e2e/shots-files.mjs      Signs in as TEST-LDR only.
import { chromium, openExact, signIn, testAccount } from "./helper.mjs";
const ldr = await testAccount("TEST-LDR");
const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const out = await signIn(ctx, pg, ldr);
    try {
      for (const [i, path] of process.env.PAGES.split(",").entries()) {
        await openExact(pg, path, "[data-file-list]");
        const card = pg.locator("section", { has: pg.locator("[data-file-list]") }).last();
        await card.screenshot({ path: `${process.env.SHOTS}/files-card-${i}-${W}.png` });
        console.log(W, path, "lines:", await card.locator("[data-file-list] > li").count(), "help:", await card.locator("[data-file-help]").count());
      }
    } finally { await out(); await ctx.close(); }
  }
} finally { await b.close(); }
