import Link from "next/link";
import { SwipeHint } from "@/components/SwipeHint";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Battery } from "@/components/Battery";
import { BusinessIcon } from "@/components/BusinessIcon";
import { BusinessSwitch } from "@/components/BusinessSwitch";
import { createClient } from "@/lib/supabase/server";
import { PeriodFilter } from "@/components/rentals/PeriodFilter";
import { ActionList, StoryCard } from "@/components/rentals/StoryParts";
import { rentalStory } from "@/lib/rental-story";
import { perDay, readPeriod, rentalFigures } from "@/lib/rentals";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Dashboard" };
type Dept = { id: string; name: string; open: number; overdue: number; done_month: number; on_time_month: number };
type Counts = { by_department: Dept[] | null; projects: Record<string, number> | null; open_issues: Record<string, number> | null;
  attendance: Record<string, number>; pending: Record<string, number>; probation_due: number };

const tileCls = "flex flex-[1_1_130px] flex-col gap-1 rounded-[14px] border border-line bg-white px-[18px] py-4";
const tileGreen = `${tileCls} border-t-4 border-t-charge`;

/** Dashboard (spec 8): the whole company, for Leaders only (owner's strict rule, 10 Dec 2026). */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ month?: string; year?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.level !== "leader") notFound();
  const t = await getTranslations("dash");
  const tp = await getTranslations("projects");
  const format = await getFormatter();
  const supabase = await createClient();
  const want = readPeriod(await searchParams);
  const biz = viewer.defaultBusiness;
  const { data: countsRaw } = await supabase.rpc("dashboard_counts", { p_business: biz });
  const c = countsRaw as Counts;
  const month = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7);
  const [rent, { data: metrics }, { data: lateIssues }, { data: moneyIssues }] = await Promise.all([
    rentalFigures(want.month, want.year),
    supabase.from("business_metrics").select("business, metric, value, month").order("month", { ascending: false }).limit(50),
    supabase.from("issues").select("id, type:issue_types(name)").is("deleted_at", null).not("status", "in", "(resolved,closed)").lt("fix_due", new Date().toISOString()),
    supabase.from("issues").select("id, ref, title, business, type:issue_types!inner(name, is_finance), issue_amounts(amount)").is("deleted_at", null).not("status", "in", "(resolved,closed)").eq("type.is_finance", true),
  ]);
  const latest = (b: string, m: string) => metrics?.find((x) => x.business === b && x.metric === m);
  const fmt = (n: number | undefined) => (n == null ? "—" : Number(n).toLocaleString());
  const peso = (n: number | undefined) => (n == null ? "—" : `₱${Number(n).toLocaleString()}`);
  const monthLabel = format.dateTime(new Date(`${month}-15T00:00:00Z`), { month: "long", year: "numeric" });
  const depts = c.by_department ?? [];
  // iCharge rentals: worked out from the back office's rental orders, for the month or year chosen (the latest month by default).
  const rm = rent?.cur;
  const story = rent ? await rentalStory(rent) : null;
  const repeat = rm && rm.customers > 0 ? Math.round((rm.returning / rm.customers) * 100) : null;
  const day = (d: string) => format.dateTime(new Date(`${d}T00:00:00+08:00`), { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Manila" });
  const lateByType = [...((lateIssues ?? []) as unknown as { type: { name: string } | null }[]).reduce((m, x) => m.set(x.type?.name ?? "—", (m.get(x.type?.name ?? "—") ?? 0) + 1), new Map<string, number>())];
  const maxOpen = Math.max(1, ...depts.map((d) => d.open));
  // One business chosen: its panel takes the whole width, and on a computer screen its parts sit in two columns (owner's request, 14 Dec 2026).
  // "All business" stays as it was: the two panels side by side. On a phone nothing changes: one column, same order.
  const one = biz !== "all";
  const wide = one && !!rent && !!story;
  const cell = (at: string) => (wide ? `min-w-0 ${at}` : "contents");

  const businessPanels = (
    <div data-panels={biz} className={`grid grid-cols-1 gap-4 ${one ? "" : "lg:grid-cols-2"}`}>
      {(biz === "all" || biz === "icharge") && (
        <section data-panel="icharge" aria-label={t("icharge")} className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-charge-line bg-white p-[18px]">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-leaf"><BusinessIcon business="icharge" size={18} />{t("icharge")}</h2>
          {!latest("icharge", "kiosk_locations") && !rent && <p className="text-xs text-muted">{t("noFigures", { month: monthLabel })}</p>}
          {rent && story && <PeriodFilter f={rent} base="/dashboard" />}
          <div data-panel-grid={wide ? "two" : "one"} className={wide ? "grid grid-cols-1 gap-3 lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr] lg:gap-x-4" : "contents"}>
          {rent && story && (
            <>
              <div data-part="story" className={cell("lg:col-start-1 lg:row-start-1")}><StoryCard story={story} /></div>
              <div data-part="todo" className={cell("lg:col-start-2 lg:row-span-3 lg:row-start-1")}><ActionList story={story} limit={3} /></div>
            </>
          )}
          <div data-part="tiles" className={`flex flex-wrap gap-3 ${wide ? "min-w-0 lg:col-start-1 lg:row-start-2" : ""}`}>
            <div className={tileGreen}><span className="font-display text-2xl font-bold">{fmt(latest("icharge", "kiosk_locations")?.value)}</span><span className="text-sm">{t("kioskLocations")}</span></div>
            <div className={tileGreen}><span className="font-display text-2xl font-bold" data-fig="rentals-day">{rm ? perDay(rm.rentals, rm.days) : "—"}</span><span className="text-sm">{t("rentalsDay")}</span></div>
            <div className={tileGreen}><span className="font-display text-2xl font-bold" data-fig="sales-day">{rm ? `₱${perDay(Number(rm.sales), rm.days)}` : "—"}</span><span className="text-sm">{t("salesDay")}</span></div>
            <div className={tileGreen}><span className="font-display text-2xl font-bold" data-fig="kiosks">{rm ? rm.kiosks.toLocaleString("en-US") : "—"}</span><span className="text-sm">{t("kiosksRenting")}</span></div>
            <div className={tileGreen}><span className="font-display text-2xl font-bold">{c.open_issues?.icharge ?? 0}</span><span className="text-sm">{t("openKioskIssues")}</span></div>
          </div>
          <div data-part="repeat" className={`flex flex-col gap-1 ${wide ? "min-w-0 lg:col-start-1 lg:row-start-3" : ""}`}>
            <span className="text-sm">{t("repeat")}: <b data-fig="repeat">{repeat == null ? "—" : `${repeat}%`}</b></span>
            <Battery percent={repeat ?? 0} label={t("repeat")} />
          </div>
          </div>
          {rent && story
            ? <p className="text-xs text-muted" data-rental-source>{t("rentalSource", { from: day(rent.from_day), to: day(rent.to_day) })} <Link href={`/dashboard/rentals${story.query}`} className="font-semibold text-leaf">{t("rentalDetails")} →</Link></p>
            : <p className="text-xs text-muted" data-rental-source>{t("rent.none")} <Link href="/dashboard/metrics" className="font-semibold text-leaf">{t("r.goUpload")} →</Link></p>}
        </section>
      )}
      {(biz === "all" || biz === "iscreen") && (
        <section data-panel="iscreen" aria-label={t("iscreen")} className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-[#D9D1FB] bg-white p-[18px]">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-screen-text"><BusinessIcon business="iscreen" size={18} />{t("iscreen")}</h2>
          {!latest("iscreen", "slots_sold") && <p className="text-xs text-muted">{t("noFigures", { month: monthLabel })}</p>}
          <div data-panel-grid={one ? "two" : "one"} className={one ? "grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-x-4" : "contents"}>
          <div data-part="slots" className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm">{t("slots")}: <b>{t("slotsOf", { n: Number(latest("iscreen", "slots_sold")?.value ?? 0) })}</b></span>
            <div role="img" aria-label={t("slotsOf", { n: Number(latest("iscreen", "slots_sold")?.value ?? 0) })} className="grid grid-cols-10 gap-1">
              {Array.from({ length: 20 }, (_, i) => <span key={i} className={`h-5 rounded ${i < Number(latest("iscreen", "slots_sold")?.value ?? 0) ? "bg-screen" : "border border-[#D9D1FB] bg-screen-soft"}`} />)}
            </div>
          </div>
          <div data-part="tiles" className="flex min-w-0 flex-wrap gap-3">
            <div className={tileCls}><span className="font-display text-2xl font-bold">{fmt(latest("iscreen", "proposals_waiting")?.value)}</span><span className="text-sm">{t("proposals")}</span></div>
            <div className={tileCls}><span className="font-display text-2xl font-bold">{peso(latest("iscreen", "ad_sales_month")?.value)}</span><span className="text-sm">{t("adSales")}</span></div>
            <div className={tileCls}><span className="font-display text-2xl font-bold">{c.open_issues?.iscreen ?? 0}</span><span className="text-sm">{t("openAdIssues")}</span></div>
          </div>
          </div>
        </section>
      )}
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <BusinessSwitch value={biz} />
          <Link href="/dashboard/metrics" className="inline-flex h-11 items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("enterFigures")}</Link>
        </div>
      </div>
      {businessPanels}
      <section className="overflow-x-auto rounded-[14px] border border-line bg-white p-[18px]">
        <h2 className="mb-2 text-base font-bold">{t("byDept")}</h2>
        <SwipeHint className="mb-2" />
        <table className="w-full min-w-[560px] text-sm">
          <thead><tr className="text-left text-xs text-muted"><th className="py-2">{t("dept")}</th><th className="py-2">{t("open")}</th><th className="py-2">{t("overdue")}</th><th className="py-2">{t("onTime")}</th></tr></thead>
          <tbody>{depts.map((d) => {
            const onTime = d.done_month ? Math.round((d.on_time_month / d.done_month) * 100) : null;
            return (
              <tr key={d.id} className="border-t border-line">
                <td className="py-2 font-semibold">{d.name}</td>
                <td className="py-2"><span className="flex items-center gap-2"><span className="inline-block h-2.5 rounded-full bg-charge" style={{ width: `${(d.open / maxOpen) * 120 + 2}px` }} aria-hidden />{d.open}</span></td>
                <td className={`py-2 ${d.overdue ? "font-semibold text-danger" : ""}`}>{d.overdue}</td>
                <td className="py-2">{onTime == null ? "—" : <span className="flex items-center gap-2"><span className="w-24"><Battery percent={onTime} label={`${d.name}: ${onTime}%`} /></span>{onTime}%</span>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-[18px]">
          <h2 className="text-base font-bold">{t("projects")}</h2>
          {["planning", "active", "on_hold", "done"].map((s) => <p key={s} className="flex justify-between text-sm"><span>{tp(`status.${s}`)}</span><b>{c.projects?.[s] ?? 0}</b></p>)}
        </section>
        <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-[18px]">
          <h2 className="text-base font-bold">{t("attendanceToday")}</h2>
          {[["office", t("office")], ["wfh", t("wfh")], ["field", t("field")], ["leave", t("leave")], ["at_work", t("atWork")]].map(([k, l]) => <p key={k} className="flex justify-between text-sm"><span>{l}</span><b>{c.attendance[k] ?? 0}</b></p>)}
          {viewer.hr && <p className="flex justify-between text-sm"><Link href="/hr/attendance?tab=flags" className="text-leaf">{t("flags")}</Link><b>{c.attendance.flags ?? 0}</b></p>}
        </section>
        <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-[18px]">
          <h2 className="text-base font-bold">{t("issuesLate")}</h2>
          {lateByType.length === 0 ? <p className="text-sm text-muted">{t("none")}</p> : lateByType.map(([k, n]) => <p key={k} className="flex justify-between gap-3 text-sm"><span>{k}</span><b className="text-danger">{n}</b></p>)}
        </section>
        <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-[18px]">
          <h2 className="text-base font-bold">{t("pending")}</h2>
          <p className="flex justify-between text-sm"><Link href="/hr/leave" className="text-leaf">{t("pendingLeave")}</Link><b>{c.pending.leave}</b></p>
          <p className="flex justify-between text-sm"><Link href="/settings/access" className="text-leaf">{t("pendingAccess")}</Link><b>{c.pending.access}</b></p>
          <p className="flex justify-between text-sm"><Link href="/performance" className="text-leaf">{t("pendingReviews")}</Link><b>{c.pending.reviews_to_sign}</b></p>
          {viewer.hr && <p className="flex justify-between text-sm"><span>{t("probation")}</span><b>{c.probation_due}</b></p>}
        </section>
        <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-[18px] lg:col-span-2">
          <h2 className="text-base font-bold">{t("moneyIssues")}</h2>
          {((moneyIssues ?? []) as unknown as { id: string; ref: number; title: string; issue_amounts: { amount: number } | null }[]).map((i) => (
            <p key={i.id} className="flex justify-between gap-3 text-sm"><Link href={`/issues/${i.id}`} className="text-leaf">ISS-{i.ref} {i.title}</Link><b>{i.issue_amounts ? `₱${Number(i.issue_amounts.amount).toLocaleString()}` : "—"}</b></p>
          ))}
          {(moneyIssues ?? []).length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
          <p className="flex justify-between text-sm"><Link href="/cs/refunds" className="text-leaf">{t("pendingRefunds")}</Link><b>{c.pending.refunds}</b></p>
          <a href={`/api/export/attendance?month=${month}`} className="text-sm font-semibold text-leaf">{t("exportAttendance")}</a>
        </section>
      </div>
    </>
  );
}
