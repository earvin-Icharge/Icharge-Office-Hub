// Builder test: the Excel reader and the rental-file reader behind Dashboard > Business figures.
// Run:  npx tsx scripts/tests/rental-reader.ts
// It builds a small Excel file with made-up orders (no real data), reads it back and compares exact values.
// Optional, with the real export (never saved in the repo):  REAL=<file.xlsx> EXPECT=<rows.json> npx tsx scripts/tests/rental-reader.ts
// where rows.json is the same sheet read by another program (a list of rows, each a list of cells).
import { readFileSync } from "fs";
import { strToU8 } from "fflate";
import { MissingColumnError, readRentalFile } from "../../src/lib/rental-file";
import { NotExcelError, readSheet } from "../../src/lib/xlsx-read";
import { SAMPLE, makeXlsx } from "./rental-sample.mjs";

let bad = 0;
const check = (name: string, ok: boolean, got: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${typeof got === "string" ? got : JSON.stringify(got)}]` : ""}`); if (!ok) bad++; };

const sheet = readSheet(makeXlsx(SAMPLE, ["F2", "A3"], 2));
check("reader: 5 lines with data and 1 empty line", sheet.rows.length === 6 && sheet.rows[3].length === 0, sheet.rows.length);
check("reader: Excel row numbers kept across the empty line", sheet.lines.join(",") === "1,2,3,4,5,6", sheet.lines.join(","));
check("reader: inline text with & < > and quotes", sheet.rows[1][5] === 'TEST Mall <A> & Co - "Lobby"', sheet.rows[1][5]);
check("reader: the same text from the shared list", sheet.rows[1][7] === 'TEST Mall <A> & Co - "Lobby"', sheet.rows[1][7]);
check("reader: text in two parts, with ñ and Chinese", sheet.rows[2][5] === "TESTClinic ñ 诊所", sheet.rows[2][5]);
check("reader: numbers stay numbers", sheet.rows[1][11] === 58 && sheet.rows[1][15] === 40.6, [sheet.rows[1][11], sheet.rows[1][15]]);
check("reader: a cell left out and an empty cell are both nothing", sheet.rows[1][16] == null && sheet.rows[1][17] == null && sheet.rows[2][8] == null);
check("reader: empty text is empty text", sheet.rows[2][7] === "", JSON.stringify(sheet.rows[2][7]));

const f = readRentalFile(sheet);
check("rental file: 4 orders, the empty line is skipped", f.rows.length === 4, f.rows.length);
check("rental file: Excel line numbers for the messages", f.rows.map((r) => r.n).join(",") === "2,3,5,6", f.rows.map((r) => r.n).join(","));
check("rental file: first and last order", f.first === "2001-01-05 09:15:00" && f.last === "2001-01-08 12:00:00", [f.first, f.last]);
const [a, b, c, d] = f.rows;
check("rental file: spaces cut, duration in seconds", a.src === "APP" && a.state === "Completed" && a.dur === 34 * 60 + 59 && b.dur === 26 * 3600 + 1, [a.src, a.state, a.dur, b.dur]);
check("rental file: both serial-number columns, in their order", a.sn === "T9000001" && a.rsn === "T9000001" && b.sn === "T9000002" && b.rsn === "", [a.sn, a.rsn, b.sn, b.rsn]);
check("rental file: amounts and shares", a.amt === 58 && a.paid === 58 && a.plat === 40.6 && a.br === 17.4 && a.ag1 === null && b.div === null, [a.amt, a.paid, a.plat, a.br, a.ag1, b.div]);
check("rental file: both agent-share columns, rounded to centavos", d.div === 2.9 && d.ag1 === 1.4 && d.ag2 === 0.05, [d.div, d.ag1, d.ag2]);
check("rental file: no source and no staff stay empty", c.src === "" && c.staff === "" && c.site === "", [c.src, c.staff, c.site]);
check("rental file: a true Excel date becomes the same text form", d.at === "2001-01-08 12:00:00", d.at);

const moved = SAMPLE.map((r) => [r[19], ...r.slice(0, 19), "extra"]);
moved[0][20] = "A new column";
const g = readRentalFile(readSheet(makeXlsx(moved)));
check("rental file: columns found by name when they move or one is added", JSON.stringify(g.rows.map((r) => ({ ...r, n: 0 }))) === JSON.stringify(f.rows.map((r) => ({ ...r, n: 0 }))));
let missing = "";
try { readRentalFile(readSheet(makeXlsx(SAMPLE.map((r) => r.filter((_, i) => i !== 12))))); } catch (e) { missing = e instanceof MissingColumnError ? e.column : String(e); }
check("rental file: a missing column is named", missing === "Payment amount", missing);
let second = "";
try { readRentalFile(readSheet(makeXlsx(SAMPLE.map((r) => r.filter((_, i) => i !== 8))))); } catch (e) { second = e instanceof MissingColumnError ? e.column : String(e); }
check("rental file: a missing second serial-number column is named", second === "Station SN", second);
let notExcel = false;
try { readSheet(strToU8("month,business,metric,value\n2026-12,icharge,rentals_per_day,40\n")); } catch (e) { notExcel = e instanceof NotExcelError; }
check("reader: a file that is not Excel is refused cleanly", notExcel);

if (process.env.REAL && process.env.EXPECT) {
  const t0 = Date.now();
  const real = readSheet(new Uint8Array(readFileSync(process.env.REAL)));
  const ms = Date.now() - t0;
  const want = JSON.parse(readFileSync(process.env.EXPECT, "utf8")) as (string | number | null)[][];
  let diff = 0, cells = 0; let firstDiff = "";
  for (let i = 0; i < Math.max(real.rows.length, want.length); i++) for (let j = 0; j < 20; j++) {
    cells++;
    const x = real.rows[i]?.[j] ?? null, y = want[i]?.[j] ?? null;
    if (x !== y && !(typeof x === "number" && typeof y === "number" && Math.abs(x - y) < 1e-9)) { if (!diff++) firstDiff = `row ${i + 1} col ${j + 1}: ${JSON.stringify(x)} / ${JSON.stringify(y)}`; }
  }
  check(`real file: ${real.rows.length} rows read in ${ms} ms, every one of ${cells} cells equal to the other program's`, diff === 0 && real.rows.length === want.length, diff ? `${diff} differ, first ${firstDiff}` : "");
  const rf = readRentalFile(real);
  const sum = (k: "amt" | "paid") => Math.round(rf.rows.reduce((s, r) => s + (r[k] ?? 0), 0) * 100) / 100;
  console.log(`      real file: ${rf.rows.length} orders, ${rf.first} to ${rf.last}, order amount ${sum("amt")}, paid ${sum("paid")}, no duration ${rf.rows.filter((r) => r.dur == null).length}`);
}
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
