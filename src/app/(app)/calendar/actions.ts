"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CAL_STATUS_COOKIE } from "@/lib/calendar";

/** The "Colour tasks by status" switch on the Calendar: kept on this device for a year, then back to the same month and day. */
export async function setCalendarColours(f: FormData) {
  const store = await cookies();
  if (f.get("on") === "1") store.set(CAL_STATUS_COOKIE, "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  else store.delete(CAL_STATUS_COOKIE);
  const back = String(f.get("back") ?? "");
  redirect(back.startsWith("/calendar") ? back : "/calendar");
}
