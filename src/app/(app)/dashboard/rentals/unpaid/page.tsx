import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Flash } from "@/components/Flash";
import { FOLLOWUP_MARKS, UNPAID_AGES, peso, unpaidOrders } from "@/lib/rentals";
import { getViewer } from "@/lib/viewer";
import { markFollowup } from "../../actions";
import { SaveForm } from "@/components/SaveForm";

export const metadata = { title: "Waiting for payment" };
const PER_PAGE = 50;
const chip = "inline-flex min-h-11 items-center rounded-[10px] px-3 py-2 text-sm";
const on = `${chip} bg-charge font-bold text-forest`;
const off = `${chip} border border-field bg-white font-semibold`;
const MARK_TONE: Record<string, string> = { contacted: "bg-charge-soft text-leaf", promised: "bg-charge text-forest", no_answer: "bg-warn-soft text-warn", stopped: "bg-paper text-muted" };

/**
 * Orders waiting for payment: the follow-up list (version 1.0.12). Leaders only, by the owner's choice of 10 Dec 2026.
 * An order leaves the list by itself when a newer rental order file shows it as paid.
 */
export default async function UnpaidPage({ searchParams }: { searchParams: Promise<{ age?: string; show?: string; page?: string; ok?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.level !== "leader") notFound();
  const t = await getTranslations("dash.u");
  const tr = await getTranslations("dash.r");
  const format = await getFormatter();
  const sp = await searchParams;
  const age = (UNPAID_AGES as readonly string[]).includes(sp.age ?? "") ? sp.age! : "";
  const show = sp.show === "todo" || (FOLLOWUP_MARKS as readonly string[]).includes(sp.show ?? "") ? sp.show! : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const list = await unpaidOrders(age, show, PER_PAGE, (page - 1) * PER_PAGE);
  const pages = Math.max(1, Math.ceil(list.n / PER_PAGE));
  const link = (a: string, s: string, p = 1) => { const q = new URLSearchParams(); if (a) q.set("age", a); if (s) q.set("show", s); if (p > 1) q.set("page", String(p)); const x = q.toString(); return `/dashboard/rentals/unpaid${x ? `?${x}` : ""}`; };
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
  const dayOnly = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeZone: "Asia/Manila" });

  return (
    <>
      <Link href="/dashboard/rentals" className="text-sm font-semibold text-leaf">← {tr("title")}</Link>
      <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
      <p className="text-sm text-muted">{t("sub")}</p>
      <Flash ok={sp.ok ? t("saved") : null} error={sp.error} />

      <div className="flex flex-wrap gap-3" data-unpaid-ages>
        {(["", ...UNPAID_AGES] as const).map((a) => {
          const b = a === "" ? list.all : list.ages[a] ?? { n: 0, amount: 0 };
          return (
            <Link key={a || "all"} href={link(a, show)} data-age={a || "all"} aria-current={a === age ? "true" : undefined}
              className={`flex flex-[1_1_150px] flex-col gap-0.5 rounded-[14px] border bg-white px-[18px] py-3.5 ${a === age ? "border-charge border-t-4" : "border-line border-t-4 border-t-charge-line"}`}>
              <span className="font-display text-xl font-bold">{peso(b.amount)}</span>
              <span className="text-sm">{t(`age.${a || "all"}`)}</span>
              <span className="text-xs text-muted">{tr("unpaidN", { n: b.n })}</span>
            </Link>
          );
        })}
      </div>

      <nav aria-label={t("showLabel")} className="flex flex-wrap items-center gap-2">
        {(["", "todo", ...FOLLOWUP_MARKS] as const).map((s) => <Link key={s || "all"} href={link(age, s)} data-show={s || "all"} aria-current={s === show ? "true" : undefined} className={s === show ? on : off}>{t(`show.${s || "all"}`)}{s !== "" && <span className="ml-1.5 text-xs font-normal">{(list.marks[s] ?? 0).toLocaleString("en-US")}</span>}</Link>)}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold" data-unpaid-shown>{t("shown", { n: list.n, amount: peso(list.amount) })}</p>
        {list.n > 0 && <a href={`/api/export/unpaid?age=${age}&show=${show}`} className="inline-flex min-h-11 items-center rounded-[10px] border border-field bg-white px-4 py-2 text-sm font-semibold">{t("download")}</a>}
      </div>

      {list.rows.length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
      <ul className="flex flex-col gap-2.5">
        {list.rows.map((o) => (
          <li key={o.order_id} id={`o-${o.order_id}`} data-order={o.order_id} className="flex scroll-mt-4 flex-col gap-1.5 rounded-[14px] border border-line bg-white p-4 text-sm">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <b className="font-display text-lg">{peso(o.order_amount)}</b>
              <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${o.status ? MARK_TONE[o.status] : "bg-danger-soft text-danger"}`} data-mark={o.status ?? "todo"}>{t(`show.${o.status ?? "todo"}`)}</span>
            </span>
            <span className="[overflow-wrap:anywhere]">{o.rent_site || tr("noNameKiosk")} <span className="text-xs text-muted">· {tr("sn", { sn: o.rent_sn })}</span></span>
            <span className="text-xs text-muted [overflow-wrap:anywhere]">{t("rented", { when: when(o.ordered_at) })} · {t("order", { id: o.order_id })} · {t("customer", { id: o.user_id })}{o.power_bank_id ? ` · ${t("pb", { id: o.power_bank_id })}` : ""}</span>
            {o.status && <span className="text-xs [overflow-wrap:anywhere]">{o.note ? `“${o.note}” · ` : ""}{t("markedBy", { who: o.marked_by ?? "—", when: o.marked_at ? dayOnly(o.marked_at) : "—" })}</span>}
            <details>
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-leaf">{t("mark")}</summary>
              <SaveForm action={markFollowup} className="flex flex-col gap-2.5 pt-1">
                <input type="hidden" name="order" value={o.order_id} /><input type="hidden" name="age" value={age} /><input type="hidden" name="show" value={show} /><input type="hidden" name="page" value={page} />
                <fieldset aria-label={t("mark")} className="flex flex-wrap gap-2">
                  {(["", ...FOLLOWUP_MARKS] as const).map((m) => (
                    <label key={m || "todo"} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-field bg-white px-3 py-2 has-[:checked]:border-charge has-[:checked]:bg-charge-soft">
                      <input type="radio" name="status" value={m} defaultChecked={(o.status ?? "") === m} className="h-4 w-4 accent-[#2f6b0a]" />{t(`show.${m || "todo"}`)}
                    </label>
                  ))}
                </fieldset>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("note")}<input name="note" maxLength={500} defaultValue={o.note ?? ""} className="h-11 min-w-0 rounded-[10px] border border-field px-3 text-[15px] font-normal" /></label>
                <button className="h-11 w-fit rounded-[10px] bg-charge px-5 text-sm font-bold text-forest">{t("save")}</button>
              </SaveForm>
            </details>
          </li>
        ))}
      </ul>

      {pages > 1 && (
        <nav aria-label={t("pageLabel")} className="flex flex-wrap items-center gap-2">
          {page > 1 ? <Link href={link(age, show, page - 1)} className={off}>‹ {t("newer")}</Link> : null}
          <span className="text-sm" data-page={page}>{t("page", { n: page, of: pages })}</span>
          {page < pages ? <Link href={link(age, show, page + 1)} className={off}>{t("older")} ›</Link> : null}
        </nav>
      )}
    </>
  );
}
