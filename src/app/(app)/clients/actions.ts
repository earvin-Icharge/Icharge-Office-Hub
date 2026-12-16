"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, error: { message: string } | null, ok: string): never => {
  revalidatePath(`/clients/${id}`);
  redirect(`/clients/${id}?${error ? `error=${encodeURIComponent(error.message)}` : `ok=${ok}`}`);
};

export async function saveClient(f: FormData) {
  const id = s(f, "id") || null;
  const { data, error } = await (await createClient()).rpc("save_client", { p_id: id, p: {
    name: s(f, "name"), type: s(f, "type"), business: s(f, "business"), owner_id: s(f, "owner_id"), contact_name: s(f, "contact_name"),
    contact_phone: s(f, "contact_phone"), status: s(f, "status"), is_key_account: f.get("is_key_account") === "on",
    kiosks: s(f, "kiosks").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean),
  } });
  if (error) redirect(`${id ? `/clients/${id}` : "/clients/new"}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/clients");
  redirect(`/clients/${data}?ok=${id ? "saved" : "created"}`);
}
export async function saveContract(f: FormData) {
  const id = s(f, "client_id");
  const { error } = await (await createClient()).rpc("save_contract", { p_client: id, p: {
    start_date: s(f, "start_date"), end_date: s(f, "end_date"), auto_renew: f.get("auto_renew") === "on", notice_days: s(f, "notice_days"), special_terms: s(f, "special_terms"), amount: s(f, "amount"),
  } });
  back(id, error, "contract");
}
export async function setTerm(f: FormData) {
  const id = s(f, "client_id");
  const { error } = await (await createClient()).rpc("set_client_term", { p_client: id, p: {
    kind: s(f, "kind"), value: Number(s(f, "value")), unit: s(f, "unit"), basis: s(f, "basis"), payout_timing: s(f, "payout_timing"), term_text: s(f, "term_text"), reason: s(f, "reason"),
  } });
  back(id, error, "term");
}
export async function decideTerm(f: FormData) {
  const id = s(f, "client_id");
  const { error } = await (await createClient()).rpc("decide_client_term", { p_term: s(f, "term_id"), p_approve: s(f, "decision") === "approve" });
  back(id, error, "saved");
}
export async function addNote(f: FormData) {
  const id = s(f, "client_id");
  const { error } = await (await createClient()).rpc("add_client_note", { p_client: id, p_text: s(f, "text"), p_tag: s(f, "tag"), p_noted_on: s(f, "noted_on") || null });
  back(id, error, "note");
}
export async function editNote(f: FormData) {
  const id = s(f, "client_id");
  const { error } = await (await createClient()).rpc("edit_client_note", { p_note: s(f, "note_id"), p_text: s(f, "text"), p_tag: s(f, "tag") });
  back(id, error, "saved");
}
/** One CSV line into cells; handles "quoted, cells" and doubled quotes. */
function csvCells(line: string) {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
/** "12,345.50", "₱1,200" or "PHP 300" into a number; null when it is not a number. */
function amount(v: string | undefined) {
  const x = (v ?? "").replace(/[₱,\s]|php/gi, "");
  if (x === "") return 0;
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
/** CSV: kiosk_id, month (YYYY-MM or YYYY-MM-DD), rentals, sales. Readable rows are saved; each unreadable row is named so it can be fixed and uploaded again. */
export async function uploadUsage(f: FormData) {
  const fail = (m: string): never => redirect("/clients/usage?error=" + encodeURIComponent(m));
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) fail("Choose a CSV file.");
  const text = (await (file as File).text()).replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) fail("The file has no rows.");
  const head = csvCells(lines[0]).map((h) => h.toLowerCase());
  const idx = (k: string) => head.indexOf(k);
  if (idx("kiosk_id") < 0 || idx("month") < 0 || idx("rentals") < 0) fail("Columns needed: kiosk_id, month, rentals, sales");
  const rows: { kiosk_id: string; month: string; rentals: number; sales: number }[] = [];
  const bad: string[] = [];
  lines.slice(1).forEach((line, i) => {
    const c = csvCells(line);
    const kiosk = c[idx("kiosk_id")] ?? "", m = c[idx("month")] ?? "";
    const month = /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : m;
    const rentals = amount(c[idx("rentals")]), sales = idx("sales") >= 0 ? amount(c[idx("sales")]) : 0;
    if (!kiosk || !/^\d{4}-\d{2}-\d{2}$/.test(month) || rentals === null || sales === null || !Number.isInteger(rentals)) bad.push(String(i + 2));
    else rows.push({ kiosk_id: kiosk, month, rentals, sales });
  });
  const skipped = bad.length ? `&skipped=${encodeURIComponent(bad.slice(0, 30).join(", ") + (bad.length > 30 ? "…" : ""))}` : "";
  if (rows.length === 0) fail("No row could be read. Month must be YYYY-MM and rentals and sales must be numbers.");
  const { data, error } = await (await createClient()).rpc("upload_kiosk_usage", { p_rows: rows });
  redirect(`/clients/usage?${error ? `error=${encodeURIComponent(error.message)}` : `n=${data}${skipped}`}`);
}
