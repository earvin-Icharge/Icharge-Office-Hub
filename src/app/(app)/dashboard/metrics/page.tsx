import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Flash } from "@/components/Flash";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { saveMetrics, saveTarget } from "../actions";
import { KioskListUpload } from "./KioskListUpload";
import { RentalUpload } from "./RentalUpload";
import { SaveForm } from "@/components/SaveForm";

export const metadata = { title: "Business figures" };
// Typed by hand. Rentals a day, sales a day and repeat customers come from the rental orders (version 1.0.11).
const METRICS = ["kiosk_locations", "slots_sold", "proposals_waiting", "ad_sales_month"];
type LastUpload = { file_name: string | null; started_at: string; rows_read: number; rows_new: number; rows_updated: number; rows_bad: number;
  rows_missing: number; rows_removed: number; removal: string | null; by: { name: string } | null };

/** The back office's rental order file (Excel) and a few figures typed by hand, Leaders only (owner decisions 10 Dec 2026; spec 4.1). No live Besitter connection in version 1. */
export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ month?: string; ok?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.level !== "leader") notFound();
  const t = await getTranslations("dash");
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7);
  const supabase = await createClient();
  const format = await getFormatter();
  const [{ data }, { data: last }, { count: orders }, { data: newest }, { data: target }, { count: listed }, { data: listedLast }] = await Promise.all([
    // (the last two: the back office's kiosk list, version 1.0.16)
    supabase.from("business_metrics").select("metric, value").eq("month", `${month}-01`),
    supabase.from("rental_uploads").select("file_name, started_at, rows_read, rows_new, rows_updated, rows_bad, rows_missing, rows_removed, removal, by:profiles(name)").order("started_at", { ascending: false }).limit(1).maybeSingle<LastUpload>(),
    supabase.from("rental_orders").select("order_id", { count: "exact", head: true }),
    supabase.from("rental_orders").select("ordered_at").order("ordered_at", { ascending: false }).limit(1).maybeSingle<{ ordered_at: string }>(),
    supabase.from("rental_targets").select("rentals, sales").eq("month", `${month}-01`).maybeSingle<{ rentals: number | null; sales: number | null }>(),
    supabase.from("kiosk_list").select("kiosk_id", { count: "exact", head: true }),
    supabase.from("kiosk_list").select("listed_at").order("listed_at", { ascending: false }).limit(1).maybeSingle<{ listed_at: string }>(),
  ]);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
  const val = (m: string) => data?.find((x) => x.metric === m)?.value ?? "";
  return (
    <>
      <Link href="/dashboard" className="text-sm font-semibold text-leaf">← {t("title")}</Link>
      <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("metricsTitle")}</h1>
      <Flash ok={sp.ok ? t("save") + " ✓" : null} error={sp.error} />
      <RentalUpload />
      <section data-rental-state className="flex max-w-[640px] flex-col gap-1.5 rounded-[14px] border border-line bg-white p-5 text-sm">
        {orders ? <p>{t("rent.inApp", { n: orders, when: newest ? when(newest.ordered_at) : "—" })}</p> : <p className="text-muted">{t("rent.none")}</p>}
        {last && <p className="text-muted [overflow-wrap:anywhere]">{t("rent.last", { when: when(last.started_at), who: last.by?.name ?? t("rent.builder"), file: last.file_name ?? "—" })}<br />{t("rent.lastCounts", { read: last.rows_read, added: last.rows_new, updated: last.rows_updated, bad: last.rows_bad })}
          {last.rows_removed > 0 && <><br /><span data-last-removed={last.rows_removed}>{t("rent.lastRemoved", { n: last.rows_removed })}</span></>}
          {last.rows_removed === 0 && last.rows_missing > 0 && <><br /><span data-last-kept={last.rows_missing}>{t("rent.lastKept", { n: last.rows_missing })}</span></>}</p>}
        {orders ? <Link href="/dashboard/rentals" className="w-fit font-semibold text-leaf">{t("rent.seeFigures")} →</Link> : null}
      </section>
      <KioskListUpload />
      <section data-kiosk-state={listed ?? 0} className="flex max-w-[640px] flex-col gap-1.5 rounded-[14px] border border-line bg-white p-5 text-sm">
        {listed ? <p>{t("k.up.inApp", { n: listed, when: listedLast ? when(listedLast.listed_at) : "—" })}</p> : <p className="text-muted">{t("k.up.none")}</p>}
        {listed ? <Link href="/dashboard/rentals/kiosks" className="w-fit font-semibold text-leaf">{t("k.up.seeModels")} →</Link> : null}
      </section>
      <h2 className="text-base font-bold">{t("byHand")}</h2>
      <form className="flex items-end gap-2"><label className="flex flex-col gap-1 text-xs font-semibold">Month<input type="month" name="month" defaultValue={month} className="h-10 rounded-[10px] border border-field bg-white px-3 text-sm" /></label><button className="h-10 rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">OK</button></form>
      <SaveForm action={saveMetrics} className="grid max-w-[640px] grid-cols-1 gap-2.5 rounded-[14px] border border-line bg-white p-5 sm:grid-cols-2">
        <input type="hidden" name="month" value={month} />
        {METRICS.map((m) => <label key={m} className="flex flex-col gap-1 text-xs font-semibold">{t(`metric.${m}`)}<input name={m} type="number" step="0.01" defaultValue={val(m)} className="h-10 rounded-[10px] border border-field px-3 text-sm" /></label>)}
        <button className="h-10 w-fit rounded-[10px] bg-charge px-4 text-sm font-bold text-forest">{t("save")}</button>
      </SaveForm>
      <h2 id="targets" className="scroll-mt-4 text-base font-bold">{t("t.title")}</h2>
      <SaveForm action={saveTarget} className="grid max-w-[640px] grid-cols-1 gap-2.5 rounded-[14px] border border-line bg-white p-5 sm:grid-cols-2">
        <input type="hidden" name="month" value={month} />
        <p className="text-sm text-muted sm:col-span-2">{t("t.help", { month: format.dateTime(new Date(`${month}-15T00:00:00Z`), { month: "long", year: "numeric" }) })}</p>
        <label className="flex flex-col gap-1 text-xs font-semibold">{t("t.rentals")}<input name="rentals" type="number" min="1" step="1" defaultValue={target?.rentals ?? ""} data-target-input="rentals" className="h-10 rounded-[10px] border border-field px-3 text-sm" /></label>
        <label className="flex flex-col gap-1 text-xs font-semibold">{t("t.sales")}<input name="sales" type="number" min="1" step="0.01" defaultValue={target?.sales ?? ""} data-target-input="sales" className="h-10 rounded-[10px] border border-field px-3 text-sm" /></label>
        <button className="h-10 w-fit rounded-[10px] bg-charge px-4 text-sm font-bold text-forest">{t("t.save")}</button>
      </SaveForm>
    </>
  );
}
