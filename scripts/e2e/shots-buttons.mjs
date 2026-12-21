// Builder helper (version 1.0.30, owner's request "a darker green for comfort viewing"): screenshots of the main pages at 360 and
// 1000 px, and a count of the buttons and tags in dark green, and of anything still lime on the page (must be 0, since 1.0.32). Presses nothing.
// Run against a local build:  SHOTS=<folder> node scripts/e2e/shots-buttons.mjs      Signs in as TEST-LDR (ask the owner first).
import { chromium, openExact, signIn, testAccount } from "./helper.mjs";
const S = process.env.SHOTS, ldr = await testAccount("TEST-LDR");
if (!S) throw new Error("Give SHOTS=<folder for the screenshots>.");
const PAGES = [["/dashboard", "main h1"], ["/today", "main h1"], ["/tasks", "main h1"], ["/tasks/new", "main form"], ["/dashboard/rentals", "[data-story]"], ["/clients", "main h1"]];
let bad = 0;
const b = await chromium.launch();
for (const W of [360, 1000]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage(); const out = await signIn(ctx, pg, ldr);
  try {
    for (const [path, wait] of PAGES) {
      await openExact(pg, path, wait);
      const [dark, lime] = await pg.evaluate(() => {
        const fill = (e) => getComputedStyle(e).backgroundColor, ink = (e) => getComputedStyle(e).color;
        const all = [...document.querySelectorAll("main a, main button, main span")].filter((e) => !e.closest("[aria-hidden], [role=img]") && e.textContent.trim() !== "");   // chart bars keep their greens
        // Since 1.0.32 no lime at all on the light pages: no fill, no edge, no text (charts included).
        const LIME = "rgb(143, 210, 32)", st = (e) => getComputedStyle(e);
        const anyLime = [...document.querySelectorAll("main *")].filter((e) => [st(e).backgroundColor, st(e).borderTopColor, st(e).borderLeftColor, st(e).color].includes(LIME)).length;
        return [all.filter((e) => fill(e) === "rgb(47, 107, 10)" && ink(e) === "rgb(255, 255, 255)").length, anyLime];
      });
      console.log(`${lime === 0 ? "PASS" : "FAIL"}  ${W} ${path}: ${dark} dark green with white text, ${lime} things still lime`); if (lime) bad++;
      await pg.screenshot({ path: `${S}/${path.replace(/\//g, "_")}-${W}.png` });
    }
  } finally { await out(); await ctx.close(); }
}
await b.close();
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
