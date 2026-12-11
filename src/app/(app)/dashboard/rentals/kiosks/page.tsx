import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { groupKey, kioskModels, modelAndScreen, type KioskModelRow } from "@/lib/kiosk-models";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Kiosk models" };
const FIRST = 60;                  // lines shown before "Show all"
const chip = "inline-flex min-h-11 items-center rounded-[10px] px-3 py-2 text-sm";
const card = "flex flex-col gap-2.5 rounded-[14px] border border-line bg-white p-5";

/**
 * Every kiosk and its model (version 1.0.16, owner's request of 11 Dec 2026: "identify what models are the kiosks used in each location",
 * to decide which kiosk to move where). Leaders only, like everything of the Dashboard. The model follows from the back office's kiosk list.
 */
export default async function KioskModelsPage({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string; all?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.level !== "leader") notFound();
  const t = await getTranslations("dash.k");
  const tr = await getTranslations("dash.r");
  const format = await getFormatter();
  const sp = await searchParams;
  const data = await kioskModels();
  const day = (d: string) => format.dateTime(new Date(`${d.slice(0, 10)}T12:00:00+08:00`), { dateStyle: "medium", timeZone: "Asia/Manila" });

  // One line per kind of kiosk (model and screen), smallest first; kiosks that are not in the back office's list come last.
  const groups = new Map<string, { key: string; sample: KioskModelRow; n: number; rented: number; quiet: number }>();
  for (const k of data.rows) {
    const key = groupKey(k);
    const g = groups.get(key) ?? { key, sample: k, n: 0, rented: 0, quiet: 0 };
    g.n++; if (k.last_day) g.rented++; if (k.quiet) g.quiet++;
    groups.set(key, g);
  }
  const kinds = [...groups.values()].sort((a, b) => (a.sample.slots ?? 999) - (b.sample.slots ?? 999) || Number(a.sample.screen) - Number(b.sample.screen) || a.key.localeCompare(b.key));
  const kind = kinds.some((g) => g.key === sp.kind) ? sp.kind! : "";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const needle = q.toLowerCase();
  const found = data.rows.filter((k) => (!kind || groupKey(k) === kind) && (!needle || k.name.toLowerCase().includes(needle) || k.sn.toLowerCase().includes(needle)));
  const shown = sp.all === "1" ? found : found.slice(0, FIRST);
  const href = (p: { kind?: string; q?: string; all?: string }) => {
    const u = new URLSearchParams();
    if (p.kind) u.set("kind", p.kind);
    if (p.q) u.set("q", p.q);
    if (p.all) u.set("all", p.all);
    const s = u.toString();
    return `/dashboard/rentals/kiosks${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <Link href="/dashboard/rentals" className="text-sm font-semibold text-leaf">← {tr("title")}</Link>
      <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
      <p className="max-w-[720px] text-sm text-ink-2">{t("help")}</p>
      {data.listed === 0 ? (
        <section className={card} data-kiosk-models={0}>
          <p className="text-sm">{t("noList")}</p>
          <Link href="/dashboard/metrics" className="w-fit text-sm font-semibold text-leaf">{t("uploadLink")} →</Link>
        </section>
      ) : (
        <section className={card} data-kiosk-models={data.listed}>
          <ul className="flex flex-col">
            {kinds.map((g) => (
              <li key={g.key} data-kind={g.key} data-kind-n={`${g.n}/${g.rented}/${g.quiet}`} className="border-t border-line first:border-t-0">
                <Link href={href({ kind: g.key === kind ? "" : g.key, q })} aria-current={g.key === kind ? "true" : undefined}
                  className={`flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg px-2 py-2 text-sm ${g.key === kind ? "bg-charge-soft" : ""}`}>
                  <b className="[overflow-wrap:anywhere]">{modelAndScreen(t, g.sample)}</b>
                  <span className="text-xs text-ink-2">{t("groupCount", { n: g.n, rented: g.rented, quiet: g.quiet })}</span>
                </Link>
              </li>
            ))}
          </ul>
          {kinds.some((g) => g.sample.model == null && g.sample.slots === 24) && <p className="text-xs text-muted" data-note-24>{t("note24")}</p>}
          {data.listed_at && <p className="text-xs text-muted">{t("asOf", { day: day(data.listed_at) })} <Link href="/dashboard/metrics" className="font-semibold text-leaf underline">{t("uploadLink")}</Link></p>}
        </section>
      )}
      <section className={card} data-kiosk-rows={found.length}>
        <form className="flex flex-wrap items-end gap-2">
          {kind && <input type="hidden" name="kind" value={kind} />}
          <label className="flex min-w-0 flex-[1_1_220px] flex-col gap-1 text-xs font-semibold">{t("find")}
            <input name="q" defaultValue={q} maxLength={60} className="h-11 min-w-0 rounded-[10px] border border-field bg-white px-3 text-sm" />
          </label>
          <button className={`${chip} bg-charge font-bold text-forest`}>{t("search")}</button>
          {(kind || q) && <Link href="/dashboard/rentals/kiosks" className={`${chip} border border-field bg-white font-semibold`}>{t("clear")}</Link>}
        </form>
        <p className="text-sm font-semibold" data-kiosk-showing={`${shown.length}/${found.length}`}>
          {kind ? `${modelAndScreen(t, groups.get(kind)!.sample)} · ` : `${t("all")} · `}{t("showing", { n: found.length })}
        </p>
        {found.length === 0 ? <p className="text-sm text-muted">{t("none")}</p> : (
          <ul className="flex flex-col gap-2">
            {shown.map((k) => (
              <li key={k.sn} data-kiosk-sn={k.sn} data-kiosk-model={k.model ?? ""} className="flex flex-col gap-0.5 border-t border-line pt-2 text-sm">
                <span className="[overflow-wrap:anywhere]"><b>{k.name || tr("noNameKiosk")}</b>
                  {k.quiet && <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">{t("quietTag")}</span>}</span>
                <span className="font-semibold text-leaf [overflow-wrap:anywhere]">{modelAndScreen(t, k)}</span>
                <span className="text-xs text-muted [overflow-wrap:anywhere]">
                  {tr("sn", { sn: k.sn })}{k.online != null ? ` · ${k.online ? t("online") : t("offline")}` : ""} · {k.last_day ? t("lastRental", { day: day(k.last_day) }) : t("noRental")}
                </span>
              </li>
            ))}
          </ul>
        )}
        {shown.length < found.length && <Link href={href({ kind, q, all: "1" })} data-show-all className={`${chip} w-fit border border-field bg-white font-semibold`}>{t("showAll", { n: found.length })}</Link>}
      </section>
    </>
  );
}
