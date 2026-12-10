// Made-up rental orders in the back office's own file style (no real data), and a small Excel file builder.
// Used by scripts/tests/rental-reader.ts and scripts/e2e/rental-orders.mjs. Order IDs start with 9900 (real ones start with the year)
// and the dates are in January 2001, so a test order can never be mistaken for a real one.
import { strToU8, zipSync } from "fflate";

export const HEAD = [" Order ID", " User ID", " Order Source", " Order date", " Rental duration", " Rental from", " Station SN", " Return to", " Station SN", " Power bank ID",
  " Customer service staff.", " Order amount", " Payment amount", " Order state.", " Order dividend amount.", " Platform profit amount.", " Agent share amount.", " Agent share amount.",
  " Branch share amount.", " Currency"];
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const col = (i) => (i < 26 ? String.fromCharCode(65 + i) : "A" + String.fromCharCode(65 + i - 26));

/** A small .xlsx. Text goes to the shared list, or inline for the cells named in `inline`; numbers stay numbers; null leaves the cell out. */
export function makeXlsx(rows, inline = [], emptyRowAfter = -1) {
  const shared = [];
  const sheetRows = [];
  let line = 0;
  rows.forEach((r, ri) => {
    line++;
    const cells = r.map((v, ci) => {
      const ref = `${col(ci)}${line}`;
      if (v == null) return ci % 2 ? "" : `<c r="${ref}" s="1"/>`;                                  // left out, or there but empty
      if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
      if (inline.includes(ref)) return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      let i = shared.indexOf(v); if (i < 0) i = shared.push(v) - 1;
      return `<c r="${ref}" t="s"><v>${i}</v></c>`;
    }).join("");
    sheetRows.push(`<row r="${line}" spans="1:20">${cells}</row>`);
    if (ri === emptyRowAfter) { line++; sheetRows.push(`<row r="${line}"/>`); }
  });
  const x = (s) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`);
  return zipSync({
    "[Content_Types].xml": x(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`),
    "_rels/.rels": x(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": x(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Orders" sheetId="1" r:id="rId7"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": x(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    "xl/sharedStrings.xml": x(`<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">${shared.map((s) => (s === "" ? "<si><t/></si>" : s.startsWith("RICH:") ? `<si><r><t>${esc(s.slice(5, 8))}</t></r><r><t xml:space="preserve">${esc(s.slice(8))}</t></r></si>` : `<si><t xml:space="preserve">${esc(s)}</t></si>`)).join("")}</sst>`),
    "xl/worksheets/sheet1.xml": x(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="20" width="18"/></cols><sheetData>${sheetRows.join("")}</sheetData></worksheet>`),
  });
}

/** Made-up orders in the file's own style (spaces in front, the wide colon in the duration). */
export const SAMPLE = [
  HEAD,
  ["9900000000000001", "UT0001", " APP", "2001-01-05 09:15:00", " 00 Hrs：34 Mins：59 Secs", "TEST Mall <A> & Co - \"Lobby\"", "T9000001", "TEST Mall <A> & Co - \"Lobby\"", "T9000001", "P1", "Ana", 58, 58, " Completed", 58, 40.6, null, null, 17.4, "PHP"],
  ["9900000000000002", "UT0002", " H5", "2001-01-06 23:59:59", " 26 Hrs：00 Mins：01 Secs", "RICH:TESTClinic ñ 诊所", "T9000002", "", null, "P2", "Ana/iCharge", 499, 0, " Pending payment", null, null, null, null, null, "PHP"],
  ["9900000000000003", "UT0001", null, "2001-01-07 00:00:01", " 01 Hrs：15 Mins：32 Secs", "", "T9000001", "", null, "P3", null, 29, 0, " Renting", null, null, null, null, null, "PHP"],
  ["9900000000000004", "UT0003", " APP", 36899.5, " 00 Hrs：00 Mins：07 Secs", "TEST Office", "T9000003", "TEST Office", "T9000003", "P4", "/iCharge", 0, 0, " Completed", 2.9000000000000004, 1.45, 1.4, 0.05, 0, "PHP"],
];
