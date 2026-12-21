// Builder script (version 1.0.33): draws the app's icon pictures in public/icons from the logo in src/app/icon.svg, so a colour change
// of the logo reaches every icon the same way. Sizes and layouts are those of the first icons: the round logo full size on a clear
// background (icon-192, icon-512), and on the dark menu green with the logo at 60% (maskable, for Android's shapes) or 75.5% (Apple).
// badge-96 (white only, for notifications) has no green and is not drawn here.   Run:  node scripts/make-icons.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");   // loaded as scripts/e2e/helper.mjs does (the pre-installed browser)
const svg = readFileSync(new URL("../src/app/icon.svg", import.meta.url), "utf8");
const FOREST = "#16210F";
const ICONS = [["icon-192", 192, null, 1], ["icon-512", 512, null, 1], ["icon-maskable-512", 512, FOREST, 308 / 512], ["apple-touch-icon", 180, FOREST, 136 / 180]];
const b = await chromium.launch();
for (const [name, size, bg, share] of ICONS) {
  const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const d = Math.round(size * share);
  await p.setContent(`<html><body style="margin:0;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${bg ?? "transparent"}">
    <div style="width:${d}px;height:${d}px">${svg.replace("<svg ", `<svg width="${d}" height="${d}" `)}</div></body></html>`);
  await p.screenshot({ path: new URL(`../public/icons/${name}.png`, import.meta.url).pathname, omitBackground: !bg });
  console.log(`drawn ${name}.png (${size} px)`);
  await p.close();
}
await b.close();
