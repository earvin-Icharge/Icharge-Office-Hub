// Builder only: load a rental order file the owner sent by chat, with the same reader and the same database step as the
// upload on Dashboard > Business figures (orders already there are brought up to date, never counted twice).
// Run:  npx tsx scripts/load-rental-file.ts <file.xlsx> ["name shown in the upload log"]
// The file itself is never saved in the repo. The upload log shows it without a person's name ("the app builder").
// Since version 1.0.29 it ends with the same last step as the upload box: orders the file no longer lists, between its first and
// last order, are removed unless a safety rule says no (owner's answer of 21 Dec 2026). Then it says which orders the app has that
// the file does not list at all. ONLY_COMPARE=1 loads nothing and prints only that comparison.
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { basename } from "path";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { readRentalFile } from "../src/lib/rental-file";
import { readSheet } from "../src/lib/xlsx-read";

config({ path: ".env.local", quiet: true });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const path = process.argv[2];
if (!path) { console.error("Give the file: npx tsx scripts/load-rental-file.ts <file.xlsx>"); process.exit(2); }

async function main() {
  const file = readRentalFile(readSheet(new Uint8Array(readFileSync(path))));
  console.log(`${file.rows.length} orders in the file, ${file.first} to ${file.last}`);
  if (process.env.ONLY_COMPARE) return notInFile(file.rows as { id: string }[]);
  const id = randomUUID();
  const { error: logError } = await admin.from("rental_uploads").insert({ id, file_name: process.argv[3] ?? basename(path) });
  if (logError) throw logError;
  const sum = { read: 0, added: 0, updated: 0, bad: [] as { n: number; reason: string }[] };
  for (let i = 0; i < file.rows.length; i += 1000) {
    const { data, error } = await admin.rpc("rental_orders_merge", { p_upload: id, p_rows: file.rows.slice(i, i + 1000) });
    if (error) { console.error(`Stopped at ${i}: ${error.message}. Run it again; nothing is counted twice.`); process.exit(1); }
    sum.read += data.read; sum.added += data.new; sum.updated += data.updated; sum.bad.push(...data.bad);
    console.log(`  ${Math.min(i + 1000, file.rows.length)} of ${file.rows.length}`);
  }
  // The kiosk list and the usage by month (which the venue payouts read) follow from the orders.
  const { error: usage } = await admin.rpc("rental_usage_refresh");
  if (usage) { console.error(`Orders saved, but the usage by month was not brought up to date: ${usage.message}`); process.exit(1); }
  console.log(`read ${sum.read}, new ${sum.added}, brought up to date ${sum.updated}, not saved ${sum.bad.length}`);
  for (const b of sum.bad.slice(0, 30)) console.log(`  line ${b.n}: ${b.reason}`);
  const { data: fin, error: finError } = await admin.rpc("rental_orders_sweep", { p_upload: id, p_total: file.rows.length });
  if (finError) { console.error(`Orders saved, but the last step did not finish: ${finError.message}. Run it again; nothing is counted twice.`); process.exit(1); }
  console.log(`last step: ${fin.reason}, not in the file between its first and last order ${fin.missing}, removed ${fin.removed} (at most ${fin.limit} at once)`);
  for (const l of fin.lines) console.log(`  removed: ${l.day} ${l.state} paid ${l.paid}`);
  await notInFile(file.rows as { id: string }[]);
}
/** Reads only: the orders in the app that the file does not list, by day and state (no customer data is printed). */
async function notInFile(rows: { id: string }[]) {
  const ids = new Set(rows.map((r) => String(r.id)));
  const gone: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("rental_orders").select("order_id, day, state, payment_amount").order("order_id").range(from, from + 999);
    if (error) throw error;
    for (const r of data) if (!ids.has(String(r.order_id))) gone.push(`${r.day} ${r.state} paid ${r.payment_amount}`);
    if (data.length < 1000) break;
  }
  console.log(`in the app but not in the file: ${gone.length}`);
  for (const g of gone.slice(0, 30)) console.log(`  ${g}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
