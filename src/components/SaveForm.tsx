"use client";

import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Props = Omit<ComponentProps<"form">, "action" | "onSubmit" | "children"> & {
  /** The save. Leave it out when the buttons of the form carry their own (formAction). */
  action?: (data: FormData) => void | Promise<void>;
  children: ReactNode;
};

/**
 * A form that saves once (owner's report, 17 Dec 2026: on a slow connection one note was saved three times, because
 * nothing stopped a second press while the first save was still on its way).
 * While a save is on its way a second press sends nothing, and the form's buttons are dimmed (form[data-sending] in
 * globals.css). Every form that saves something uses this instead of a plain <form>.
 * Forms that only open a file or a map (they leave the app, so the page never hears that they ended) stay plain forms.
 */
export function SaveForm({ action, children, ...rest }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const sending = useRef(false);   // the save is on its way (told by the form itself)
  const held = useRef(false);      // a press was taken and the form has not yet said that it started

  return (
    <form ref={form} action={action} {...rest}
      onSubmit={(e) => {
        if (sending.current || held.current) { e.preventDefault(); return; }
        held.current = true;
        // If nothing started (another check stopped the send), let the next press through.
        setTimeout(() => { if (!sending.current) held.current = false; }, 0);
      }}>
      <Sending tell={(on) => {
        sending.current = on;
        if (!on) held.current = false;
        form.current?.toggleAttribute("data-sending", on);
      }} />
      {children}
    </form>
  );
}

function Sending({ tell }: { tell: (on: boolean) => void }) {
  const { pending } = useFormStatus();
  const told = useRef(tell);
  useLayoutEffect(() => { told.current = tell; });
  useLayoutEffect(() => { told.current(pending); }, [pending]);
  return null;
}
