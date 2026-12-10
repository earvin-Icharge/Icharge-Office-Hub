/** A long number that must stay as it is (Excel rounds numbers past 15 digits): `{ digits: "1234567890123456" }`. */
export type CsvCell = string | number | null | undefined | { digits: string };
/** CSV that Excel opens correctly (UTF-8 with BOM, quoted cells). */
export function toCsv(header: string[], rows: CsvCell[][]) {
  const cell = (v: CsvCell) => {
    if (v && typeof v === "object") { if (/^\d+$/.test(v.digits)) return `"=""${v.digits}"""`; v = v.digits; }
    let s = v == null ? "" : String(v);
    // Text that Excel would run as a formula (=, +, -, @ at the start) gets a leading apostrophe; real numbers are left alone.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}
