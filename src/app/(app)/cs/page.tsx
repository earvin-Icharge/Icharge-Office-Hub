import { opsDepartmentName } from "@/lib/departments";
import Image from "next/image";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Flash } from "@/components/Flash";
import { PickOne } from "@/components/PickOne";
import { Pill } from "@/components/Pills";
import { TimerPill } from "@/components/TimerPill";
import { getPeople } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { KpiPanel } from "./KpiPanel";

export const metadata = { title: "Customer service" };
const TABS = ["reply", "waiting", "solved", "all"] as const;
type Row = { id: string; ref: number; channel: string; customer_name: string | null; customer_uid: string | null; order_no: string | null; kiosk_id: string | null; type_code: string; status: string; owner_id: string;
  created_at: string; first_reply_at: string | null; solved_at: string | null; last_at: string; last_note: string | null };
const COLS = "id, ref, channel, customer_name, customer_uid, order_no, kiosk_id, type_code, status, owner_id, created_at, first_reply_at, solved_at, last_at, last_note";
const WAITING = ["waiting_customer", "waiting_finance", "sent_to_ops"];
const th = "px-3 py-2.5 text-left text-xs font-semibold text-muted first:pl-4 last:pr-4";
const td = "px-3 py-3 align-top first:pl-4 last:pr-4";

