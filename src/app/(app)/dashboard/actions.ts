"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { KioskLine } from "@/lib/kiosk-list-file";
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

export type KioskListResult = { ok: true; read: number; added: number; updated: number; bad: { n: number; reason: string }[] } | { ok: false; error: string };

/**
 * The back office's kiosk list (the page reads the Excel file itself). Each kiosk's model follows from its slots and screen.
 * Safe to send twice: a kiosk already here is brought up to date. Leaders only (the database checks).
 */
export async function uploadKioskList(rows: KioskLine[]): Promise<KioskListResult> {
  const { data, error } = await (await createClient()).rpc("upload_kiosk_list", { p_rows: rows });
  if (error) return { ok: false, error: error.message };
  const r = data as { read: number; new: number; updated: number; bad: { n: number; reason: string }[] };
  revalidatePath("/dashboard", "layout");
  return { ok: true, read: r.read, added: r.new, updated: r.updated, bad: r.bad };
}

export type RentalRemoval = "none" | "done" | "bad_lines" | "incomplete" | "older_file" | "too_many";
export type RentalFinishResult =
  | { ok: true; reason: RentalRemoval; missing: number; removed: number; limit: number; lines: { day: string; state: string; paid: number }[] }
  | { ok: false; error: string };

/**
 * After the last part (version 1.0.29, owner's answer of 21 Dec 2026): orders the file no longer lists, between its first and last order,
 * are removed, unless a safety rule says no (the answer names it). Safe to send twice. Then the Dashboard pages show the new figures.
 */
export async function finishRentalUpload(uploadId: string, total: number): Promise<RentalFinishResult> {
  const { data, error } = await (await createClient()).rpc("finish_rental_upload", { p_upload: uploadId, p_total: total });
  revalidatePath("/dashboard", "layout");
  if (error) return { ok: false, error: error.message };
  const r = data as { reason: RentalRemoval; missing: number; removed: number; limit: number; lines: { day: string; state: string; paid: number }[] };
  return { ok: true, reason: r.reason, missing: r.missing, removed: r.removed, limit: r.limit, lines: r.lines };
}

/** The period the Rentals page was showing ("?month=2026-11" or "?year=2026"), so the page comes back to it. */
const period = (f: FormData) => (/^\?(month=\d{4}-\d{2}|year=\d{4})$/.test(s(f, "q")) ? s(f, "q") : "");

const manilaDay = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

/**
 * A Leader sends one quiet kiosk to its account manager as a task to check it (owner's decision, 11 Dec 2026). "to" is the person the
 * Leader picked; the database uses it only for a kiosk with no account manager. A kiosk with an open task is not sent twice.
 */
export async function sendQuiet(f: FormData) {
  const q = period(f), and = q ? "&" : "?";
  const { data, error } = await (await createClient()).rpc("quiet_kiosk_check", { p_sn: s(f, "sn"), p_to: s(f, "to") || null });
  if (error) redirect(`/dashboard/rentals${q}${and}error=${encodeURIComponent(error.message)}#quiet`);
  const r = data as { ref: number; to: string; due: string; existing: boolean };
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/rentals${q}${and}${r.existing ? "had" : "sent"}=${r.ref}&to=${encodeURIComponent(r.to)}&due=${manilaDay(r.due)}#quiet`);
}

/** The 10 quiet kiosks that earned the most before and have no open task yet, each to its account manager; the ones with none go to "to". */
export async function sendQuietTop(f: FormData) {
  const q = period(f), and = q ? "&" : "?";
  const { data, error } = await (await createClient()).rpc("quiet_kiosk_check_top", { p_n: 10, p_to: s(f, "to") || null });
  if (error) redirect(`/dashboard/rentals${q}${and}error=${encodeURIComponent(error.message)}#quiet`);
  const r = data as { sent: number; skipped: number };
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/rentals${q}${and}top=${r.sent}&skipped=${r.skipped}#quiet`);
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
