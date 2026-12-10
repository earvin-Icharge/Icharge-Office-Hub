import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { RENTAL_LENGTHS, perDay, peso, rentalFigures, type RentalMonth } from "@/lib/rentals";

export const metadata = { title: "Rentals" };
const card = "flex flex-col gap-3 rounded-[14px] border border-line bg-white p-[18px]";
const tile = "flex flex-[1_1_150px] flex-col gap-1 rounded-[14px] border border-line bg-white px-[18px] py-4";
const num = (n: number) => Number(n).toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** One line of a list with a bar: the label and the value as text, the bar under them (reads well on a 360 px phone). */
function BarRow({ label, sub, text, share, href }: { label: string; sub?: string; text: string; share: number; href?: string }) {
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 [overflow-wrap:anywhere]">{label}{sub && <span className="block text-xs text-muted">{sub}</span>}</span><b className="shrink-0">{text}</b></span>
      <span aria-hidden className="block h-2 rounded-sm bg-charge-soft"><span className="block h-full rounded-sm bg-forest" style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} /></span>
    </>
  );
  return href ? <Link href={href} className="flex flex-col gap-1">{body}</Link> : <div className="flex flex-col gap-1">{body}</div>;
}

/** Upright bars for a run of days or hours. Each bar carries its own value (hover or long-press); the line under the chart names the peak. */
function Columns({ values, titles, ticks, label }: { values: number[]; titles: string[]; ticks: string[]; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div role="img" aria-label={label} className="flex flex-col gap-1">
      <div className="flex h-28 items-end gap-[2px] border-b border-line">
        {values.map((v, i) => <div key={i} title={titles[i]} className="flex h-full min-w-0 flex-1 items-end"><div className="w-full rounded-t-[3px] bg-forest" style={{ height: v ? `${Math.max(3, (v / max) * 100)}%` : 0 }} /></div>)}
      </div>
      <div aria-hidden className="flex justify-between text-[11px] text-muted">{ticks.map((x) => <span key={x}>{x}</span>)}</div>
    </div>
  );
}

