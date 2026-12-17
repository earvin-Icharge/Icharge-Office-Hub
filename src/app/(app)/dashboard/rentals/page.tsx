import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Flash } from "@/components/Flash";
import { PickOne } from "@/components/PickOne";
import { PeriodFilter } from "@/components/rentals/PeriodFilter";
import { RentalColumns } from "@/components/rentals/RentalColumns";
import { ActionList, Delta, StoryCard } from "@/components/rentals/StoryParts";
import { green } from "@/lib/rental-colors";
import { rentalStory } from "@/lib/rental-story";
import { getPeople } from "@/lib/people";
import { modelAndScreen } from "@/lib/kiosk-models";
import { QUIET_CHECK_DAYS, RENTAL_LENGTHS, daysInMonth, perDay, peso, readPeriod, rentalFigures, type RentalMonth, type RentalMover, type RentalQuiet } from "@/lib/rentals";
import { getViewer } from "@/lib/viewer";
import { sendQuiet, sendQuietTop } from "../actions";
import { SaveForm } from "@/components/SaveForm";

export const metadata = { title: "Rentals" };
const card = "flex min-w-0 flex-col gap-3 rounded-[14px] border border-line bg-white p-[18px]";
const tile = "flex flex-[1_1_150px] flex-col gap-1 rounded-[14px] border border-line border-t-4 border-t-charge bg-white px-[18px] py-4";
const num = (n: number) => Number(n).toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** One line of a list with a bar: the label and the value as text, the bar under them (reads well on a 360 px phone). Stronger green = higher. */
function BarRow({ label, sub, text, share, href }: { label: string; sub?: string; text: string; share: number; href?: string }) {
  const w = Math.max(0, Math.min(1, share));
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 [overflow-wrap:anywhere]">{label}{sub && <span className="block text-xs text-muted">{sub}</span>}</span><b className="shrink-0">{text}</b></span>
      <span aria-hidden className="block h-2 rounded-full bg-charge-soft"><span className="block h-full rounded-full" style={{ width: `${w * 100}%`, background: green(w) }} /></span>
    </>
  );
  return href ? <Link href={href} className="flex flex-col gap-1">{body}</Link> : <div className="flex flex-col gap-1">{body}</div>;
}

