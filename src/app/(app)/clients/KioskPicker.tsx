"use client";

import { useMemo, useState } from "react";

type Kiosk = { id: string; name: string };
type Labels = { label: string; find: string; none: string; add: string; remove: string; help: string; chosen: string };

/**
 * A client's kiosks, picked from the kiosks known from the rental orders (version 1.0.12): type part of a name or serial number and tap to add.
 * A kiosk that is not in the orders (a new one, or an iScreen one) can still be added by typing its ID. The form gets the IDs one per line.
 */
export function KioskPicker({ kiosks, defaultValue, labels }: { kiosks: Kiosk[]; defaultValue: string[]; labels: Labels }) {
  const [picked, setPicked] = useState<string[]>(defaultValue);
  const [q, setQ] = useState("");
  const names = useMemo(() => new Map(kiosks.map((k) => [k.id, k.name])), [kiosks]);
  const text = q.trim().toLowerCase();
  const hits = text.length < 2 ? [] : kiosks.filter((k) => !picked.includes(k.id) && (k.id.toLowerCase().includes(text) || k.name.toLowerCase().includes(text))).slice(0, 12);
  const typed = q.trim().toUpperCase();
  const canType = typed.length >= 2 && !picked.includes(typed) && !names.has(typed);
  const add = (id: string) => { setPicked((p) => (p.includes(id) ? p : [...p, id])); setQ(""); };
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold" data-kiosk-picker>
      <span>{labels.label} <span className="font-normal text-muted" data-kiosk-count={picked.length}>· {labels.chosen.replace("{n}", String(picked.length))}</span></span>
      <input type="hidden" name="kiosks" value={picked.join("\n")} />
      {picked.length === 0 ? <span className="text-sm font-normal text-muted">{labels.none}</span> : (
        <ul className="flex flex-wrap gap-2">
          {picked.map((id) => (
            <li key={id} className="flex min-w-0 items-center gap-1 rounded-[10px] border border-charge-line bg-charge-soft py-1 pl-3 pr-1 text-sm font-normal">
              <span className="min-w-0 [overflow-wrap:anywhere]">{names.get(id) ? `${names.get(id)} · ` : ""}<b>{id}</b></span>
              <button type="button" aria-label={labels.remove.replace("{name}", names.get(id) || id)} onClick={() => setPicked((p) => p.filter((x) => x !== id))} className="flex h-9 w-9 flex-none items-center justify-center rounded-lg text-lg leading-none text-muted">×</button>
            </li>
          ))}
        </ul>
      )}
      <span className="mt-1 font-normal">{labels.find}</span>
      <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={labels.find} autoComplete="off" data-kiosk-find
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (hits[0]) add(hits[0].id); else if (canType) add(typed); } }}
        className="h-11 min-w-0 rounded-[10px] border border-field bg-white px-3 text-[15px] font-normal" />
      {(hits.length > 0 || canType) && (
        <ul className="flex max-h-64 flex-col overflow-y-auto rounded-[10px] border border-field bg-white p-1" data-kiosk-hits>
          {hits.map((k) => (
            <li key={k.id}><button type="button" onClick={() => add(k.id)} className="flex min-h-11 w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[15px] font-normal hover:bg-paper"><span className="min-w-0 [overflow-wrap:anywhere]">{k.name || "—"} <span className="text-xs text-muted">· {k.id}</span></span></button></li>
          ))}
          {canType && <li><button type="button" onClick={() => add(typed)} className="flex min-h-11 w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[15px] font-semibold text-leaf hover:bg-paper">{labels.add.replace("{id}", typed)}</button></li>}
        </ul>
      )}
      <span className="text-xs font-normal text-muted">{labels.help}</span>
    </div>
  );
}
