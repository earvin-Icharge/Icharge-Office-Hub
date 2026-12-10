"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { RentalRow } from "@/lib/rental-file";
import { createClient } from "@/lib/supabase/server";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
// Typed by hand. Rentals a day, sales a day and repeat customers come from the rental orders since version 1.0.11.
const METRICS = ["kiosk_locations", "slots_sold", "proposals_waiting", "ad_sales_month"];
const BIZ: Record<string, string> = { kiosk_locations: "icharge", slots_sold: "iscreen", proposals_waiting: "iscreen", ad_sales_month: "iscreen" };

export async function saveMetrics(f: FormData) {
  const supabase = await createClient();
  const month = `${s(f, "month")}-01`;
  for (const m of METRICS) {
    const v = s(f, m);
    if (v === "") continue;
    const { error } = await supabase.rpc("save_business_metric", { p_month: month, p_business: BIZ[m], p_metric: m, p_value: Number(v), p_note: null });
    if (error) redirect(`/dashboard/metrics?month=${s(f, "month")}&error=${encodeURIComponent(error.message)}`);
  }
  redirect(`/dashboard/metrics?month=${s(f, "month")}&ok=1`);
}

export type RentalPartResult = { ok: true; read: number; added: number; updated: number; bad: { n: number; reason: string }[] } | { ok: false; error: string };

/**
 * One part of the back office's rental order file (the page reads the Excel file itself and sends it in parts, so the file's size never matters).
 * Safe to send twice: an order already here is brought up to date, never counted twice. Leaders only (the database checks).
 */
export async function uploadRentalPart(uploadId: string, fileName: string, rows: RentalRow[]): Promise<RentalPartResult> {
  const { data, error } = await (await createClient()).rpc("upload_rental_orders", { p_upload: uploadId, p_file: fileName, p_rows: rows });
  if (error) return { ok: false, error: error.message };
  const r = data as { read: number; new: number; updated: number; bad: { n: number; reason: string }[] };
  return { ok: true, read: r.read, added: r.new, updated: r.updated, bad: r.bad };
}

/** After the last part: the Dashboard pages show the new figures. */
export async function finishRentalUpload() {
  revalidatePath("/dashboard", "layout");
}

/** The period the Rentals page was showing ("?month=2026-11" or "?year=2026"), so the page comes back to it. */
const period = (f: FormData) => (/^\?(month=\d{4}-\d{2}|year=\d{4})$/.test(s(f, "q")) ? s(f, "q") : "");

/** A Leader sends one quiet kiosk to the department that owns kiosk issues. A kiosk with an open issue is not sent twice. */
export async function sendQuiet(f: FormData) {
  const q = period(f), and = q ? "&" : "?";
  const { data, error } = await (await createClient()).rpc("send_quiet_kiosk", { p_sn: s(f, "sn") });
  if (error) redirect(`/dashboard/rentals${q}${and}error=${encodeURIComponent(error.message)}#quiet`);
  const r = data as { ref: number; existing: boolean };
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/rentals${q}${and}${r.existing ? "had" : "sent"}=${r.ref}#quiet`);
}

/** The 10 quiet kiosks that earned the most before and have no open issue yet. */
export async function sendQuietTop(f: FormData) {
  const q = period(f), and = q ? "&" : "?";
  const { data, error } = await (await createClient()).rpc("send_quiet_kiosks_top", { p_n: 10 });
  if (error) redirect(`/dashboard/rentals${q}${and}error=${encodeURIComponent(error.message)}#quiet`);
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/rentals${q}${and}top=${Number(data)}#quiet`);
}

/** A Leader marks what happened with an order that is waiting for payment (an empty mark takes it back). */
export async function markFollowup(f: FormData) {
  const order = s(f, "order");
  const back = new URLSearchParams();
  for (const k of ["age", "show", "page"]) if (/^[a-z0-9_]{1,12}$/.test(s(f, k))) back.set(k, s(f, k));
  const { error } = await (await createClient()).rpc("set_rental_followup", { p_order: order, p_status: s(f, "status"), p_note: s(f, "note") });
  back.set(error ? "error" : "ok", error ? error.message : "1");
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/rentals/unpaid?${back}#o-${encodeURIComponent(order)}`);
}

/** The month's targets for rentals and rental sales. Both left empty removes the target. */
export async function saveTarget(f: FormData) {
  const month = s(f, "month");
  const n = (k: string) => (s(f, k) === "" ? null : Number(s(f, k)));
  const { error } = await (await createClient()).rpc("set_rental_target", { p_month: `${month}-01`, p_rentals: n("rentals"), p_sales: n("sales") });
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/metrics?month=${month}&${error ? `error=${encodeURIComponent(error.message)}` : "ok=1"}#targets`);
}