/** Rentals (spec 8): what the rental orders say and what to do about it, for a month or a whole year. Leaders only, like the Dashboard (strict rule). */
export default async function RentalsPage({ searchParams }: { searchParams: Promise<{ month?: string; year?: string; sent?: string; had?: string; top?: string; skipped?: string; to?: string; due?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.level !== "leader") notFound();
  const t = await getTranslations("dash.r");
  const ts = await getTranslations("dash.s");
  const td = await getTranslations("dash");
  const tk = await getTranslations("dash.k");
  const format = await getFormatter();
  const sp = await searchParams;
  const want = readPeriod(sp);
  const f = await rentalFigures(want.month, want.year);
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
  const story = await rentalStory(f);
  const cur = f.cur, year = f.period === "year";

  const at = (day: string) => new Date(`${day}T00:00:00+08:00`);
  const monthName = (m: string) => format.dateTime(at(m), { month: "long", year: "numeric", timeZone: "Asia/Manila" });
  const monthShort = (m: string) => format.dateTime(at(m), { month: "short", timeZone: "Asia/Manila" });
  const dayName = (d: string) => format.dateTime(at(d), { day: "numeric", month: "short", timeZone: "Asia/Manila" });
  /** The Manila day ("2026-12-16") of a moment from the database. */
  const manilaDay = (moment: string) => new Date(moment).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const hourName = (h: number) => format.dateTime(new Date(Date.UTC(2000, 0, 1, (h % 24) - 8)), { hour: "numeric", timeZone: "Asia/Manila" });
  const weekday = (dow: number) => format.dateTime(new Date(Date.UTC(2024, 0, dow)), { weekday: "long", timeZone: "UTC" });
  const vsDay = story.prevName ? ts("vsDay", { prev: story.prevName }) : "";

  // The one chart: day by day for a month, month by month for a year.
  const inYear = f.months.filter((m) => m.month.slice(0, 4) === String(f.year));
  const chart = year
    ? { title: ts("chartMonths"), values: inYear.map((m) => m.rentals), readouts: inYear.map((m) => ts("read", { when: monthName(m.month), rentals: m.rentals, sales: peso(m.sales) })),
        ticks: [inYear[0], inYear[Math.floor((inYear.length - 1) / 2)], inYear.at(-1)!].filter((m, k, a) => a.indexOf(m) === k).map((m) => monthShort(m.month)) }
    : { title: t("byDay"), values: f.days.map((d) => d.rentals), readouts: f.days.map((d) => ts("read", { when: dayName(d.day), rentals: d.rentals, sales: peso(d.sales) })),
        ticks: [0, 7, 14, 21, f.days.length - 1].filter((x, k, a) => x < f.days.length && a.indexOf(x) === k).map((x) => String(Number(f.days[x].day.slice(8)))) };

  const shown = f.months.slice(-13);
  const maxRentals = Math.max(1, ...shown.map((m) => m.rentals));
  const maxSales = Math.max(1, ...shown.map((m) => Number(m.sales)));
  const lastMonth = f.months.at(-1)!.month;
  const soFar = (m: RentalMonth) => (m.month === lastMonth && m.days < daysInMonth(m.month) ? t("soFar", { day: dayName(f.last_day) }) : undefined);
  const peakHour = f.hours.indexOf(Math.max(...f.hours));
  const byDay = f.weekdays.filter((w) => w.days > 0);
  const maxWeekday = Math.max(0.0001, ...byDay.map((w) => w.rentals / w.days));
  const best = byDay.reduce((a, b) => (b.rentals / b.days > a.rentals / a.days ? b : a), byDay[0]);
  const slow = byDay.reduce((a, b) => (b.rentals / b.days < a.rentals / a.days ? b : a), byDay[0]);
  const lengths = RENTAL_LENGTHS.map((k) => f.durations[k] ?? 0);
  const allLengths = lengths.reduce((a, b) => a + b, 0);
  const median = f.median_minutes == null ? "—" : f.median_minutes < 60 ? t("minutes", { n: f.median_minutes }) : t("hoursMin", { h: Math.floor(f.median_minutes / 60), m: f.median_minutes % 60 });
  const top10 = f.kiosks.reduce((a, k) => a + Number(k.sales), 0);
  // Kiosks gone quiet go to their account manager as a task; for a kiosk with none the Leader picks the person (owner's decision, 11 Dec 2026).
  const open = (k: RentalQuiet) => k.task_id != null && k.task_status !== "done";
  const nextTop = f.quiet.all.filter((k) => !open(k)).slice(0, 10);       // the same order as the database's "10 biggest"
  const topNeedsPick = nextTop.some((k) => !k.manager_id);
  const people = f.quiet.n > f.quiet.with_task ? (await getPeople()).map((p) => ({ value: p.id, label: p.position ? `${p.name} · ${p.position}` : p.name })) : [];
  const isDay = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const ok = sp.sent ? ts("sentOk", { ref: Number(sp.sent), name: sp.to ?? "", day: isDay(sp.due) ? dayName(sp.due!) : "" })
    : sp.had ? ts("sentHad", { ref: Number(sp.had), name: sp.to ?? "" })
    : sp.top != null ? [ts("sentTop", { n: Number(sp.top) }), Number(sp.skipped) > 0 ? ts("sentSkipped", { n: Number(sp.skipped) }) : ""].filter(Boolean).join(" ")
    : null;
  const sendBtn = "min-h-11 rounded-[10px] border border-field bg-white px-3 py-2 text-left text-sm font-semibold";

  const mover = (k: RentalMover, down: boolean) => (
    <li key={k.sn} className="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm">
      <span className="min-w-0 [overflow-wrap:anywhere]">{k.name || t("noNameKiosk")}<span className="block text-xs text-muted">{ts("moverSub", { now: `₱${perDay(Number(k.now_sales), cur.days)}`, before: `₱${perDay(Number(k.before_sales), f.prev?.days ?? 0)}` })}</span></span>
      <b className={`shrink-0 ${down ? "text-danger" : "text-leaf"}`}>{down ? "−" : "+"}{peso(Math.abs(Number(k.diff)))}</b>
    </li>
  );
  const quietLine = (k: RentalQuiet) => (
    <li key={k.sn} data-quiet-sn={k.sn} data-quiet-manager={k.manager_id ? "yes" : "no"} data-quiet-task={k.task_status ?? ""}
      className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 border-t border-line pt-2 text-sm">
      <span className="min-w-0 flex-[1_1_220px] [overflow-wrap:anywhere]"><b>{k.name || t("noNameKiosk")}</b>
        <span className="block text-xs text-muted">{t("sn", { sn: k.sn })} · {ts("quietSub", { day: dayName(k.last_day), n: k.before, sales: peso(k.before_sales) })}</span>
        <span className="block text-xs text-muted" data-quiet-who>{k.manager ? ts("manager", { name: k.manager }) : ts("noManager")}</span>
        <span className="block text-xs text-muted" data-quiet-model={k.model ?? ""}>{tk("modelLine", { model: modelAndScreen(tk, k) })}</span>
        {k.task_status === "done" && k.task_done_at && (
          <span className="mt-1 block rounded-lg bg-charge-soft px-2 py-1.5 text-xs" data-quiet-result>
            <Link href={`/tasks/${k.task_id}`} className="font-semibold text-leaf">T-{k.task_ref}</Link> · {ts("checked", { name: k.task_to ?? "", day: dayName(manilaDay(k.task_done_at)), note: k.task_note ?? "" })}
          </span>
        )}
      </span>
      {open(k)
        ? <Link href={`/tasks/${k.task_id}`} data-quiet-open className="inline-flex min-h-11 items-center rounded-[10px] bg-charge-soft px-3 py-2 text-sm font-semibold text-leaf">{ts("sentAs", { ref: k.task_ref ?? 0, name: k.task_to ?? "", day: k.task_due ? dayName(manilaDay(k.task_due)) : "" })}</Link>
        : k.manager_id
          ? <SaveForm action={sendQuiet}><input type="hidden" name="sn" value={k.sn} /><input type="hidden" name="q" value={story.query} /><button className={sendBtn}>{ts("send", { name: k.manager ?? "" })}</button></SaveForm>
          : <SaveForm action={sendQuiet} data-quiet-pick className="flex min-w-0 flex-[0_1_340px] flex-wrap items-start gap-2"><input type="hidden" name="sn" value={k.sn} /><input type="hidden" name="q" value={story.query} />
              <span className="min-w-0 flex-[1_1_180px]"><PickOne name="to" label={ts("pickLabel")} options={people} empty={ts("pickPerson")} required compact /></span>
              <button className={sendBtn}>{ts("sendPick")}</button>
            </SaveForm>}
    </li>
  );

  return (
    <>
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
        <Link href="/dashboard/metrics" className="inline-flex min-h-11 items-center rounded-[10px] border border-field bg-white px-4 py-2 text-sm font-semibold">{t("newer")}</Link>
      </div>
      <p className="text-sm text-muted">{t("sub", { when: format.dateTime(new Date(f.last_at), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }) })}</p>
      <PeriodFilter f={f} base="/dashboard/rentals" />

      <StoryCard story={story} />
      <ActionList story={story} fold={4} />

      <div className="flex flex-wrap gap-3" data-tiles>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="rentals">{num(cur.rentals)}</span><span className="text-sm">{t("rentals")}</span><span className="text-xs text-muted">{t("perDay", { n: perDay(cur.rentals, cur.days) })}</span><Delta pct={story.change.rentals} label={vsDay} /></div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="sales">{peso(cur.sales)}</span><span className="text-sm">{t("sales")}</span><span className="text-xs text-muted">{t("perDay", { n: `₱${perDay(Number(cur.sales), cur.days)}` })}</span><Delta pct={story.change.sales} label={vsDay} /></div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="customers">{num(cur.customers)}</span><span className="text-sm">{t("customers")}</span><span className="text-xs text-muted">{t("newBack", { fresh: cur.customers - cur.returning, back: cur.returning, pct: pct(cur.returning, cur.customers) })}</span></div>
        <div className={tile}><span className="font-display text-2xl font-bold" data-fig="kiosks">{num(cur.kiosks)}</span><span className="text-sm">{t("kiosks")}</span><span className="text-xs text-muted">{ts("kiosksOf", { n: f.kiosks_90 })}</span>{cur.kiosks > 0 && <span className="text-xs text-muted">{ts("avgKiosk", { sales: peso(Number(cur.sales) / cur.kiosks) })}</span>}</div>
      </div>

      <section className={card} data-chart>
        <h2 className="text-base font-bold">{chart.title}</h2>
        <RentalColumns key={`${f.period}-${f.month}`} label={chart.title} values={chart.values} readouts={chart.readouts} ticks={chart.ticks} />
        <p className="text-xs text-muted">{ts("chartHelp")}</p>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={card} data-top-kiosks>
          <h2 className="text-base font-bold">{t("top")}</h2>
          {f.kiosks.length === 0 ? <p className="text-sm text-muted">{td("none")}</p> : <p className="text-sm">{ts("topShare", { pct: pct(top10, Number(cur.sales)) })}</p>}
          {f.kiosks.map((k, n) => <BarRow key={k.sn} label={`${n + 1}. ${k.name || t("noNameKiosk")}`} sub={`${t("sn", { sn: k.sn })} · ${t("rentalsN", { n: k.rentals })}`} text={peso(k.sales)} share={Number(k.sales) / Math.max(1, Number(f.kiosks[0].sales))} />)}
        </section>
        <section className={`${card} scroll-mt-4`} id="movers" data-movers>
          <h2 className="text-base font-bold">{story.prevName ? ts("movers", { prev: story.prevName }) : ts("moversTitle")}</h2>
          {!story.prevName ? <p className="text-sm text-muted">{ts("vsNone")}</p> : (
            <>
              <p className="text-xs text-muted">{ts("moversHelp")}</p>
              <h3 className="text-sm font-bold text-danger">▼ {ts("down", { n: f.movers.down_n })}</h3>
              {f.movers.down.length === 0 ? <p className="text-sm text-muted">{td("none")}</p> : <ul className="flex flex-col gap-2">{f.movers.down.map((k) => mover(k, true))}</ul>}
              <h3 className="text-sm font-bold text-leaf">▲ {ts("up", { n: f.movers.up_n })}</h3>
              {f.movers.up.length === 0 ? <p className="text-sm text-muted">{td("none")}</p> : <ul className="flex flex-col gap-2">{f.movers.up.map((k) => mover(k, false))}</ul>}
            </>
          )}
        </section>

        <section className={`${card} scroll-mt-4 lg:col-span-2`} id="quiet" data-quiet={f.quiet.n}>
          <h2 className="text-base font-bold">{t("quiet")}</h2>
          <Flash ok={ok} error={sp.error} />
          <p className="text-sm">{f.quiet.n > 0 ? t("quietHelp", { n: f.quiet.n, since: dayName(f.quiet.since) }) : t("quietNone")}</p>
          <Link href="/dashboard/rentals/kiosks" data-models-link className="w-fit text-sm font-semibold text-leaf">{tk("link")} →</Link>
          {f.quiet.n > 0 && (
            <p className="text-sm text-ink-2" data-quiet-count={`${f.quiet.with_task}/${f.quiet.checked}/${f.quiet.no_manager}`}>
              {ts("quietCount", { open: f.quiet.with_task, checked: f.quiet.checked, none: f.quiet.no_manager })}
              {f.quiet.no_manager > 0 && <> {ts("noManagerHint")} <Link href="/clients" className="font-semibold text-leaf underline">{ts("clientsLink")}</Link></>}
            </p>
          )}
          {nextTop.length > 0 && (
            <SaveForm action={sendQuietTop} data-quiet-top={nextTop.length} className="flex flex-col gap-1.5"><input type="hidden" name="q" value={story.query} />
              {topNeedsPick && (
                <span className="flex max-w-[380px] flex-col gap-1 text-sm font-semibold">{ts("pickTopLabel")}
                  <PickOne name="to" label={ts("pickTopLabel")} options={people} empty={ts("pickPerson")} required compact />
                </span>
              )}
              <button className="min-h-11 w-fit rounded-[10px] bg-charge px-4 py-2 text-left text-sm font-bold text-forest">{ts(topNeedsPick ? "sendTopPick" : "sendTop", { n: nextTop.length })}</button>
              <span className="text-xs text-muted">{ts("sendHelp", { days: QUIET_CHECK_DAYS })}</span>
            </SaveForm>
          )}
          <ul className="flex flex-col gap-2">{f.quiet.all.slice(0, 5).map(quietLine)}</ul>
          {f.quiet.all.length > 5 && (
            <details><summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-leaf">{ts("showAll", { n: f.quiet.all.length - 5 })}</summary>
              <ul className="mt-2 flex flex-col gap-2">{f.quiet.all.slice(5).map(quietLine)}</ul>
            </details>
          )}
        </section>

        <section className={card} data-clients>
          <h2 className="text-base font-bold">{ts("byClient")}</h2>
          {f.clients.top.length === 0 ? <p className="text-sm text-muted">{ts("byClientNone")}</p>
            : f.clients.top.map((c) => <BarRow key={c.id} href={`/clients/${c.id}`} label={c.name} sub={`${t("kiosksN", { n: c.kiosks })} · ${t("rentalsN", { n: c.rentals })}`} text={peso(c.sales)} share={Number(c.sales) / Math.max(1, Number(f.clients.top[0].sales))} />)}
          {f.clients.unlinked.kiosks > 0 && <p className="text-sm">{ts("unlinkedLine", { n: f.clients.unlinked.kiosks, sales: peso(f.clients.unlinked.sales) })} <Link href="/clients" className="font-semibold text-leaf">{ts("a.unlinked.cta")} →</Link></p>}
        </section>
        <section className={card} data-when>
          <h2 className="text-base font-bold">{ts("when")}</h2>
          <RentalColumns key={`h-${f.period}-${f.month}`} label={t("byHour")} values={f.hours} readouts={f.hours.map((n, h) => ts("readHour", { from: hourName(h), to: hourName(h + 1), rentals: n }))} ticks={[0, 6, 12, 18, 23].map(hourName)} />
          {cur.rentals > 0 && best && slow && <p className="text-sm">{t("peakHour", { from: hourName(peakHour), to: hourName(peakHour + 1), n: f.hours[peakHour] })} {ts("weekdayLine", { best: weekday(best.dow), bestN: perDay(best.rentals, best.days), slow: weekday(slow.dow), slowN: perDay(slow.rentals, slow.days) })}</p>}
        </section>
      </div>

      <details data-more className="rounded-[14px] border border-line bg-white">
        <summary className="flex min-h-12 cursor-pointer flex-wrap items-baseline gap-x-3 px-[18px] py-3 text-base font-bold">{ts("more")}<span className="text-xs font-normal text-muted">{ts("moreHelp")}</span></summary>
        <div className="grid grid-cols-1 gap-4 border-t border-line p-[18px] lg:grid-cols-2">
          <section className={card}>
            <h2 className="text-base font-bold">{t("byMonth")}</h2>
            {shown.map((m) => <BarRow key={m.month} href={`/dashboard/rentals?month=${m.month.slice(0, 7)}`} label={monthName(m.month)} sub={soFar(m)} text={num(m.rentals)} share={m.rentals / maxRentals} />)}
          </section>
          <section className={card}>
            <h2 className="text-base font-bold">{t("salesByMonth")}</h2>
            {shown.map((m) => <BarRow key={m.month} href={`/dashboard/rentals?month=${m.month.slice(0, 7)}`} label={monthName(m.month)} sub={soFar(m)} text={peso(m.sales)} share={Number(m.sales) / maxSales} />)}
          </section>
          <section className={card}>
            <h2 className="text-base font-bold">{t("byWeekday")}</h2>
            {byDay.map((w) => <BarRow key={w.dow} label={weekday(w.dow)} text={perDay(w.rentals, w.days)} share={w.rentals / w.days / maxWeekday} />)}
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
          <section className={`${card} lg:col-span-2`}>
            <h2 className="text-base font-bold">{ts("moreAbout", { period: story.name })}</h2>
            <p className="flex justify-between gap-3 text-sm"><span>{t("avgPaid")}</span><b>{cur.paid ? peso(Number(cur.sales) / cur.paid, 2) : "—"}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{ts("unpaidPeriod", { n: cur.unpaid_n })}</span><b data-fig="unpaid">{peso(cur.unpaid_amount)}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("free")}</span><b>{num(f.free)}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("elsewhere")}</span><b>{f.returned ? `${pct(f.returned_elsewhere, f.returned)}%` : "—"}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("median")}</span><b>{median}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("app")}</span><b>{cur.rentals ? `${pct(f.source.APP ?? 0, cur.rentals)}%` : "—"}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("h5")}</span><b>{cur.rentals ? `${pct(f.source.H5 ?? 0, cur.rentals)}%` : "—"}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("outNow")}</span><b>{num(f.renting_now)}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("office")}</span><b data-fig="office">{num(f.office)}</b></p>
            <p className="flex justify-between gap-3 text-sm"><span>{t("noName")}</span><b>{num(f.no_name)}</b></p>
          </section>
        </div>
      </details>
    </>
  );
}
