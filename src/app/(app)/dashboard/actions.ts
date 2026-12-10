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
