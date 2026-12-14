// Builder self-test of seenText() and outsideOf() in the test helper (LESSONS L-044): seenText() must stop a test that reads text
// inside a closed fold, and hand back the text once the fold is open; outsideOf() must measure only what is shown. Needs no sign-in and no server: it draws its own small page.
// Run:  node scripts/e2e/seen-text.mjs
import { chromium, outsideOf, seenText } from "./helper.mjs";
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const b = await chromium.launch();
try {
  const pg = await b.newPage();
  await pg.setContent(`<p data-top>TEST on screen</p><details><summary>TEST fold</summary><ul><li data-old>TEST old one</li><li data-old>TEST old two</li></ul></details>`);
  check("text on screen is read", (await seenText(pg, "[data-top]")).join() === "TEST on screen");
  const closed = await seenText(pg, "[data-old]").then((t) => `read ${JSON.stringify(t)}`, (e) => e.message);
  check("text inside a closed fold stops the test", closed.startsWith("STOP:") && closed.includes("not on screen"), closed.slice(0, 60));
  check("what a plain read gives for the closed fold (the trap): empty text", (await pg.locator("[data-old]").first().innerText()) === "");
  await pg.click("summary");
  check("after the fold is opened the text is read", (await seenText(pg, "[data-old]")).join() === "TEST old one,TEST old two");
  check("nothing matches: an empty list, no stop", (await seenText(pg, "[data-none]")).length === 0);
  // outsideOf(): only what is shown counts; a hidden box must not read as "outside its card"
  await pg.setContent(`<section data-card style="margin:40px;width:200px"><form data-f><input type="hidden" name="id" value="1"><input name="fits" style="width:150px"><details><summary>TEST</summary><input name="folded"></details></form></section>`);
  check("a hidden box and a box in a closed fold are not counted as outside", (await outsideOf(pg, "[data-f] input", "[data-card]")).length === 0);
  check("what a plain measure gives for the hidden box (the trap): no size, at the page's corner", await pg.locator("input[name=id]").evaluate((x) => x.getBoundingClientRect().width === 0 && x.getBoundingClientRect().left === 0));
  await pg.locator("input[name=fits]").evaluate((x) => { x.style.width = "400px"; });
  check("a box wider than its card is named", (await outsideOf(pg, "[data-f] input", "[data-card]")).join() === "input[name=fits]");
  const none = await outsideOf(pg, "[data-f] input[name=folded]", "[data-card]").then((t) => `read ${JSON.stringify(t)}`, (e) => e.message);
  check("nothing shown to measure stops the test", none.startsWith("STOP:"), none.slice(0, 50));
} finally { await b.close(); }
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
