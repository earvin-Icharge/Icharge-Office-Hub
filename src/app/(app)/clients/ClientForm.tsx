import { getTranslations } from "next-intl/server";
import { allRows } from "@/lib/export-guard";
import { getPeople } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import { saveClient } from "./actions";
import { KioskPicker } from "./KioskPicker";
import { SaveForm } from "@/components/SaveForm";

const field = "h-11 rounded-[10px] border border-field bg-white px-3 text-[15px] min-w-0";
const label = "flex flex-col gap-1.5 text-[13px] font-semibold";
type C = { id?: string; name?: string; type?: string; business?: string; owner_id?: string; contact_name?: string | null; contact_phone?: string | null; status?: string; is_key_account?: boolean; kiosks?: string[] };

export async function ClientForm({ client, canChangeOwner, canSetKey }: { client?: C; canChangeOwner: boolean; canSetKey: boolean }) {
  const t = await getTranslations("clients");
  const tb = await getTranslations("business");
  const people = await getPeople();
  // Kiosks known from the rental orders (serial number and name), to pick from instead of typing.
  const kiosks = await allRows<{ kiosk_id: string; name: string }>((await createClient()).from("rental_kiosks").select("kiosk_id, name").order("kiosk_id"));
  const c = client ?? {};
  return (
    <SaveForm action={saveClient} className="flex flex-col gap-3.5">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <label className={label}>{t("f.name")}<input name="name" required minLength={2} defaultValue={c.name ?? ""} className={field} /></label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={label}>{t("f.type")}<select name="type" defaultValue={c.type ?? "mall"} className={field}>{["mall", "hospital", "resort", "sme", "transport", "advertiser", "other"].map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}</select></label>
        <label className={label}>{t("f.business")}<select name="business" defaultValue={c.business ?? "icharge"} className={field}><option value="icharge">{tb("icharge")}</option><option value="iscreen">{tb("iscreen")}</option></select></label>
        <label className={label}>{t("f.status")}<select name="status" defaultValue={c.status ?? "prospect"} className={field}>{["prospect", "proposal_sent", "negotiating", "waiting_signature", "active", "renewal_talks", "renewed", "ended"].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</select></label>
        {canChangeOwner && <label className={label}>{t("f.owner")}<select name="owner_id" defaultValue={c.owner_id ?? ""} className={field}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        <label className={label}>{t("f.contact")}<input name="contact_name" defaultValue={c.contact_name ?? ""} className={field} /></label>
        <label className={label}>{t("f.phone")}<input name="contact_phone" type="tel" defaultValue={c.contact_phone ?? ""} className={field} /></label>
      </div>
      <KioskPicker kiosks={kiosks.map((k) => ({ id: k.kiosk_id, name: k.name }))} defaultValue={c.kiosks ?? []}
        labels={{ label: t("f.kiosks"), find: t("f.kiosksFind"), none: t("f.kiosksNone"), add: t.raw("f.kiosksAdd"), remove: t.raw("f.kiosksRemove"), help: t("f.kiosksHelp"), chosen: t.raw("f.kiosksChosen") }} />
      {canSetKey
        ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_key_account" defaultChecked={!!c.is_key_account} className="h-4 w-4 accent-[#2F6B0A]" />{t("f.key")}</label>
        : <p className="text-xs text-muted">{c.is_key_account ? t("f.keyYes") : t("f.keyLeader")}</p>}
      <button className="h-11 w-fit rounded-[10px] bg-charge px-5 text-sm font-bold text-forest">{c.id ? t("save") : t("create")}</button>
    </SaveForm>
  );
}
