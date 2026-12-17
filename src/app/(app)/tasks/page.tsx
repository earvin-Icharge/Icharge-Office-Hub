import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { BusinessSwitch } from "@/components/BusinessSwitch";
import { Flash } from "@/components/Flash";
import { PickOne } from "@/components/PickOne";
import { createClient } from "@/lib/supabase/server";
import { OPEN, TASK_LIST_SELECT, isOverdue, type TaskRow } from "@/lib/tasks";
import { manilaDayBounds, manilaWeekEnd } from "@/lib/time";
import { getViewer } from "@/lib/viewer";
import { FilterFold } from "./FilterFold";
import { TaskTable, type TaskGroup } from "./TaskTable";

export const metadata = { title: "Tasks" };
const TABS = ["mine", "assigned", "team", "all", "done"] as const;
const SHOWN = 200;                                     // the longest list drawn at once; a line says so when there are more
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pick = <T extends string>(v: string | undefined, of: readonly T[]): T | "" => ((of as readonly string[]).includes(v ?? "") ? (v as T) : "");
const FACETS = "owner_id, assigned_by, project_id, owner:profiles!tasks_owner_id_fkey(name), assigner:profiles!tasks_assigned_by_fkey(name), project:projects!tasks_project_id_fkey(name)";
type Facet = { owner_id: string; assigned_by: string; project_id: string | null; owner: { name: string } | null; assigner: { name: string } | null; project: { name: string } | null };
type Search = { tab?: string; q?: string; who?: string; status?: string; priority?: string; due?: string; project?: string; sort?: string; ok?: string; error?: string };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/pending");
  const t = await getTranslations("tasks");
  const sp = await searchParams;
  const tabs = TABS.filter((k) => (k === "team" ? viewer.level !== "staff" : k === "all" ? viewer.level === "leader" : true));
  const tab = (tabs as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "mine";
  const done = tab === "done";

  // The filters, read from the address. Anything that is not one of the known choices counts as "not chosen".
  const personCol = tab === "mine" ? "from" : "to";    // "My tasks" are all mine: there the person column names who assigned each one
  const find = (sp.q ?? "").trim().slice(0, 80);
  const who = ID.test(sp.who ?? "") ? sp.who! : "";
  const status = done ? pick(sp.status, ["done", "cancelled"] as const) : pick(sp.status, ["todo", "in_progress", "waiting", "review"] as const);
  const priority = pick(sp.priority, ["urgent", "high", "normal", "low"] as const);
  const due = done ? "" : pick(sp.due, ["overdue", "today", "week", "next"] as const);
  const project = sp.project === "none" || ID.test(sp.project ?? "") ? sp.project! : "";
  const sort = done ? "" : pick(sp.sort, ["priority", "new"] as const);
  const filtersOn = [who, status, priority, due, project].filter(Boolean).length;
  const narrowed = filtersOn > 0 || find !== "";

  const supabase = await createClient();
  // Everything this tab holds for this person and business switch, before any filter.
  const inTab = (cols: string, opts?: { count: "exact" }) => {
    let q = supabase.from("tasks").select(cols, opts).is("deleted_at", null);
    if (done) q = q.in("status", ["done", "cancelled"]).or(`owner_id.eq.${viewer.id},assigned_by.eq.${viewer.id}`);
    else {
      // Open tasks, plus finished ones that still wait for approval (they must not vanish from every list: the owner sees them under
      // "mine", the one who assigned them under "assigned", a Leader who must approve an own task under "team" and "all").
      q = q.or(`status.in.${OPEN},and(status.eq.done,approval_state.eq.pending)`);
      if (tab === "mine") q = q.eq("owner_id", viewer.id);
      if (tab === "assigned") q = q.eq("assigned_by", viewer.id).neq("owner_id", viewer.id);
      if (tab === "team") q = q.neq("owner_id", viewer.id);
    }
    if (viewer.defaultBusiness !== "all") q = q.eq("business", viewer.defaultBusiness);
    return q;
  };

  let q = inTab(TASK_LIST_SELECT, { count: "exact" });
  if (who) q = q.eq(personCol === "from" ? "assigned_by" : "owner_id", who);
  if (status === "review") q = q.eq("status", "done").eq("approval_state", "pending");
  else if (status) q = q.eq("status", status);
  if (priority) q = q.eq("priority", priority);
  const today = manilaDayBounds();
  const weekEnd = manilaWeekEnd();
  const nextWeekEnd = new Date(new Date(weekEnd).getTime() + 7 * 86400_000).toISOString();
  if (due === "overdue") q = q.filter("status", "in", OPEN).lt("due_at", new Date().toISOString());
  if (due === "today") q = q.gte("due_at", today.start).lt("due_at", today.end);
  if (due === "week") q = q.gte("due_at", today.start).lt("due_at", weekEnd);
  if (due === "next") q = q.gte("due_at", weekEnd).lt("due_at", nextWeekEnd);
  if (project === "none") q = q.is("project_id", null);
  else if (project) q = q.eq("project_id", project);
  if (find) {
    // The search looks in the title, the T-number and the project's name. % _ * are wildcards and " \ would break the quoting below.
    const safe = find.replace(/[%_*"\\]/g, " ").trim();
    const parts: string[] = [];
    if (safe) parts.push(`title.ilike."%${safe}%"`);
    const num = /^t?\s*-?\s*(-?\d{1,9})$/i.exec(find);     // "89", "T-89", "t 89"
    if (num) parts.push(`ref.eq.${num[1]}`);
    if (safe) {
      const { data: named, error } = await supabase.from("projects").select("id").is("deleted_at", null).ilike("name", `%${safe}%`).limit(50);
      if (error) console.error("tasks, project search:", error.message);
      if (named?.length) parts.push(`project_id.in.(${named.map((p) => p.id).join(",")})`);
    }
    q = parts.length ? q.or(parts.join(",")) : q.eq("ref", 0);   // nothing left to look for: an empty list, not the whole list
  }
  if (done) q = q.order("completed_at", { ascending: false, nullsFirst: false });
  else if (sort === "priority") q = q.order("priority", { ascending: false }).order("due_at");
  else if (sort === "new") q = q.order("created_at", { ascending: false });
  else q = q.order("due_at");

  const [listR, tabR] = await Promise.all([q.limit(SHOWN), inTab(FACETS, { count: "exact" }).limit(1000)]);
  if (listR.error) console.error("tasks list:", listR.error.message);
  if (tabR.error) console.error("tasks, tab:", tabR.error.message);
  const tasks = (listR.data ?? []) as unknown as TaskRow[];
  const facets = (tabR.data ?? []) as unknown as Facet[];
  const matching = listR.count ?? tasks.length;
  const total = tabR.count ?? facets.length;

  // The choices of the person and project boxes: only people and projects that have a task on this tab.
  const byName = (m: Map<string, string>) => [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  const peopleMap = new Map<string, string>(), projectMap = new Map<string, string>();
  for (const f of facets) {
    const id = personCol === "from" ? f.assigned_by : f.owner_id, name = (personCol === "from" ? f.assigner : f.owner)?.name;
    if (name) peopleMap.set(id, name);
    if (f.project_id && f.project?.name) projectMap.set(f.project_id, f.project.name);
  }

  // Groups by due date, so what is late and what comes next is seen at once. Only when the list is in due-date order.
  let groups: TaskGroup[] = [{ key: "all", label: "", rows: tasks }];
  if (!done && !sort) {
    const bucket = (task: TaskRow) => (task.status === "done" ? "review" : isOverdue(task) ? "overdue" : task.due_at < today.end ? "today" : task.due_at < weekEnd ? "week" : "later");
    const labels: Record<string, string> = { overdue: t("overdue"), today: t("list.today"), week: t("list.week"), later: t("list.later"), review: t("list.review") };
    groups = Object.keys(labels).map((key) => ({ key, label: labels[key], rows: tasks.filter((task) => bucket(task) === key) })).filter((g) => g.rows.length);
  }

  const label: Record<string, string> = { mine: t("tabMine"), assigned: t("tabAssigned"), team: t("tabTeam"), all: t("tabAll"), done: t("tabDone") };
  const box = "flex min-w-0 flex-col gap-1 text-xs font-semibold text-muted";
  const sel = "h-11 w-full min-w-0 rounded-[10px] border border-field bg-white px-3 text-sm font-normal text-ink";
  const whoLabel = personCol === "from" ? t("assignedBy") : t("owner");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("title")}</h1>
        <Link href="/tasks/new" className="inline-flex h-11 items-center rounded-[10px] bg-charge px-[18px] text-sm font-semibold text-forest">{t("newTask")}</Link>
      </div>
      <Flash ok={sp.ok ? (t.has(`ok.${sp.ok}`) ? t(`ok.${sp.ok}`) : sp.ok) : null} error={sp.error} />
      <section className="overflow-hidden rounded-[14px] border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3.5">
          <nav className="flex flex-wrap gap-2" aria-label={t("title")}>
            {tabs.map((k) => (
              <Link key={k} href={`/tasks?tab=${k}`} aria-current={tab === k ? "page" : undefined}
                className={`inline-flex h-9 items-center rounded-full px-3.5 text-[13px] ${tab === k ? "bg-forest font-semibold text-white" : "border border-[#D5DCCB] bg-white font-medium"}`}>{label[k]}</Link>
            ))}
          </nav>
          <BusinessSwitch value={viewer.defaultBusiness} />
        </div>

        <form action="/tasks" data-task-filters className="flex flex-col gap-2.5 border-t border-line bg-[#FBFCF8] px-4 py-3.5">
          <input type="hidden" name="tab" value={tab} />
          <label className={box}>{t("list.find")}
            <input type="search" name="q" defaultValue={find} autoComplete="off" placeholder={t("list.findHint")} className="h-11 w-full min-w-0 rounded-[10px] border border-field bg-white px-3.5 text-sm font-normal text-ink" />
          </label>
          <FilterFold label={filtersOn ? t("list.filtersOn", { n: filtersOn }) : t("list.filters")} startOpen={filtersOn > 0 || sort !== ""}>
            <div className={box}><span>{whoLabel}</span>
              <PickOne key={`who-${tab}-${who}`} name="who" label={whoLabel} value={who} empty={t("list.anyone")} options={byName(peopleMap)} compact />
            </div>
            <div className={box}><span>{t("project")}</span>
              <PickOne key={`project-${tab}-${project}`} name="project" label={t("project")} value={project} empty={t("list.anyProject")} options={[{ value: "none", label: t("f.noProject") }, ...byName(projectMap)]} compact />
            </div>
            <label className={box}>{t("list.colStatus")}
              <select name="status" defaultValue={status} key={`status-${tab}-${status}`} className={sel}>
                <option value="">{t("list.anyStatus")}</option>
                {done ? (<><option value="done">{t("status.done")}</option><option value="cancelled">{t("status.cancelled")}</option></>)
                  : (<><option value="todo">{t("status.todo")}</option><option value="in_progress">{t("status.in_progress")}</option><option value="waiting">{t("status.waiting")}</option><option value="review">{t("list.review")}</option></>)}
              </select>
            </label>
            <label className={box}>{t("f.priority")}
              <select name="priority" defaultValue={priority} key={`priority-${tab}-${priority}`} className={sel}>
                <option value="">{t("list.anyPriority")}</option>
                {(["urgent", "high", "normal", "low"] as const).map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
              </select>
            </label>
            {!done && (
              <label className={box}>{t("due")}
                <select name="due" defaultValue={due} key={`due-${tab}-${due}`} className={sel}>
                  <option value="">{t("list.anyDue")}</option>
                  <option value="overdue">{t("overdue")}</option><option value="today">{t("list.today")}</option><option value="week">{t("list.week")}</option><option value="next">{t("list.nextWeek")}</option>
                </select>
              </label>
            )}
            {!done && (
              <label className={box}>{t("list.sort")}
                <select name="sort" defaultValue={sort} key={`sort-${tab}-${sort}`} className={sel}>
                  <option value="">{t("list.sortDue")}</option><option value="priority">{t("list.sortPriority")}</option><option value="new">{t("list.sortNew")}</option>
                </select>
              </label>
            )}
          </FilterFold>
          <div className="flex flex-wrap items-center gap-2.5">
            <button data-task-apply className="h-11 rounded-[10px] bg-charge px-5 text-sm font-bold text-forest">{t("list.apply")}</button>
            {(narrowed || sort !== "") && <Link href={`/tasks?tab=${tab}`} data-task-clear className="inline-flex h-11 items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">{t("list.clear")}</Link>}
            <span data-task-count data-n={matching} data-total={total} className="ml-auto text-[13px] font-semibold text-ink-2">
              {narrowed ? t("list.countOf", { n: matching, total }) : t("list.count", { n: total })}
            </span>
          </div>
          {matching > tasks.length && <p data-task-capped className="text-[13px] text-[#92400E]">{t("list.capped", { n: tasks.length })}</p>}
        </form>

        {tasks.length ? <TaskTable groups={groups} me={viewer.id} who={personCol} /> : (
          <div className="flex items-center gap-3.5 border-t border-line px-4 py-[18px]">
            <Image src="/mascot/thumbs-up.png" alt="" width={64} height={64} className="h-16 w-16 object-contain" />
            <span data-task-none className="text-sm text-muted">{narrowed ? t("list.noneFiltered") : t("noTasks")}</span>
          </div>
        )}
      </section>
    </>
  );
}
