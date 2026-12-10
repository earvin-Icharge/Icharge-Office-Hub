import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { green } from "@/lib/rental-colors";
import { peso } from "@/lib/rentals";
import type { RentalStory, StoryAction, Tone } from "@/lib/rental-story";

const TONE: Record<Tone, { edge: string; label: string }> = {
  act: { edge: "border-l-danger", label: "bg-danger-soft text-danger" },
  watch: { edge: "border-l-warn", label: "bg-warn-soft text-warn" },
  good: { edge: "border-l-charge", label: "bg-charge-soft text-leaf" },
  tip: { edge: "border-l-sage", label: "bg-paper text-muted" },
};

/** "▲ 8%" in green, "▼ 5%" in red, "• 0%" in grey: the change of the average a day against the period before. */
export function Delta({ pct, label }: { pct: number | null; label: string }) {
  if (pct == null) return null;
  const cls = pct > 0 ? "bg-charge-soft text-leaf" : pct < 0 ? "bg-danger-soft text-danger" : "bg-paper text-muted";
  return <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted"><b className={`rounded-md px-1.5 py-0.5 ${cls}`}>{pct > 0 ? "▲" : pct < 0 ? "▼" : "•"} {Math.abs(pct)}%</b>{label}</span>;
}

/** A bar from 0 to the target; past the target it stays full. */
export function TargetBar({ story }: { story: RentalStory }) {
  return story.targets.length === 0 ? null : (
    <TargetRows story={story} />
  );
}
async function TargetRows({ story }: { story: RentalStory }) {
  const t = await getTranslations("dash.s");
  return (
    <div className="flex flex-col gap-2.5" data-targets>
      {story.targets.map((x) => (
        <div key={x.key} className="flex flex-col gap-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span>{t(x.key === "rentals" ? "tRentals" : "tSales", { now: x.key === "sales" ? peso(x.now) : x.now.toLocaleString("en-US"), target: x.key === "sales" ? peso(x.target) : x.target.toLocaleString("en-US") })}</span>
            <b data-target={x.key}>{x.pct}%</b>
          </span>
          <span role="img" aria-label={`${x.pct}%`} className="block h-2.5 rounded-full bg-white ring-1 ring-charge-line"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, x.pct)}%`, background: green(Math.min(1, x.pct / 100)) }} /></span>
          <span className="text-xs text-muted">{x.text}</span>
        </div>
      ))}
    </div>
  );
}

/** The story in a few sentences, with a one-word verdict. */
export async function StoryCard({ story, children }: { story: RentalStory; children?: React.ReactNode }) {
  const t = await getTranslations("dash.s");
  const chip = story.trend === "up" ? "bg-charge text-forest" : story.trend === "down" ? "bg-danger-soft text-danger" : "bg-white text-muted ring-1 ring-line";
  return (
    <section data-story aria-label={t("story")} className="flex flex-col gap-3 rounded-[14px] border border-charge-line bg-gradient-to-br from-charge-soft to-white p-[18px]">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-bold text-leaf">{story.name}</h2>
        {story.trend && <span data-trend={story.trend} className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${chip}`}>{story.trend === "up" ? "▲ " : story.trend === "down" ? "▼ " : ""}{t(`trend.${story.trend}`)}</span>}
      </div>
      <p className="text-[15px] leading-relaxed [overflow-wrap:anywhere]">{story.lines.map((line, i) => <span key={i} className={i === 0 ? "font-semibold" : ""}>{line} </span>)}</p>
      <TargetBar story={story} />
      {children}
    </section>
  );
}

function ActionCard({ a, label }: { a: StoryAction; label: string }) {
  return (
    <li data-action={a.key} className={`flex flex-col gap-1.5 rounded-[12px] border border-l-4 border-line bg-white p-3.5 ${TONE[a.tone].edge}`}>
      <span className={`w-fit rounded-md px-1.5 py-0.5 text-[11px] font-bold ${TONE[a.tone].label}`}>{label}</span>
      <b className="text-[15px] [overflow-wrap:anywhere]">{a.title}</b>
      <span className="text-sm text-ink-2 [overflow-wrap:anywhere]">{a.body}</span>
      {a.href && a.cta && <Link href={a.href} className="mt-0.5 inline-flex min-h-11 w-fit items-center rounded-[10px] border border-charge-ring bg-charge-soft px-3.5 py-2 text-sm font-bold text-leaf">{a.cta} →</Link>}
    </li>
  );
}

/** "What to do now": the story's actions, most important first. `limit` shortens the list (Dashboard); `fold` keeps the first ones open and the rest one tap away. */
export async function ActionList({ story, limit, fold }: { story: RentalStory; limit?: number; fold?: number }) {
  const t = await getTranslations("dash.s");
  const list = limit ? story.actions.slice(0, limit) : story.actions;
  if (list.length === 0) return null;
  const open = fold ? list.slice(0, fold) : list, rest = fold ? list.slice(fold) : [];
  const grid = `grid grid-cols-1 gap-2.5 ${limit ? "" : "lg:grid-cols-2"}`;
  return (
    <section data-actions aria-label={t("todo")} className="flex flex-col gap-2.5">
      <h2 className="text-base font-bold">{t("todo")}</h2>
      {!limit && <p className="text-xs text-muted">{t("todoHelp")}</p>}
      <ul className={grid}>{open.map((a) => <ActionCard key={a.key} a={a} label={t(`tone.${a.tone}`)} />)}</ul>
      {rest.length > 0 && (
        <details data-actions-more>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-leaf">{t("todoMore", { n: rest.length })}</summary>
          <ul className={`${grid} mt-1`}>{rest.map((a) => <ActionCard key={a.key} a={a} label={t(`tone.${a.tone}`)} />)}</ul>
        </details>
      )}
    </section>
  );
}
