"use client";

import { useState } from "react";

/**
 * Pick one from a list whose texts can be long (department names). A dropdown cuts long text on phones (LESSONS L-010);
 * here the chosen text wraps onto more lines, and the list opens in the page with every choice shown in full.
 * The value is sent under `name`, like a dropdown's.
 */
export function PickOne({ name, label, options, value = "", empty, required = false, compact = false }: {
  name: string;
  /** Read out with the chosen text (the visible label sits outside this component). */
  label: string;
  options: { value: string; label: string }[];
  value?: string | null;
  /** Text of the "nothing chosen" line, e.g. "—" or "All departments". */
  empty: string;
  required?: boolean;
  compact?: boolean;
}) {
  const [chosen, setChosen] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  const all = [{ value: "", label: empty }, ...options];
  const text = all.find((o) => o.value === chosen)?.label ?? empty;
  const size = compact ? "text-sm" : "text-[15px]";
  return (
    <span className="relative flex min-w-0 flex-col gap-1 font-normal">
      <input type="hidden" name={name} value={chosen} />
      {/* A hidden box cannot be "required", so this unseen one stops an empty form and opens the list when the browser points at it. */}
      {required && <input value={chosen ? "x" : ""} required onChange={() => {}} onFocus={() => setOpen(true)} tabIndex={-1} aria-hidden className="pointer-events-none absolute bottom-0 left-3 h-4 w-6 opacity-0" />}
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${text}`} onClick={() => setOpen(!open)}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] border border-field bg-white px-3 py-2 text-left leading-snug ${size}`}>
        <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
        <span aria-hidden className={`flex-none text-xs text-muted transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <span role="listbox" aria-label={label} className="flex flex-col rounded-[10px] border border-field bg-white p-1">
          {all.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === chosen} onClick={() => { setChosen(o.value); setOpen(false); }}
              className={`flex min-h-11 w-full items-center rounded-lg px-2.5 py-2 text-left leading-snug [overflow-wrap:anywhere] hover:bg-paper ${size} ${o.value === chosen ? "bg-paper font-semibold" : ""}`}>
              {o.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