export default async function CsPage({ searchParams }: { searchParams: Promise<{ tab?: string; view?: string; kiosk?: string; ok?: string; q?: string; type?: string; who?: string; due?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) notFound();
  const supabase = await createClient();
  const [{ data: lead }, { data: inCs }] = await Promise.all([supabase.rpc("is_cs_lead"), supabase.rpc("in_cs")]);
  const t = await getTranslations("cs");
  const dept = await opsDepartmentName();
  const format = await getFormatter();
  const sp = await searchParams;
  // The search (owner's request, 14 Dec 2026): a customer UID, a case number, an order number or a Kiosk ID. Letters, digits and "-" only.
  const find = (sp.q ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40);
  // A search looks in every case, solved ones too, unless a tab is picked.
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : find ? "all" : "reply";
  const teamView = (lead || viewer.level === "leader") && sp.view !== "mine";
  const csPerson = !!(lead || inCs || viewer.level === "leader");

  // Every case still open is always loaded (old ones must not drop out of sight); solved ones: the newest 300.
  const load = (solved: boolean) => {
    let q = supabase.from("cs_cases_v").select(COLS).is("deleted_at", null).order("created_at", { ascending: false });
    q = solved ? q.eq("status", "solved").limit(300) : q.neq("status", "solved").limit(1000);
    if (!teamView && csPerson) q = q.eq("owner_id", viewer.id);
    if (sp.kiosk) q = q.eq("kiosk_id", sp.kiosk);
    return q;
  };
  // The search asks the database itself, so an old solved case is found too (the list above keeps only the newest 300 solved ones).
  // It also looks in the customer name box: before 1.0.18 there was no UID box, and the team typed the UID there.
  const search = () => {
    let q = supabase.from("cs_cases_v").select(COLS).is("deleted_at", null).order("created_at", { ascending: false }).limit(300)
      .or([`customer_uid.ilike.*${find}*`, `customer_name.ilike.*${find}*`, `order_no.ilike.*${find}*`, `kiosk_id.ilike.*${find}*`, ...(/^[0-9]{1,9}$/.test(find) ? [`ref.eq.${find}`] : [])].join(","));
    if (!teamView && csPerson) q = q.eq("owner_id", viewer.id);
    if (sp.kiosk) q = q.eq("kiosk_id", sp.kiosk);
    return q;
  };
  const [active, solved, found, people] = await Promise.all([load(false), load(true), find ? search() : Promise.resolve({ data: null }), getPeople()]);
  const all = ([...(active.data ?? []), ...(solved.data ?? [])] as Row[]).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const [{ data: types }, { data: targets }, { data: kpis }] = await Promise.all([
    supabase.from("cs_case_types").select("code, name_en, name_zh, fix_minutes"),
    supabase.from("cs_targets").select("kpi, target"),
    csPerson ? supabase.rpc("cs_kpis", { p_profile: teamView ? null : viewer.id, p_month: new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10) }) : Promise.resolve({ data: null }),
  ]);
  const type = (code: string) => types?.find((x) => x.code === code);
  const typeName = (code: string) => (viewer.language === "zh-Hans" ? type(code)?.name_zh : type(code)?.name_en) ?? code;
  const person = (pid: string) => people.find((p) => p.id === pid)?.name ?? "—";
  const now = Date.now();
  // Each case with its due time (from the case type) and its mark: "Done" when solved, "Overdue" when open past the due time. Nobody picks a priority (owner's answer, 14 Dec 2026).
  const withDue = (c: Row) => {
    const fixDue = new Date(new Date(c.created_at).getTime() + (type(c.type_code)?.fix_minutes ?? 1440) * 60000).toISOString();
    return { ...c, fixDue, mark: c.status === "solved" ? "done" as const : new Date(fixDue).getTime() < now ? "overdue" as const : null };
  };
  const pickType = types?.some((x) => x.code === sp.type) ? sp.type! : "";
  const owners = [...new Set(all.map((c) => c.owner_id))];
  const pickWho = teamView && sp.who && owners.includes(sp.who) ? sp.who : "";
  const overdueOnly = sp.due === "overdue";
  const inTab = (c: Row) => tab === "all" ? true : tab === "solved" ? c.status === "solved" : tab === "waiting" ? WAITING.includes(c.status)
    : c.status === "open"; // every open case needs the agent: a reply, or closing it (for example after Finance paid a refund)
  const rows = ((find ? (found.data ?? []) : all) as Row[]).filter(inTab).map(withDue)
    .filter((c) => (!pickType || c.type_code === pickType) && (!pickWho || c.owner_id === pickWho) && (!overdueOnly || c.mark === "overdue"));
  const filtered = !!(find || pickType || pickWho || overdueOnly);
  /** The address of this list with one thing changed; the rest of the filters stay. */
  const href = (over: Record<string, string | undefined>) => {
    const parts = { tab: sp.tab, view: sp.view, kiosk: sp.kiosk, q: find || undefined, type: pickType || undefined, who: pickWho || undefined, due: overdueOnly ? "overdue" : undefined, ...over };
    const qs = Object.entries(parts).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");
    return `/cs${qs ? `?${qs}` : ""}`;
  };
  const when = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
  const note = (text: string | null) => !text ? "—" : text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text;
  const markPill = (m: "done" | "overdue" | null) => m === "done" ? <Pill tone="ok">{t("v.done")}</Pill> : m === "overdue" ? <Pill tone="bad">{t("v.overdue")}</Pill> : null;
  const days = [...Array(7)].map((_, i) => new Date(Date.now() + 8 * 3600_000 - (6 - i) * 86400_000).toISOString().slice(0, 10));
  const perDay = days.map((d) => all.filter((c) => new Date(new Date(c.created_at).getTime() + 8 * 3600_000).toISOString().slice(0, 10) === d).length);
  const max = Math.max(1, ...perDay);
  const label: Record<string, string> = { reply: t("tabReply"), waiting: t("tabWaiting"), solved: t("tabSolved"), all: t("tabAll") };
  const tmap = Object.fromEntries((targets ?? []).map((x) => [x.kpi, Number(x.target)]));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {(lead || viewer.level === "leader") && (
            <nav className="inline-flex gap-0.5 rounded-full border border-field bg-white p-[3px]" aria-label={t("title")}>
              {(["mine", "team"] as const).map((v) => <Link key={v} href={`/cs?view=${v}`} aria-current={(v === "team") === teamView ? "page" : undefined} className={`inline-flex h-[34px] items-center rounded-full px-3.5 text-[13px] font-bold ${(v === "team") === teamView ? "bg-forest text-white" : "text-ink-2"}`}>{t(v)}</Link>)}
            </nav>
          )}
          {(viewer.finance || lead || viewer.level === "leader") && <Link href="/cs/refunds" className="inline-flex h-11 items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("refunds")}</Link>}
          {(lead || viewer.level === "leader") && <Link href="/cs/quality" className="inline-flex h-11 items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("quality")}</Link>}
          {(lead || viewer.level === "leader") && <Link href="/cs/settings" className="inline-flex h-11 items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("settings")}</Link>}
          {csPerson && <Link href="/cs/new" className="inline-flex h-11 items-center rounded-[10px] bg-charge px-[18px] text-sm font-semibold text-forest">{t("newCase")}</Link>}
        </div>
      </div>
      <Flash ok={sp.ok && t.has(`ok.${sp.ok}`) ? t(`ok.${sp.ok}`, { dept }) : null} />
      {csPerson && kpis && (
        <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-[18px]">
          <h2 className="text-base font-bold">{t("kpis")}</h2>
          <KpiPanel kpis={kpis as Record<string, number | null>} targets={tmap} />
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t("week")}</h3>
            <div role="img" aria-label={`${t("week")}: ${perDay.join(", ")}`} className="flex h-24 items-end gap-2">
              {perDay.map((n, i) => (
                <div key={days[i]} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-xs font-semibold">{n}</span>
                  <div className="w-full rounded-t-md bg-charge" style={{ height: `${(n / max) * 64 + 2}px` }} />
                  <span className="text-[11px] text-muted">{format.dateTime(new Date(`${days[i]}T12:00:00Z`), { weekday: "short" })}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
      <section data-cs-list className="overflow-hidden rounded-[14px] border border-line bg-white">
        <form action="/cs" data-cs-filters className="grid grid-cols-1 items-start gap-2.5 border-b border-line px-4 py-4 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_auto]">
          {sp.tab && <input type="hidden" name="tab" value={sp.tab} />}
          {sp.view && <input type="hidden" name="view" value={sp.view} />}
          {sp.kiosk && <input type="hidden" name="kiosk" value={sp.kiosk} />}
          <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">{t("v.searchLabel")}
            <input name="q" type="search" defaultValue={find} autoComplete="off" placeholder="U00057843" className="h-11 min-w-0 rounded-[10px] border border-field bg-white px-3 text-[15px] font-normal" />
          </label>
          <div className="flex min-w-0 flex-col gap-1 text-xs font-semibold">{t("f.type")}
            <PickOne key={pickType} name="type" label={t("f.type")} value={pickType} empty={t("v.allTypes")} options={(types ?? []).map((x) => ({ value: x.code, label: typeName(x.code) }))} compact />
          </div>
          {teamView && (
            <div className="flex min-w-0 flex-col gap-1 text-xs font-semibold">{t("f.owner")}
              <PickOne key={pickWho} name="who" label={t("f.owner")} value={pickWho} empty={t("v.everyone")} options={owners.map((id) => ({ value: id, label: person(id) })).sort((x, y) => x.label.localeCompare(y.label))} compact />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 min-[1100px]:pt-[22px]">
            <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="due" value="overdue" defaultChecked={overdueOnly} className="h-5 w-5 accent-[#3F6212]" />{t("v.overdueOnly")}</label>
            <button data-cs-search className="h-11 rounded-[10px] bg-charge px-4 text-sm font-bold text-forest">{t("v.search")}</button>
            {filtered && <Link href={href({ q: undefined, type: undefined, who: undefined, due: undefined })} data-cs-clear className="inline-flex h-11 items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("v.clear")}</Link>}
          </div>
        </form>
        <nav className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-3.5" aria-label={t("title")}>
          {TABS.map((k) => <Link key={k} href={href({ tab: k })} aria-current={tab === k ? "page" : undefined}
            className={`inline-flex h-9 items-center rounded-full px-3.5 text-[13px] ${tab === k ? "bg-forest font-semibold text-white" : "border border-[#D5DCCB] bg-white font-medium"}`}>{label[k]}</Link>)}
          <span className="ml-auto text-xs text-muted" data-cs-count={rows.length}>{t("v.count", { n: rows.length })}{find && tab === "all" ? ` · ${t("v.searching")}` : ""}</span>
        </nav>
        {rows.length === 0 ? (
          <div className="flex items-center gap-3.5 border-t border-line px-4 py-[18px]"><Image src="/mascot/thumbs-up.png" alt="" width={64} height={64} className="h-16 w-16 object-contain" /><span className="text-sm text-muted" data-cs-none>{filtered ? t("v.noMatch") : t("none")}</span></div>
        ) : (
          <>
            {/* Wide computer screens (1180 px and up; narrower ones leave the table too little room beside the menu): a table, one line per case (owner's request, 14 Dec 2026). */}
            <div className="hidden border-t border-line min-[1180px]:block">
              <table data-cs-table className="w-full table-fixed text-sm">
                <colgroup><col className="w-[14%]" /><col className="w-[20%]" /><col className="w-[15%]" /><col className="w-[13%]" /><col className="w-[11%]" /><col />{teamView && <col className="w-[10%]" />}</colgroup>
                <thead><tr className="bg-paper">
                  <th className={th}>{t("f.uid")}</th><th className={th}>{t("v.cCase")}</th><th className={th}>{t("v.cStatus")}</th><th className={th}>{t("v.cDue")}</th><th className={th}>{t("v.cLast")}</th><th className={th}>{t("v.cNotes")}</th>{teamView && <th className={th}>{t("f.owner")}</th>}
                </tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} data-case={c.ref} data-uid={c.customer_uid ?? ""} data-mark={c.mark ?? ""} data-type={c.type_code} data-owner={c.owner_id} className="border-t border-line">
                      <td className={td}><Link href={`/cs/${c.id}`} className="font-semibold text-forest [overflow-wrap:anywhere] hover:underline">{c.customer_uid ?? "—"}</Link></td>
                      <td className={td}>
                        <Link href={`/cs/${c.id}`} className="font-semibold text-forest hover:underline">{t("ref", { ref: c.ref })}</Link>
                        <span className="block text-[13px] [overflow-wrap:anywhere]">{typeName(c.type_code)}</span>
                        <span className="block text-xs text-muted [overflow-wrap:anywhere]">{c.customer_name ?? "—"} · {t(`channel.${c.channel}`)}{c.kiosk_id ? ` · ${c.kiosk_id}` : ""}</span>
                      </td>
                      <td className={td}><span className="flex flex-col items-start gap-1.5">
                        <Pill wrap tone={c.status === "solved" ? "ok" : c.status === "open" ? "new" : "wait"}>{t(`status.${c.status}`, { dept })}</Pill>
                        {c.status !== "solved" && !c.first_reply_at && <TimerPill label={t("replyTimer")} start={c.created_at} due={new Date(new Date(c.created_at).getTime() + (c.channel === "email" ? 240 : 15) * 60000).toISOString()} />}
                      </span></td>
                      <td className={td}><span className="flex flex-col items-start gap-1.5"><span data-due>{when(c.fixDue)}</span>{markPill(c.mark)}</span></td>
                      <td className={td} data-last>{when(c.last_at)}</td>
                      <td className={`${td} [overflow-wrap:anywhere]`} data-note>{note(c.last_note)}</td>
                      {teamView && <td className={`${td} [overflow-wrap:anywhere]`}>{person(c.owner_id)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Phones: the same cases as cards. */}
            <ul data-cs-cards className="min-[1180px]:hidden">
              {rows.map((c) => {
                const replyDue = new Date(new Date(c.created_at).getTime() + (c.channel === "email" ? 240 : 15) * 60000).toISOString();
                return (
                  <li key={c.id} data-case={c.ref} data-uid={c.customer_uid ?? ""} data-mark={c.mark ?? ""} data-type={c.type_code} data-owner={c.owner_id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3.5">
                    <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                      <Link href={`/cs/${c.id}`} className="text-[15px] font-semibold text-forest [overflow-wrap:anywhere] hover:underline">{c.customer_uid ? `${c.customer_uid} · ` : ""}{t("ref", { ref: c.ref })} · {typeName(c.type_code)}</Link>
                      <span className="text-[13px] text-muted [overflow-wrap:anywhere]">{c.customer_name ?? "—"} · {t(`channel.${c.channel}`)}{c.kiosk_id ? ` · ${c.kiosk_id}` : ""}{teamView ? ` · ${person(c.owner_id)}` : ""}</span>
                      {c.last_note && <span className="text-[13px] [overflow-wrap:anywhere]">{note(c.last_note)}</span>}
                      <span className="text-xs text-muted [overflow-wrap:anywhere]">{t("v.cDue")}: {when(c.fixDue)} · {t("v.cLast")}: {when(c.last_at)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {c.status !== "solved" && !c.first_reply_at && <TimerPill label={t("replyTimer")} start={c.created_at} due={replyDue} />}
                      <TimerPill label={t("fixTimer")} start={c.created_at} due={c.fixDue} stopped={c.solved_at} />
                      {markPill(c.mark)}
                      <Pill wrap tone={c.status === "solved" ? "ok" : c.status === "open" ? "new" : "wait"}>{t(`status.${c.status}`, { dept })}</Pill>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