/** Rentals (spec 8): what the back office's rental orders say, month by month. Leaders only, like the Dashboard (strict rule). */
export default async function RentalsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.level !== "leader") notFound();
  const t = await getTranslations("dash.r");
  const td = await getTranslations("dash");
  const format = await getFormatter();
  const sp = await searchParams;
  const f = await rentalFigures(sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : undefined);
  const back = <Link href="/dashboard" className="text-sm font-semibold text-leaf">← {td("title")}</Link>;
  if (!f) {
    return (
      <>
        {back}
        <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
        <p className="text-sm text-muted">{td("rent.none")}</p>
        <Link href="/dashboard/metrics" className="inline-flex min-h-11 w-fit items-center rounded-[10px] bg-charge px-5 py-2 text-sm font-bold text-forest">{t("goUpload")}</Link>
      </>
    );
  }

  const at = (day: string) => new Date(`${day}T00:00:00+08:00`);
  const monthName = (m: string) => format.dateTime(at(m), { month: "long", year: "numeric", timeZone: "Asia/Manila" });
  const dayName = (d: string) => format.dateTime(at(d), { day: "numeric", month: "short", timeZone: "Asia/Manila" });
  const hourName = (h: number) => format.dateTime(new Date(Date.UTC(2000, 0, 1, (h % 24) - 8)), { hour: "numeric", timeZone: "Asia/Manila" });
  const none: RentalMonth = { month: f.month, rentals: 0, sales: 0, paid: 0, customers: 0, returning: 0, kiosks: 0, unpaid_n: 0, unpaid_amount: 0, days: f.days.length };
  const i = f.months.findIndex((m) => m.month === f.month);
  const cur = f.months[i] ?? none;
  const before = f.months.filter((m) => m.month < f.month).at(-1);
  const after = f.months.find((m) => m.month > f.month);
  const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
  const whole = f.days.length === daysIn(f.month);
  /** "▲ 4% a day vs October 2026": months of different length, or a month still running, are compared by their average a day. */
  const versus = (now: number, then: number | undefined) => {
    if (!before || !then || !cur.days || !before.days) return null;
    const change = Math.round(((now / cur.days) / (then / before.days) - 1) * 100);
    return t("vs", { arrow: change > 0 ? "▲" : change < 0 ? "▼" : "•", pct: Math.abs(change), month: monthName(before.month) });
  };
  const shown = f.months.slice(-13);
  const maxRentals = Math.max(1, ...shown.map((m) => m.rentals));
  const maxSales = Math.max(1, ...shown.map((m) => Number(m.sales)));
  const lastMonth = f.months.at(-1)!.month;
  const peakDay = f.days.reduce((a, b) => (b.rentals > a.rentals ? b : a), f.days[0]);
  const peakHour = f.hours.indexOf(Math.max(...f.hours));
  const maxWeekday = Math.max(0.0001, ...f.weekdays.map((w) => w.rentals / w.days));
  const lengths = RENTAL_LENGTHS.map((k) => f.durations[k] ?? 0);
  const allLengths = lengths.reduce((a, b) => a + b, 0);
  const sources = cur.rentals;
  const median = f.median_minutes == null ? "—" : f.median_minutes < 60 ? t("minutes", { n: f.median_minutes }) : t("hoursMin", { h: Math.floor(f.median_minutes / 60), m: f.median_minutes % 60 });
  const tickDays = [0, 7, 14, 21, f.days.length - 1].filter((x, k, a) => x < f.days.length && a.indexOf(x) === k).map((x) => String(Number(f.days[x].day.slice(8))));
  const soFar = (m: RentalMonth) => (m.month === lastMonth && m.days < daysIn(m.month) ? t("soFar", { day: dayName(f.last_day) }) : undefined);

  return (
    <>
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
        <Link href="/dashboard/metrics" className="inline-flex min-h-11 items-center rounded-[10px] border border-field bg-white px-4 py-2 text-sm font-semibold">{t("newer")}</Link>
      </div>
      <p className="text-sm text-muted">{t("sub", { when: format.dateTime(new Date(f.last_at), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }) })}</p>

      <nav aria-label={t("pickMonth")} className="flex flex-wrap items-center gap-2">
        {before ? <Link href={`/dashboard/rentals?month=${before.month.slice(0, 7)}`} className="inline-flex min-h-11 items-center rounded-[10px] border border-field bg-white px-3 py-2 text-sm font-semibold">‹ {monthName(before.month)}</Link> : null}
        <span data-month={f.month.slice(0, 7)} className="inline-flex min-h-11 items-center rounded-[10px] bg-forest px-4 py-2 text-sm font-bold text-white">{monthName(f.month)}</span>
        {after ? <Link href={`/dashboard/rentals?month=${after.month.slice(0, 7)}`} className="inline-flex min-h-11 items-center rounded-[10px] border border-field bg-white px-3 py-2 text-sm font-semibold">{monthName(after.month)} ›</Link> : null}
      </nav>
      {!whole && <p className="text-sm font-semibold">{t("partial", { from: dayName(f.from_day), to: dayName(f.to_day) })}</p>}

      <div className="flex flex-wrap gap-3" data-tiles>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="rentals">{num(cur.rentals)}</span><span className="text-sm">{t("rentals")}</span><span className="text-xs text-muted">{t("perDay", { n: perDay(cur.rentals, cur.days) })}</span>{versus(cur.rentals, before?.rentals) && <span className="text-xs text-muted">{versus(cur.rentals, before?.rentals)}</span>}</div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="sales">{peso(cur.sales)}</span><span className="text-sm">{t("sales")}</span><span className="text-xs text-muted">{t("perDay", { n: `₱${perDay(Number(cur.sales), cur.days)}` })}</span>{versus(Number(cur.sales), Number(before?.sales)) && <span className="text-xs text-muted">{versus(Number(cur.sales), Number(before?.sales))}</span>}</div>
        <div className={tile}><span className="font-display text-2xl font-bold">{cur.paid ? peso(Number(cur.sales) / cur.paid, 2) : "—"}</span><span className="text-sm">{t("avgPaid")}</span><span className="text-xs text-muted">{t("paidOf", { n: cur.paid })}</span></div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="customers">{num(cur.customers)}</span><span className="text-sm">{t("customers")}</span><span className="text-xs text-muted">{t("newBack", { fresh: cur.customers - cur.returning, back: cur.returning, pct: pct(cur.returning, cur.customers) })}</span></div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="kiosks">{num(cur.kiosks)}</span><span className="text-sm">{t("kiosks")}</span></div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="unpaid">{peso(cur.unpaid_amount)}</span><span className="text-sm">{t("unpaid")}</span><span className="text-xs text-muted">{t("unpaidN", { n: cur.unpaid_n })}</span></div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-base font-bold">{t("byDay")}</h2>
          <Columns label={t("byDay")} values={f.days.map((d) => d.rentals)} titles={f.days.map((d) => `${dayName(d.day)}: ${t("rentalsN", { n: d.rentals })}, ${peso(d.sales)}`)} ticks={tickDays} />
          <p className="text-sm text-muted">{peakDay && peakDay.rentals > 0 ? t("peakDay", { n: peakDay.rentals, day: dayName(peakDay.day) }) : "—"}</p>
        </section>
        <section className={card}>
          <h2 className="text-base font-bold">{t("byHour")}</h2>
          <Columns label={t("byHour")} values={f.hours} titles={f.hours.map((n, h) => `${hourName(h)}: ${t("rentalsN", { n })}`)} ticks={[0, 6, 12, 18, 23].map(hourName)} />
          <p className="text-sm text-muted">{cur.rentals > 0 ? t("peakHour", { from: hourName(peakHour), to: hourName(peakHour + 1), n: f.hours[peakHour] }) : "—"}</p>
        </section>
        <section className={card}>
          <h2 className="text-base font-bold">{t("byMonth")}</h2>
          {shown.map((m) => <BarRow key={m.month} href={`/dashboard/rentals?month=${m.month.slice(0, 7)}`} label={monthName(m.month)} sub={soFar(m)} text={num(m.rentals)} share={m.rentals / maxRentals} />)}
        </section>
        <section className={card}>
          <h2 className="text-base font-bold">{t("salesByMonth")}</h2>
          {shown.map((m) => <BarRow key={m.month} href={`/dashboard/rentals?month=${m.month.slice(0, 7)}`} label={monthName(m.month)} sub={soFar(m)} text={peso(m.sales)} share={Number(m.sales) / maxSales} />)}
        </section>
        <section className={card} data-top-kiosks>
          <h2 className="text-base font-bold">{t("top")}</h2>
          {f.kiosks.length === 0 && <p className="text-sm text-muted">{td("none")}</p>}
          {f.kiosks.map((k, n) => <BarRow key={k.sn} label={`${n + 1}. ${k.name || t("noNameKiosk")}`} sub={`${t("sn", { sn: k.sn })} · ${t("rentalsN", { n: k.rentals })}`} text={peso(k.sales)} share={Number(k.sales) / Math.max(1, Number(f.kiosks[0].sales))} />)}
        </section>
        <section className={card} data-quiet={f.quiet.n}>
          <h2 className="text-base font-bold">{t("quiet")}</h2>
          <p className="text-sm">{f.quiet.n > 0 ? t("quietHelp", { n: f.quiet.n, since: dayName(f.quiet.since) }) : t("quietNone")}</p>
          {f.quiet.n > f.quiet.list.length && <p className="text-xs text-muted">{t("quietTop")}</p>}
          <ul className="flex flex-col gap-2">
            {f.quiet.list.map((k) => <li key={k.sn} className="border-t border-line pt-2 text-sm [overflow-wrap:anywhere]"><b>{k.name || t("noNameKiosk")}</b><span className="block text-xs text-muted">{t("sn", { sn: k.sn })} · {t("quietLine", { day: dayName(k.last_day), n: k.before })}</span></li>)}
          </ul>
        </section>
        <section className={card}>
          <h2 className="text-base font-bold">{t("byWeekday")}</h2>
          {f.weekdays.map((w) => <BarRow key={w.dow} label={format.dateTime(new Date(Date.UTC(2024, 0, w.dow)), { weekday: "long", timeZone: "UTC" })} text={perDay(w.rentals, w.days)} share={w.rentals / w.days / maxWeekday} />)}
        </section>
        <section className={card}>
          <h2 className="text-base font-bold">{t("length")}</h2>
          {RENTAL_LENGTHS.map((k, n) => <BarRow key={k} label={t(`len.${k}`)} text={`${num(lengths[n])} · ${pct(lengths[n], allLengths)}%`} share={allLengths ? lengths[n] / allLengths : 0} />)}
        </section>
        <section className={card} data-staff>
          <h2 className="text-base font-bold">{t("staff")}</h2>
          <p className="text-xs text-muted">{t("staffHelp")}</p>
          {f.staff.map((s) => <BarRow key={s.name} label={s.name} sub={`${t("kiosksN", { n: s.kiosks })} · ${t("rentalsN", { n: s.rentals })}`} text={peso(s.sales)} share={Number(s.sales) / Math.max(1, ...f.staff.map((x) => Number(x.sales)))} />)}
        </section>
        <section className={card}>
          <h2 className="text-base font-bold">{t("money")}</h2>
          <p className="text-xs text-muted">{t("moneyHelp")}</p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("split")}</span><b>{peso(f.money.dividend)}</b></p>
          {(["platform", "branch", "agent"] as const).map((k) => <BarRow key={k} label={t(k)} text={`${peso(f.money[k])} · ${pct(Number(f.money[k]), Number(f.money.dividend))}%`} share={Number(f.money.dividend) ? Number(f.money[k]) / Number(f.money.dividend) : 0} />)}
        </section>
        <section className={`${card} lg:col-span-2`} data-more>
          <h2 className="text-base font-bold">{t("more")}</h2>
          <p className="flex justify-between gap-3 text-sm"><span>{t("free")}</span><b>{num(f.free)}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("elsewhere")}</span><b>{f.returned ? `${pct(f.returned_elsewhere, f.returned)}%` : "—"}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("median")}</span><b>{median}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("app")}</span><b>{sources ? `${pct(f.source.APP ?? 0, sources)}%` : "—"}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("h5")}</span><b>{sources ? `${pct(f.source.H5 ?? 0, sources)}%` : "—"}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("outNow")}</span><b>{num(f.renting_now)}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("office")}</span><b data-fig="office">{num(f.office)}</b></p>
          <p className="flex justify-between gap-3 text-sm"><span>{t("noName")}</span><b>{num(f.no_name)}</b></p>
        </section>
      </div>
    </>
  );
}
