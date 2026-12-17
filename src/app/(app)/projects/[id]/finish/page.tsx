import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BusinessPill } from "@/components/BusinessPill";
import { Flash } from "@/components/Flash";
import { PickOne } from "@/components/PickOne";
import { allRows } from "@/lib/export-guard";
import { isCsStaff } from "@/lib/nav";
import { getPeople } from "@/lib/people";
import { CLIENT_TYPES, FINISH_DRAFT_COOKIE, readFinishDraft } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { KioskPicker } from "../../../clients/KioskPicker";
import { finishClientProject } from "../../actions";
import { SaveForm } from "@/components/SaveForm";

export const metadata = { title: "Finish project" };
const card = "flex flex-col gap-3.5 rounded-[14px] border border-line bg-white p-[18px]";
const field = "h-11 rounded-[10px] border border-field bg-white px-3 text-[15px] min-w-0";
const label = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold";
const tab = "inline-flex min-h-[38px] items-center rounded-full px-4 py-1.5 text-[13px] font-bold";

/**
 * The done-deal step of a client project (version 1.0.23, owner's request of 16 Dec 2026).
 * "No deal": a reason is typed, the project is Done with the tag "No deal", nothing goes to Clients.
 * "Done deal": the client goes to the Clients page as Active (a new one, or an existing one is updated), with a contract and its Kiosks.
 * The choices are in the page address (?a=won|lost, ?m=new|old, ?c=client), so every state has its own address and needs no script.
 */
