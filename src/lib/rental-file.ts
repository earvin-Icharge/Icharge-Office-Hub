import type { Cell, Sheet } from "./xlsx-read";

/**
 * The back office's "rental order" export, turned into the lines the database keeps (owner's request, 10 Dec 2026).
 * The column names are the back office's own; they are matched by name (spaces, capitals and the dot at the end do not matter),
 * so a moved or added column does not break the upload. Two names appear twice in the file and are taken in their order.
 */
export type RentalRow = {
  n: number; id: string; user: string; src: string; at: string; dur: number | null; site: string; sn: string; rsite: string; rsn: string; pb: string; staff: string;
  amt: number | null; paid: number | null; state: string; div: number | null; plat: number | null; ag1: number | null; ag2: number | null; br: number | null; cur: string;
};
export type RentalFile = { rows: RentalRow[]; first: string | null; last: string | null };
/** Thrown with the column's name as the file writes it. */
export class MissingColumnError extends Error { constructor(public column: string) { super(column); } }

const COLUMNS: [keyof RentalRow, string, number][] = [   // field, the file's column name, which one when the name is there twice
  ["id", "Order ID", 0], ["user", "User ID", 0], ["src", "Order Source", 0], ["at", "Order date", 0], ["dur", "Rental duration", 0],
  ["site", "Rental from", 0], ["sn", "Station SN", 0], ["rsite", "Return to", 0], ["rsn", "Station SN", 1], ["pb", "Power bank ID", 0],
  ["staff", "Customer service staff", 0], ["amt", "Order amount", 0], ["paid", "Payment amount", 0], ["state", "Order state", 0],
  ["div", "Order dividend amount", 0], ["plat", "Platform profit amount", 0], ["ag1", "Agent share amount", 0], ["ag2", "Agent share amount", 1],
  ["br", "Branch share amount", 0], ["cur", "Currency", 0],
];
const key = (v: Cell) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.\s]+$/, "");
const text = (v: Cell) => (v == null ? "" : String(v).trim());
const two = (n: number) => String(n).padStart(2, "0");

/** A number of pesos, or nothing. Never a guess: text that is not a number stays text, so the database names the line. */
function money(v: Cell): number | null | string {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : String(v).trim();
}
/** "00 Hrs：34 Mins：59 Secs" -> seconds. */
function seconds(v: Cell): number | null {
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(String(v ?? ""));
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}
/** "2026-12-10 13:46:09" as written; a true Excel date (a day number) is turned into the same form. */
function when(v: Cell): string {
  if (typeof v !== "number") return text(v);
  const d = new Date(Math.round((v - 25569) * 86400) * 1000);
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
}

export function readRentalFile(sheet: Sheet): RentalFile {
  const head = (sheet.rows[0] ?? []).map(key);
  const at = {} as Record<keyof RentalRow, number>;
  for (const [field, name, which] of COLUMNS) {
    let seen = 0, found = -1;
    head.forEach((h, i) => { if (h === key(name) && found < 0 && seen++ === which) found = i; });
    if (found < 0) throw new MissingColumnError(name);
    at[field] = found;
  }
  const rows: RentalRow[] = [];
  let first: string | null = null, last: string | null = null;
  for (let i = 1; i < sheet.rows.length; i++) {
    const c = sheet.rows[i];
    if (!c.some((v) => v != null && String(v).trim() !== "")) continue;      // an empty line
    const g = (f: keyof RentalRow) => c[at[f]] ?? null;
    const date = when(g("at"));
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(date)) { if (!first || date < first) first = date; if (!last || date > last) last = date; }
    rows.push({
      n: sheet.lines[i], id: text(g("id")), user: text(g("user")), src: text(g("src")), at: date, dur: seconds(g("dur")), site: text(g("site")), sn: text(g("sn")),
      rsite: text(g("rsite")), rsn: text(g("rsn")), pb: text(g("pb")), staff: text(g("staff")),
      amt: money(g("amt")) as number | null, paid: money(g("paid")) as number | null, state: text(g("state")),
      div: money(g("div")) as number | null, plat: money(g("plat")) as number | null, ag1: money(g("ag1")) as number | null, ag2: money(g("ag2")) as number | null,
      br: money(g("br")) as number | null, cur: text(g("cur")),
    });
  }
  return { rows, first, last };
}
