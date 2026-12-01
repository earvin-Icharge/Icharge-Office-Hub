import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadViewer } from "@/lib/export-guard";
import { BACKUP_TABLES } from "@/lib/backup";
import { toCsv } from "@/lib/csv";

const HIDDEN = new Set(["pin_hash", "passkey_public_key", "passkey_credential_id"]);

/** Leader only. Every download is logged. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const viewer = await downloadViewer(); // signed in, active (not deactivated) and unlocked
  if (viewer instanceof NextResponse) return viewer;
  const { name } = await params;
  if (viewer.level !== "leader" || !(BACKUP_TABLES as readonly string[]).includes(name)) return new NextResponse("Not allowed", { status: 403 });
  const db = createAdminClient();
  const rows: Record<string, unknown>[] = [];
  // A fixed order, so reading 1,000 rows at a time never skips or repeats a row.
  const first = Object.keys(((await db.from(name).select("*").limit(1)).data ?? [])[0] ?? {});
  const orderBy = first.includes("id") ? ["id"] : first.slice(0, 2);
  for (let from = 0; ; from += 1000) {
    let q = db.from(name).select("*");
    for (const c of orderBy) q = q.order(c);
    const { data, error } = await q.range(from, from + 999);
    if (error) return new NextResponse(error.message, { status: 500 });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  await db.from("audit_log").insert({ actor_id: viewer.id, action: "view_sensitive", table_name: name, new: { viewed: `backup of ${name}` } });
  const cols = Object.keys(rows[0] ?? {}).filter((c) => !HIDDEN.has(c));
  const csv = toCsv(cols, rows.map((r) => cols.map((c) => { const v = r[c]; return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : (v as string | number); })));
  const date = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${date}_Backup_${name}.csv"` } });
}
