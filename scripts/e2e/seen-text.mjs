// Builder self-test of seenText() in the test helper (LESSONS L-044): it must stop a test that reads text inside a closed fold,
// and hand back the text once the fold is open. Needs no sign-in and no server: it draws its own small page.
// Run:  node scripts/e2e/seen-text.mjs
import { chromium, seenText } from "./helper.mjs";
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
} finally { await b.close(); }
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
