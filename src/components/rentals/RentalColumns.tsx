"use client";

import { useState } from "react";
import { green } from "@/lib/rental-colors";

/**
 * Upright bars for a run of days, months or hours, in iCharge green: the stronger the colour, the higher the number.
 * Point at a bar (or tap it on a phone) and the line above the chart reads it out; it starts on the highest bar.
 */
export function RentalColumns({ values, readouts, ticks, label }: { values: number[]; readouts: string[]; ticks: string[]; label: string }) {
  const max = Math.max(1, ...values);
  const [at, setAt] = useState(() => Math.max(0, values.indexOf(Math.max(...values))));
  return (
    <div className="flex flex-col gap-1.5">
      <p aria-live="polite" data-readout className="min-h-5 text-sm font-semibold text-leaf [overflow-wrap:anywhere]">{readouts[at] ?? ""}</p>
      <div role="img" aria-label={label} className="flex h-32 items-end gap-[2px] border-b border-line" onPointerLeave={() => setAt(Math.max(0, values.indexOf(Math.max(...values))))}>
        {values.map((v, i) => (
          <div key={i} onPointerEnter={() => setAt(i)} onClick={() => setAt(i)} className="flex h-full min-w-0 flex-1 cursor-pointer items-end">
            <div className={`w-full rounded-t-[4px] ${i === at ? "outline outline-2 outline-offset-1 outline-leaf" : ""}`} style={{ height: v ? `${Math.max(4, (v / max) * 100)}%` : 0, background: green(v / max) }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="flex justify-between text-[11px] text-muted">{ticks.map((x, i) => <span key={`${x}-${i}`}>{x}</span>)}</div>
    </div>
  );
}
