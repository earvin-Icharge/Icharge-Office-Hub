"use client";

import { useState } from "react";

/**
 * The filter boxes of the Tasks page. On a computer they are always shown. On a phone they would push the list far down,
 * so they sit behind a "Filters" button (open at once when a filter is on). The boxes stay in the form while folded,
 * so a filter that is on is never lost.
 */
export function FilterFold({ label, startOpen, children }: { label: string; startOpen: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <button type="button" data-filter-toggle aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex h-11 items-center justify-between gap-2 rounded-[10px] border border-field bg-white px-3.5 text-sm font-semibold min-[900px]:hidden">
        <span data-filter-label>{label}</span><span aria-hidden className={`text-xs text-muted transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      <div data-filter-boxes className={`${open ? "grid" : "hidden"} grid-cols-1 items-start gap-2.5 min-[560px]:grid-cols-2 min-[900px]:grid min-[900px]:grid-cols-3 min-[1280px]:grid-cols-6`}>
        {children}
      </div>
    </>
  );
}