export default async function FinishProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ a?: string; m?: string; c?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/pending");
  if (isCsStaff(viewer)) redirect("/cs"); // CS staff: CS menu only (src/lib/nav.ts)
  const { id } = await params;
  const sp = await searchParams;
  const t = await getTranslations("projects");
  const tc = await getTranslations("clients");
  const tt = await getTranslations("tasks");
  const supabase = await createClient();
  const { data: p } = await supabase.from("projects").select("id, name, business, kind, status, owner_id").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!p) notFound();
  const { data: canEdit } = await supabase.rpc("can_edit_project", { p_project: id });
  if (!canEdit) redirect(`/projects/${id}`);   // only the owner, their Manager or a Leader finishes a project

  const here = `/projects/${id}/finish`;
  const answer = sp.a === "won" ? "won" : sp.a === "lost" ? "lost" : null;
  const blocked = p.kind !== "client" ? t("fin.notClient") : p.status === "done" ? t("fin.already") : null;

  const head = (
    <div className="flex flex-col gap-2">
      <Link href={`/projects/${id}`} className="text-sm font-semibold text-leaf">← {t("fin.back")}</Link>
      <h1 className="font-display text-[24px] font-bold min-[700px]:text-[28px]">{t("finish")}</h1>
      <div className="flex flex-wrap items-center gap-2"><BusinessPill business={p.business} /><span className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{p.name}</span></div>
    </div>
  );
  if (blocked) return <>{head}<p className={`${card} text-sm`} data-fin-blocked>{blocked}</p></>;

  const question = (
    <section className={card} data-fin-question>
      <h2 className="text-base font-bold">{t("fin.question")}</h2>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {([["won", t("fin.yes"), t("fin.yesHelp")], ["lost", t("fin.no"), t("fin.noHelp")]] as const).map(([a, title, help]) => (
          <Link key={a} href={`${here}?a=${a}`} data-fin-answer={a} aria-current={answer === a ? "true" : undefined}
            className={`flex min-w-0 flex-col gap-1 rounded-xl border p-3.5 ${answer === a ? "border-leaf bg-charge-soft" : "border-field bg-white"}`}>
            <span className="text-[15px] font-bold text-forest">{title}</span>
            <span className="text-xs text-muted">{help}</span>
          </Link>
        ))}
      </div>
    </section>
  );
  if (!answer) return <>{head}<Flash ok={null} error={sp.error} />{question}</>;

  const draft = readFinishDraft((await cookies()).get(FINISH_DRAFT_COOKIE)?.value, id, answer === "won");

  if (answer === "lost") {
    return (
      <>
        {head}
        <Flash ok={null} error={sp.error} />
        {question}
        <SaveForm action={finishClientProject} className={card} data-fin-form="lost">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="won" value="0" />
          <label className={label}>{t("fin.reason")}
            <textarea name="reason" required minLength={3} maxLength={500} rows={3} defaultValue={draft?.reason ?? ""} className="rounded-[10px] border border-field px-3 py-2 text-[15px] font-normal" /></label>
          <p className="text-xs text-muted">{t("fin.reasonHelp")}</p>
          <button className="h-11 w-fit max-w-full rounded-[10px] bg-forest px-5 text-sm font-bold text-white">{t("fin.finishNo")}</button>
        </SaveForm>
      </>
    );
  }

  // Done deal. "Existing client" offers the clients of the same business that this person may update (the database decides).
  const [{ data: listed }, people] = await Promise.all([supabase.rpc("clients_for_project", { p_project: id }), getPeople()]);
  const options = ((listed ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));
  const mode = sp.m === "old" && options.length > 0 ? "old" : "new";
  const chosenId = mode === "old" && options.some((o) => o.value === sp.c) ? sp.c! : null;
  const { data: chosen } = chosenId ? await supabase.from("clients").select("id, name, type, contact_name, contact_phone").eq("id", chosenId).maybeSingle() : { data: null };
  const { data: chosenKiosks } = chosen ? await supabase.from("client_kiosks").select("kiosk_id").eq("client_id", chosen.id) : { data: null };
  // The typed values come back only for the same choice (new client, or the same existing client).
  const d = draft && (draft.client_id ?? "") === (chosen?.id ?? "") ? draft : null;
  // Kiosks known from the rental orders, to pick from instead of typing (the same picker as on the client page).
  const kiosks = mode === "new" || chosen ? await allRows<{ kiosk_id: string; name: string }>(supabase.from("rental_kiosks").select("kiosk_id, name").order("kiosk_id")) : [];
  const owner = people.find((x) => x.id === p.owner_id)?.name ?? "—";

  return (
    <>
      {head}
      <Flash ok={null} error={sp.error} />
      {question}
      <section className={card} data-fin-won>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-base font-bold">{t("fin.client")}</h2>
          {options.length > 0 && (
            <nav className="inline-flex max-w-full flex-wrap gap-0.5 rounded-[20px] border border-field bg-white p-[3px]" aria-label={t("fin.client")}>
              {([["new", t("fin.newClient")], ["old", t("fin.existingClient")]] as const).map(([m, text]) => (
                <Link key={m} href={`${here}?a=won&m=${m}`} data-fin-mode={m} aria-current={mode === m ? "true" : undefined} className={`${tab} ${mode === m ? "bg-forest text-white" : "text-ink-2"}`}>{text}</Link>
              ))}
            </nav>
          )}
        </div>
        {mode === "old" && (
          <form action={here} method="get" className="flex flex-col gap-2" data-fin-pick>
            <input type="hidden" name="a" value="won" /><input type="hidden" name="m" value="old" />
            <span className={label}>{t("fin.pickClient")}<PickOne name="c" label={t("fin.pickClient")} options={options} value={chosen?.id ?? ""} empty="—" required /></span>
            <button className="h-10 w-fit max-w-full rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("fin.useClient")}</button>
          </form>
        )}
        {(mode === "new" || chosen) && (
          <SaveForm action={finishClientProject} className="flex flex-col gap-3.5 border-t border-line pt-3.5" data-fin-form="won" key={chosen?.id ?? "new"}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="won" value="1" />
            {chosen && <input type="hidden" name="client_id" value={chosen.id} />}
            {chosen
              ? <><p className="text-[15px] font-bold [overflow-wrap:anywhere]" data-fin-client-name>{chosen.name}</p><p className="text-xs text-muted">{t("fin.existingHelp")}</p></>
              : <label className={label}>{tc("f.name")}<input name="name" required minLength={2} maxLength={160} defaultValue={d?.name ?? p.name} className={`${field} font-normal`} /></label>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={label}>{tc("f.type")}
                <select name="type" required defaultValue={d?.type ?? chosen?.type ?? ""} className={`${field} font-normal`}>
                  <option value="" disabled>{tt("f.choose")}</option>
                  {CLIENT_TYPES.map((x) => <option key={x} value={x}>{tc(`type.${x}`)}</option>)}
                </select></label>
              <label className={label}>{tc("f.contact")}<input name="contact_name" required minLength={2} defaultValue={d?.contact_name ?? chosen?.contact_name ?? ""} className={`${field} font-normal`} /></label>
              <label className={label}>{tc("f.phone")}<input name="contact_phone" type="tel" defaultValue={d?.contact_phone ?? chosen?.contact_phone ?? ""} className={`${field} font-normal`} /></label>
              <label className={label}>{t("fin.amount")}<input name="amount" type="number" inputMode="decimal" step="0.01" min="0" defaultValue={d?.amount ?? ""} className={`${field} font-normal`} />
                <span className="text-xs font-normal text-muted">{t("fin.amountHelp")}</span></label>
              <label className={label}>{t("fin.start")}<input name="start_date" type="date" required defaultValue={d?.start_date ?? ""} className={`${field} font-normal`} /></label>
              <label className={label}>{t("fin.end")}<input name="end_date" type="date" required defaultValue={d?.end_date ?? ""} className={`${field} font-normal`} /></label>
            </div>
            <KioskPicker kiosks={kiosks.map((k) => ({ id: k.kiosk_id, name: k.name }))} defaultValue={d?.kiosks ?? (chosenKiosks ?? []).map((k) => k.kiosk_id)}
              labels={{ label: tc("f.kiosks"), find: tc("f.kiosksFind"), none: tc("f.kiosksNone"), add: tc.raw("f.kiosksAdd"), remove: tc.raw("f.kiosksRemove"), help: tc("f.kiosksHelp"), chosen: tc.raw("f.kiosksChosen") }} />
            <p className="text-sm text-muted" data-fin-owner>{t("fin.owner", { name: owner })}</p>
            <button className="h-11 w-fit max-w-full rounded-[10px] bg-charge px-5 text-sm font-bold text-forest">{t("fin.finishYes")}</button>
          </SaveForm>
        )}
      </section>
    </>
  );
}
