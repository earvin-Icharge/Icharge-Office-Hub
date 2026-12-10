import { strFromU8, unzipSync } from "fflate";

/**
 * Reads the first sheet of an Excel file (.xlsx) into rows of cells. It runs in the browser, so a big file never has to be
 * sent whole to the server (the rental order file is about 3 MB zipped and 16 MB unzipped).
 * Only what a data export needs: text, numbers, shared and inline text. No formulas, styles or dates-as-styles.
 */
export type Cell = string | number | null;
export type Sheet = { rows: Cell[][]; lines: number[] };   // lines[i] = the Excel row number of rows[i]

export class NotExcelError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** XML text to plain text: &amp; and friends, and Excel's own _x000D_ style codes. */
function plain(s: string): string {
  if (s.includes("&")) s = s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e]);
  if (s.includes("_x")) s = s.replace(/_x([0-9a-fA-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return s;
}
/** All the text inside one string item: its <t> parts joined, without the phonetic guide (<rPh>). */
function textOf(xml: string): string {
  if (xml.includes("rPh")) xml = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "");
  let out = "";
  for (const m of xml.matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)) out += m[1] ?? "";
  return plain(out);
}
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
/** "C7" -> 2 (column C). */
function columnOf(ref: string): number {
  let n = 0;
  for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); }
  return n - 1;
}

export function readSheet(file: Uint8Array): Sheet {
  let small: Record<string, Uint8Array>;
  try { small = unzipSync(file, { filter: (f) => f.name === "xl/workbook.xml" || f.name === "xl/_rels/workbook.xml.rels" }); }
  catch { throw new NotExcelError("not a zip"); }
  if (!small["xl/workbook.xml"]) throw new NotExcelError("no workbook");
  // The first sheet in the workbook's own order, through its link list.
  const firstId = /<(?:\w+:)?sheet\b[^>]*?\sr:id="([^"]+)"/.exec(strFromU8(small["xl/workbook.xml"]))?.[1];
  let path = "xl/worksheets/sheet1.xml";
  if (firstId && small["xl/_rels/workbook.xml.rels"]) {
    for (const m of strFromU8(small["xl/_rels/workbook.xml.rels"]).matchAll(/<Relationship\b[^>]*>/g)) {
      if (attr(m[0], "Id") === firstId) { const t = attr(m[0], "Target") ?? ""; path = t.startsWith("/") ? t.slice(1) : `xl/${t}`; }
    }
  }
  const big = unzipSync(file, { filter: (f) => f.name === path || f.name === "xl/sharedStrings.xml" });
  if (!big[path]) throw new NotExcelError("no sheet");

  const shared: string[] = [];
  if (big["xl/sharedStrings.xml"]) {
    for (const m of strFromU8(big["xl/sharedStrings.xml"]).matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)) shared.push(m[1] ? textOf(m[1]) : "");
  }

  const xml = strFromU8(big[path]);
  const rows: Cell[][] = [];
  const lines: number[] = [];
  const rowTag = /<((?:\w+:)?)row\b([^>]*?)(\/?)>/g;
  const cellTag = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
  let line = 0;
  for (let m = rowTag.exec(xml); m; m = rowTag.exec(xml)) {
    line = Number(attr(m[2], "r")) || line + 1;
    const row: Cell[] = [];
    if (!m[3]) {
      const end = xml.indexOf(`</${m[1]}row>`, rowTag.lastIndex);
      if (end < 0) break;
      const body = xml.slice(rowTag.lastIndex, end);
      rowTag.lastIndex = end;
      let next = 0;
      cellTag.lastIndex = 0;
      for (let c = cellTag.exec(body); c; c = cellTag.exec(body)) {
        const ref = attr(c[1], "r");
        const col = ref ? columnOf(ref) : next;
        next = col + 1;
        const inner = c[2];
        if (inner === undefined) continue;
        const type = attr(c[1], "t") ?? "n";
        let value: Cell = null;
        if (type === "inlineStr") value = textOf(inner);
        else {
          const v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1];
          if (v !== undefined && v !== "") {
            if (type === "s") value = shared[Number(v)] ?? null;
            else if (type === "n") { const n = Number(v); value = Number.isFinite(n) ? n : null; }
            else if (type === "e") value = null;
            else value = plain(v);                       // "str" (text from a formula), "b", "d"
          }
        }
        while (row.length < col) row.push(null);
        row[col] = value;
      }
    }
    rows.push(row);
    lines.push(line);
  }
  return { rows, lines };
}
