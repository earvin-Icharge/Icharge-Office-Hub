// Builder only: load a kiosk list ("Stations" export) the owner sent by chat, with the same reader and the same database step as the
// upload on Dashboard > Business figures (a kiosk already in the list is brought up to date).
// Run:  npx tsx scripts/load-kiosk-list.ts <file.xlsx>        Add CHECK=1 to only read the file and print what is in it.
// The file itself is never saved in the repo.
import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { readKioskList } from "../src/lib/kiosk-list-file";
import { readSheet } from "../src/lib/xlsx-read";

config({ path: ".env.local", quiet: true });
const path = process.argv[2];
if (!path) { console.error("Give the file: npx tsx scripts/load-kiosk-list.ts <file.xlsx>"); process.exit(2); }

async function main() {
  const file = readKioskList(readSheet(new Uint8Array(readFileSync(path))));
  const bySlots = new Map<string, number>();
  for (const k of file.rows) bySlots.set(`${k.slots}${k.screen === 1 ? " +screen" : ""}`, (bySlots.get(`${k.slots}${k.screen === 1 ? " +screen" : ""}`) ?? 0) + 1);
  console.log(`${file.rows.length} kiosks in the file: ${file.withScreen} with a screen, ${file.withoutScreen} without`);
  console.log("  by slots: " + [...bySlots].sort((a, b) => parseInt(a[0]) - parseInt(b[0]) || a[0].localeCompare(b[0])).map(([k, n]) => `${k} = ${n}`).join(", "));
  if (process.env.CHECK) return;
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const sum = { read: 0, saved: 0, added: 0, updated: 0, bad: [] as { n: number; reason: string }[] };
  for (let i = 0; i < file.rows.length; i += 1000) {
    const { data, error } = await admin.rpc("kiosk_list_merge", { p_rows: file.rows.slice(i, i + 1000), p_by: null });
    if (error) { console.error(`Stopped at ${i}: ${error.message}. Run it again; nothing is counted twice.`); process.exit(1); }
    sum.read += data.read; sum.saved += data.saved; sum.added += data.new; sum.updated += data.updated; sum.bad.push(...data.bad);
  }
  console.log(`read ${sum.read}, saved ${sum.saved} (new ${sum.added}, brought up to date ${sum.updated}), not saved ${sum.bad.length}`);
  for (const b of sum.bad.slice(0, 30)) console.log(`  line ${b.n}: ${b.reason}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
