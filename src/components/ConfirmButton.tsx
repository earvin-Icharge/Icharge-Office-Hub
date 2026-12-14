"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * A button that asks once more before it sends the form it sits in (owner's request, 14 Dec 2026: no accidental "Move to Trash").
 * The question is an in-app dialog, never the browser's confirm(), which fails in the Android app (LESSONS: Silent failures).
 * Put it inside the <form>; "yes" sends that form, "no", Esc or a tap beside the box closes the question and sends nothing.
 */
export function ConfirmButton({ label, className, title, body, yes, no }: {
  label: string;
  className: string;
  /** The question, e.g. "Move to the Trash?" */
  title: string;
  /** What will happen, with the item's name. */
  body: string;
  yes: string;
  no: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button ref={button} type="button" data-confirm-ask className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && createPortal(
        <div role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-b`} data-confirm
          className="fixed inset-0 z-50 flex items-center justify-center bg-forest/60 p-4" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="flex w-full max-w-[420px] flex-col gap-3 rounded-[20px] bg-white p-6">
            <h2 id={`${id}-t`} className="font-display text-xl font-bold">{title}</h2>
            <p id={`${id}-b`} className="text-sm text-ink-2 [overflow-wrap:anywhere]">{body}</p>
            <div className="mt-1 flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus data-confirm-no onClick={() => setOpen(false)} className="min-h-11 rounded-[10px] border border-field bg-white px-4 py-2 text-sm font-semibold">{no}</button>
              <button type="button" data-confirm-yes onClick={() => { setOpen(false); button.current?.form?.requestSubmit(); }} className="min-h-11 rounded-[10px] bg-danger px-4 py-2 text-sm font-bold text-white">{yes}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
