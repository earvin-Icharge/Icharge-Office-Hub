import { getTranslations } from "next-intl/server";
import { PickMany } from "@/components/PickMany";
import { getDepartments, getPeople } from "@/lib/people";
import { saveProject } from "./actions";
import { SaveForm } from "@/components/SaveForm";

const field = "h-11 rounded-[10px] border border-field bg-white px-3 text-[15px] min-w-0";
const label = "flex flex-col gap-1.5 text-[13px] font-semibold";

type P = { id?: string; name?: string; business?: string; kind?: string; owner_id?: string; status?: string; priority?: string; description?: string | null;
  start_date?: string | null; due_date?: string | null; members?: string[]; departments?: string[] };

export async function ProjectForm({ project, me }: { project?: P; me: string }) {
  const t = await getTranslations("projects");
  const tb = await getTranslations("business");
  const tt = await getTranslations("tasks");
  const [people, depts] = await Promise.all([getPeople(), getDepartments()]);
  const p = project ?? {};
  return (
    <SaveForm action={saveProject} className="flex flex-col gap-3.5">
      {p.id && <input type="hidden" name="id" value={p.id} />}
      <label className={label}>{t("f.name")}<input name="name" required minLength={2} maxLength={160} defaultValue={p.name ?? ""} className={field} /></label>
      {/* Client project or normal project (version 1.0.23): a client project asks "done deal or not?" when it is finished. */}
      <fieldset data-kind-choice className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-semibold">{t("f.kind")}</legend>
        {/* One under the other at every width: this form also sits in the narrow "Edit project" fold, where two columns squeeze the help text. */}
        <div className="flex flex-col gap-2">
          {(["client", "normal"] as const).map((k) => (
            <label key={k} className="flex min-w-0 cursor-pointer items-start gap-2.5 rounded-[10px] border border-field bg-white p-3 has-[:checked]:border-leaf has-[:checked]:bg-charge-soft">
              <input type="radio" name="kind" value={k} required defaultChecked={p.kind === k} className="mt-0.5 h-4 w-4 flex-none accent-[#2F6B0A]" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold">{t(k === "client" ? "f.kindClient" : "f.kindNormal")}</span>
                <span className="text-xs font-normal text-muted">{t(k === "client" ? "f.kindClientHelp" : "f.kindNormalHelp")}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={label}>{t("f.business")}
          <select name="business" required defaultValue={p.business ?? ""} className={field}>
            <option value="" disabled>{tt("f.choose")}</option>
            <option value="icharge">{tb("icharge")}</option><option value="iscreen">{tb("iscreen")}</option><option value="company">{tb("company")}</option>
          </select></label>
        <label className={label}>{t("f.owner")}
          <select name="owner_id" defaultValue={p.owner_id ?? me} className={field}>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className={label}>{t("f.status")}
          <select name="status" defaultValue={p.status ?? "planning"} className={field}>{["planning", "active", "on_hold", "done"].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</select></label>
        <label className={label}>{t("f.priority")}
          <select name="priority" defaultValue={p.priority ?? "normal"} className={field}>{["low", "normal", "high", "urgent"].map((x) => <option key={x} value={x}>{tt(`priority.${x}`)}</option>)}</select></label>
        <label className={label}>{t("f.start")}<input type="date" name="start_date" defaultValue={p.start_date ?? ""} className={field} /></label>
        <label className={label}>{t("f.due")}<input type="date" name="due_date" defaultValue={p.due_date ?? ""} className={field} /></label>
        <PickMany label={t("f.members")} name="members" defaultValue={p.members ?? []} options={people.map((x) => ({ value: x.id, label: x.name }))} help={t("f.multiHelp")} />
        <PickMany label={t("f.departments")} name="departments" defaultValue={p.departments ?? []} options={depts.map((x) => ({ value: x.id, label: x.name }))} />
      </div>
      <label className={label}>{t("f.description")}<textarea name="description" rows={3} defaultValue={p.description ?? ""} className="rounded-[10px] border border-field px-3 py-2 text-[15px]" /></label>
      <button className="h-11 w-fit rounded-[10px] bg-charge px-5 text-sm font-bold text-forest">{p.id ? t("save") : t("create")}</button>
    </SaveForm>
  );
}
