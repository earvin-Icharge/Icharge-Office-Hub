import "server-only";
import { allRows } from "@/lib/export-guard";
import { createClient } from "@/lib/supabase/server";

export type PayoutRow = { client: string; owner: string; kiosks: number; rentals: number; sales: number; venueRate: string; venueDue: number | null; bdRate: string; bdDue: number | null };

/**
 * Venue share due per client and Business Development share per person for a month (spec 4.8), from the usage upload.
 * The rate is the one in force on the last day of that month (owner decision, 1 Dec 2026), not today's rate.
 */
export async function payoutRows(month: string): Promise<PayoutRow[]> {
  const supabase = await createClient();
  const first = `${month}-01`;
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  // Usage has a line for every kiosk in the rental orders since version 1.0.12, so it is read 1,000 lines at a time.
  const [{ data: clients }, usage] = await Promise.all([
    supabase.from("clients").select("id, name, owner:profiles!clients_owner_id_fkey(name), client_kiosks(kiosk_id), client_terms(kind, value, unit, basis, status, valid_from, valid_to)").is("deleted_at", null).order("name"),
    allRows<{ kiosk_id: string; rentals: number; sales: number }>(supabase.from("kiosk_usage_monthly").select("kiosk_id, rentals, sales").eq("month", first).order("kiosk_id")),
  ]);
  const byKiosk = new Map(usage.map((u) => [u.kiosk_id, u]));
  type C = { id: string; name: string; owner: { name: string } | null; client_kiosks: { kiosk_id: string }[]; client_terms: { kind: string; value: number; unit: string; basis: string | null; status: string; valid_from: string; valid_to: string | null }[] };
  return ((clients ?? []) as unknown as C[]).map((c) => {
    const ks = c.client_kiosks.map((k) => byKiosk.get(k.kiosk_id)).filter(Boolean) as { rentals: number; sales: number }[];
    const rentals = ks.reduce((a, k) => a + k.rentals, 0);
    const sales = ks.reduce((a, k) => a + Number(k.sales), 0);
    const term = (kind: string) => {
      // Terms that were ever in force (never pending or rejected ones), newest first.
      const real = c.client_terms.filter((x) => x.kind === kind && (x.status === "active" || x.status === "superseded")).sort((a, b) => b.valid_from.localeCompare(a.valid_from));
      const inForce = real.find((x) => x.valid_from <= monthEnd && (x.valid_to === null || x.valid_to > monthEnd));
      // A deal entered into the app after the month ended: use its first rate.
      return inForce ?? (real.length && real[real.length - 1].valid_from > monthEnd ? real[real.length - 1] : undefined);
    };
    const v = term("venue_share"), b = term("bd_share");
    const due = (x?: { value: number; unit: string; basis: string | null }) => x && x.unit === "percent" && x.basis === "gross_rental_sales" ? Math.round(sales * Number(x.value)) / 100 : null;
    const rate = (x?: { value: number; unit: string; basis: string | null }) => (x ? `${x.value}${x.unit === "percent" ? "%" : ""} ${x.basis ?? ""}`.trim() : "—");
    return { client: c.name, owner: c.owner?.name ?? "—", kiosks: c.client_kiosks.length, rentals, sales, venueRate: rate(v), venueDue: due(v), bdRate: rate(b), bdDue: due(b) };
  });
}
