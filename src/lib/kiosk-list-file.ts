import type { Cell, Sheet } from "./xlsx-read";
import { MissingColumnError } from "./rental-file";

/**
 * The back office's kiosk list ("Stations" export), turned into the lines the database keeps (owner's request, 11 Dec 2026).
 * The model follows from the slots and, for 12 slots, from the screen ("Type" 1 = with a screen, 0 = without); the database works it out.
 * Columns are matched by name (spaces and capitals do not matter), so a moved or added column does not break the upload.
 */
export type KioskLine = { n: number; sn: string; slots: number | string; screen: number | string; site: string; status: string };
export type KioskListFile = { rows: KioskLine[]; withScreen: number; withoutScreen: number };

const COLUMNS: [keyof KioskLine, string][] = [["sn", "Station SN"], ["slots", "Slots"], ["screen", "Type"], ["site", "Merchant name"], ["status", "Station Status"]];
const key = (v: Cell) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.\s]+$/, "");
const text = (v: Cell) => (v == null ? "" : String(v).trim());
/** A whole number, or the cell as written: never a guess, so the database names the line. */
function whole(v: Cell): number | string {
  const n = typeof v === "number" ? v : /^\d+(\.0+)?$/.test(text(v)) ? Number(text(v)) : NaN;
  return Number.isInteger(n) ? n : text(v);
}

export function readKioskList(sheet: Sheet): KioskListFile {
  const head = (sheet.rows[0] ?? []).map(key);
  const at = {} as Record<keyof KioskLine, number>;
  for (const [field, name] of COLUMNS) {
    const found = head.indexOf(key(name));
    if (found < 0) throw new MissingColumnError(name);
    at[field] = found;
  }
  const rows: KioskLine[] = [];
  let withScreen = 0, withoutScreen = 0;
  for (let i = 1; i < sheet.rows.length; i++) {
    const c = sheet.rows[i];
    if (!c.some((v) => v != null && String(v).trim() !== "")) continue;      // an empty line
    const g = (f: keyof KioskLine) => c[at[f]] ?? null;
    const screen = whole(g("screen"));
    if (screen === 1) withScreen++; else if (screen === 0) withoutScreen++;
    rows.push({ n: sheet.lines[i], sn: text(g("sn")), slots: whole(g("slots")), screen, site: text(g("site")), status: text(g("status")) });
  }
  return { rows, withScreen, withoutScreen };
}
