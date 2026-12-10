// Builder self-test of the text-fit scan's rules (scripts/text-fits-find.mjs). Needs no sign-in, no build and no database:
// it draws a small page of known cases and checks what the scan reports for each.
//   node scripts/e2e/text-fits-selftest.mjs      must print ALL PASS
// Why: labels for screen readers only (Tailwind "sr-only": a 1 px box that nobody sees) were reported as cut text.
// The scan skips them now, and this test proves that it still reports a real cut label, also one that carries the
// sr-only class but is shown again (for example "sr-only sm:not-sr-only" on a wider screen).
// The same for the one place where the owner chose shortened titles (calendar day squares, 10 Dec 2026): the mark
// data-short="by-design" is accepted only where the title really ends with "…"; without the mark it is still reported.
import { createRequire } from "module";
import { FIND } from "../text-fits-find.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

// Tailwind 4's own two rules, copied as built into the app's stylesheet.
const CSS = `
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border-width:0}
.not-sr-only{position:static;width:auto;height:auto;padding:0;margin:0;overflow:visible;clip-path:none;white-space:normal}
.cut{display:block;width:60px;overflow:hidden;white-space:nowrap}
.truncate{display:block;width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.card{width:80px;border:1px solid #999}`;
// [what the case is, the page piece, must the scan report it?]
const CASES = [
  ["a label for screen readers only", `<form><label class="sr-only" for="s">Alpha hidden label</label><select id="s"><option>One</option></select></form>`, "Alpha hidden label", false],
  ["text inside a screen-reader-only element", `<p><span class="sr-only"><b>Bravo nested hidden words</b></span>Seen</p>`, "Bravo nested hidden words", false],
  ["a real label that is cut off", `<label class="cut">Charlie real label that is cut off</label>`, "Charlie real label that is cut off", true],
  ["an sr-only label that is shown again, and cut off", `<label class="sr-only not-sr-only cut">Delta shown again and cut off</label>`, "Delta shown again and cut off", true],
  ["text spilling out of its card", `<div class="card"><span style="white-space:nowrap">Echo spilling out of its card</span></div>`, "Echo spilling out of its card", true],
  ["a title shortened with … that the owner approved (marked data-short=\"by-design\")", `<span class="truncate" data-short="by-design">Golf approved short title here</span>`, "Golf approved short title here", false],
  ["a title shortened with … that nobody approved (no mark)", `<span class="truncate">Hotel short title without a mark</span>`, "Hotel short title without a mark", true],
  ["a marked title that is cut off without …", `<span class="cut" data-short="by-design">India marked but cut with no dots</span>`, "India marked but cut with no dots", true],
  ["text that fits", `<div class="card" style="width:300px">Foxtrot fits</div>`, "Foxtrot fits", false],
];

const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 360, height: 800 } });
await pg.setContent(`<!doctype html><style>${CSS}</style><main style="width:320px;font:16px sans-serif">${CASES.map((c) => c[1]).join("\n")}</main>`);
const found = await pg.evaluate(FIND);
await b.close();
let bad = 0;
for (const [name, , text, mustReport] of CASES) {
  const hits = found.filter((x) => x.includes(text));
  const ok = mustReport ? hits.length > 0 : hits.length === 0;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${mustReport ? "reported" : "not reported"}${ok ? "" : `  [scan said: ${hits.join(" | ") || "nothing"}]`}`);
  if (!ok) bad++;
}
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exitCode = bad ? 1 : 0;
