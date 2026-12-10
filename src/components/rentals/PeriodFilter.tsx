import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import type { RentalFigures } from "@/lib/rentals";

const chip = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] px-3 py-2 text-sm";
const on = `${chip} bg-charge font-bold text-forest`;
const off = `${chip} border border-field bg-white font-semibold`;
const part = `${chip} border border-charge-ring bg-charge-soft font-semibold text-leaf`;
const dead = `${chip} border border-line text-field`;

/**
 * Year and month filter for the rental figures (owner's request, 10 Dec 2026): tap a year for the whole year, tap a month for that month.
 * Only years and months that have orders can be chosen. `base` is the page ("/dashboard" or "/dashboard/rentals").
 */
export async function PeriodFilter({ f, base }: { f: RentalFigures; base: string }) {
  const t = await getTranslations("dash.s");
  const format = await getFormatter();
  const have = new Set(f.months.map((m) => m.month.slice(0, 7)));
  const years = [...new Set(f.months.map((m) => m.month.slice(0, 4)))];
  const year = String(f.year);
  const month = f.period === "month" ? f.month.slice(0, 7) : null;
  const short = (m: number) => format.dateTime(new Date(Date.UTC(2024, m, 15)), { month: "short", timeZone: "UTC" });
  return (
    <nav aria-label={t("pick")} data-period={f.period} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-12 text-xs font-semibold text-muted">{t("year")}</span>
        {years.map((y) => <Link key={y} href={`${base}?year=${y}`} data-year={y === year ? y : undefined} aria-current={y === year && !month ? "true" : undefined} className={y === year ? (month ? part : on) : off}>{y}</Link>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-12 text-xs font-semibold text-muted">{t("month")}</span>
        {Array.from({ length: 12 }, (_, i) => {
          const key = `${year}-${String(i + 1).padStart(2, "0")}`;
          if (!have.has(key)) return <span key={key} aria-hidden className={dead}>{short(i)}</span>;
          return <Link key={key} href={`${base}?month=${key}`} data-month={key === month ? key : undefined} aria-current={key === month ? "true" : undefined} className={key === month ? on : off}>{short(i)}</Link>;
        })}
      </div>
    </nav>
  );
}
