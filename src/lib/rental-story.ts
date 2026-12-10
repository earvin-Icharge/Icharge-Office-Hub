import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import { daysInMonth, perDay, peso, type RentalFigures } from "@/lib/rentals";

export type Tone = "act" | "watch" | "good" | "tip";
export type StoryAction = { key: string; tone: Tone; title: string; body: string; href?: string; cta?: string };
export type RentalStory = {
  /** The period's name ("December 2026", "2026") and the name of the one before it. */
  name: string; prevName: string | null; whole: boolean; fullDays: number; query: string;
  /** Change of the average a day against the period before, in percent (null when there is nothing to compare with). */
  change: { rentals: number | null; sales: number | null };
  trend: "up" | "down" | "flat" | null;
  lines: string[];
  targets: { key: "rentals" | "sales"; now: number; target: number; pct: number; text: string }[];
  actions: StoryAction[];
};

/**
 * Turns the rental figures into a short story and a list of things to do (owner's request, 10 Dec 2026: "tell me a story and help me improve
 * operation, not just figures"). The story is about the period chosen; the things to do are always as of the latest order.
 * A change of less than 5% a day reads as "steady".
 */
export async function rentalStory(f: RentalFigures): Promise<RentalStory> {
  const t = await getTranslations("dash.s");
  const format = await getFormatter();
  const at = (day: string) => new Date(`${day}T00:00:00+08:00`);
  const monthName = (m: string) => format.dateTime(at(m), { month: "long", year: "numeric", timeZone: "Asia/Manila" });
  const dayName = (d: string) => format.dateTime(at(d), { day: "numeric", month: "short", timeZone: "Asia/Manila" });
  const hourName = (h: number) => format.dateTime(new Date(Date.UTC(2000, 0, 1, (h % 24) - 8)), { hour: "numeric", timeZone: "Asia/Manila" });
  const weekday = (dow: number) => format.dateTime(new Date(Date.UTC(2024, 0, dow)), { weekday: "long", timeZone: "UTC" });

  const year = f.period === "year";
  const name = year ? String(f.year) : monthName(f.month);
  const prevName = f.prev ? (year ? String(f.year - 1) : monthName(f.prev.from_day)) : null;
  const leap = f.year % 4 === 0 && (f.year % 100 !== 0 || f.year % 400 === 0);
  const fullDays = year ? (leap ? 366 : 365) : daysInMonth(f.month);
  const cur = f.cur, days = cur.days, left = fullDays - days;
  const whole = left <= 0;
  const running = !whole && f.to_day === f.last_day;
  const query = year ? `?year=${f.year}` : `?month=${f.month.slice(0, 7)}`;
  const versus = (now: number, then: number | undefined) => (f.prev && then && days > 0 && f.prev.days > 0 ? Math.round(((now / days) / (then / f.prev.days) - 1) * 100) : null);
  const change = { rentals: versus(cur.rentals, f.prev?.rentals), sales: versus(Number(cur.sales), Number(f.prev?.sales)) };
  const trend = change.sales == null ? null : change.sales >= 5 ? "up" : change.sales <= -5 ? "down" : "flat";

  const lines = [
    whole ? t("headWhole", { period: name, rentals: cur.rentals, sales: peso(cur.sales) })
      : t("headRun", { period: name, from: dayName(f.from_day), to: dayName(f.to_day), rentals: cur.rentals, sales: peso(cur.sales) }),
    t("perDay", { rentals: perDay(cur.rentals, days), sales: `₱${perDay(Number(cur.sales), days)}` }),
    trend == null || !prevName ? t("vsNone") : trend === "flat" ? t("vsFlat", { prev: prevName }) : t(trend === "up" ? "vsUp" : "vsDown", { pct: Math.abs(change.sales!), prev: prevName }),
  ];
  if (running && days >= 3) lines.push(t("pace", { period: name, rentals: Math.round((cur.rentals / days) * fullDays), sales: peso((Number(cur.sales) / days) * fullDays) }));

  // Targets: how far along, and what it takes for the rest of a month that is still running.
  const targets: RentalStory["targets"] = [];
  for (const key of ["rentals", "sales"] as const) {
    const target = Number(f.target[key] ?? 0);
    if (!target) continue;
    const now = Number(cur[key]);
    const pct = Math.round((now / target) * 100);
    const show = (n: number) => (key === "sales" ? `₱${perDay(n, 1)}` : perDay(n, 1));
    const text = year ? t("tYear", { n: f.target.months })
      : !running ? t("tDone", { pct })
      : now >= target ? t("tReached")
      : now / days >= (target - now) / left ? t("tOn", { need: show((target - now) / left), left })
      : t("tNeed", { need: show((target - now) / left), left, now: show(now / days) });
    targets.push({ key, now, target, pct, text });
  }

  const actions: StoryAction[] = [];
  const dept = f.quiet.dept ?? t("theDept");
  const names = (list: { name: string; sn: string; diff: number }[]) =>
    list.slice(0, 3).map((k) => `${k.name || k.sn} (${k.diff < 0 ? "−" : "+"}${peso(Math.abs(Number(k.diff)))})`).join(", ");

  const old = Math.floor((Date.now() - new Date(f.last_at).getTime()) / 86_400_000);
  if (old >= 3) actions.push({ key: "stale", tone: "watch", title: t("a.stale.title", { n: old }), href: "/dashboard/metrics", cta: t("a.stale.cta"),
    body: t("a.stale.body", { when: format.dateTime(new Date(f.last_at), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }) }) });

  const u = f.unpaid_all;
  if (u.d30.n > 0) actions.push({ key: "unpaid", tone: "act", title: t("a.unpaid.title", { amount: peso(u.d30.amount), n: u.d30.n }),
    body: t("a.unpaid.body", { all: peso(u.amount), allN: u.n }), href: "/dashboard/rentals/unpaid?age=d30", cta: t("a.unpaid.cta") });
  else if (u.n > 0) actions.push({ key: "unpaid", tone: "watch", title: t("a.unpaid.titleOld", { all: peso(u.amount) }), body: t("a.unpaid.bodyOld", { allN: u.n }),
    href: "/dashboard/rentals/unpaid", cta: t("a.unpaid.cta") });

  if (f.quiet.n > 0) actions.push({ key: "quiet", tone: "act", title: t("a.quiet.title", { n: f.quiet.n }),
    body: t("a.quiet.body", { since: dayName(f.quiet.since), monthly: peso(Number(f.quiet.sales_before) / 2), sent: f.quiet.sent, dept }),
    href: `/dashboard/rentals${query}#quiet`, cta: t("a.quiet.cta") });

  if (prevName && f.movers.down_n > 0) actions.push({ key: "down", tone: "watch", title: t("a.down.title", { n: f.movers.down_n, prev: prevName }),
    body: t("a.down.body", { list: names(f.movers.down) }), href: `/dashboard/rentals${query}#movers`, cta: t("a.quiet.cta") });

  const tr = targets.find((x) => x.key === "rentals");
  if (!year && running && tr && tr.now < tr.target) {
    const need = (tr.target - tr.now) / left, behind = tr.now / days < need;
    actions.push(behind
      ? { key: "behind", tone: "watch", title: t("a.behind.title", { period: name }), body: t("a.behind.body", { now: tr.now, target: tr.target, need: perDay(tr.target - tr.now, left), left, rpd: perDay(tr.now, days) }) }
      : { key: "ahead", tone: "good", title: t("a.ahead.title", { period: name }), body: t("a.ahead.body", { now: tr.now, target: tr.target, pct: tr.pct, left }) });
  }

  if (prevName && f.movers.up_n > 0) actions.push({ key: "up", tone: "good", title: t("a.up.title", { n: f.movers.up_n, prev: prevName }),
    body: t("a.up.body", { list: names(f.movers.up) }), href: `/dashboard/rentals${query}#movers`, cta: t("a.quiet.cta") });

  if (f.collected.n > 0) actions.push({ key: "collected", tone: "good", title: t("a.collected.title", { amount: peso(f.collected.amount) }), body: t("a.collected.body", { n: f.collected.n }) });

  if (!year && running && f.target.months === 0) actions.push({ key: "noTarget", tone: "tip", title: t("a.noTarget.title", { period: name }), body: t("a.noTarget.body"),
    href: `/dashboard/metrics?month=${f.month.slice(0, 7)}#targets`, cta: t("a.noTarget.cta") });

  if (f.clients.unlinked.kiosks > 0) actions.push({ key: "unlinked", tone: "tip", title: t("a.unlinked.title", { n: f.clients.unlinked.kiosks }),
    body: t("a.unlinked.body", { sales: peso(f.clients.unlinked.sales), period: name }), href: "/clients", cta: t("a.unlinked.cta") });

  if (cur.rentals > 0) {
    const byDay = f.weekdays.filter((w) => w.days > 0).map((w) => ({ dow: w.dow, avg: w.rentals / w.days }));
    const best = byDay.reduce((a, b) => (b.avg > a.avg ? b : a), byDay[0]), slow = byDay.reduce((a, b) => (b.avg < a.avg ? b : a), byDay[0]);
    const hour = f.hours.indexOf(Math.max(...f.hours));
    if (best && slow) actions.push({ key: "peak", tone: "tip", title: t("a.peak.title", { day: weekday(best.dow), from: hourName(hour), to: hourName(hour + 1) }), body: t("a.peak.body", { slow: weekday(slow.dow) }) });
  }
  return { name, prevName, whole, fullDays, query, change, trend, lines, targets, actions };
}
