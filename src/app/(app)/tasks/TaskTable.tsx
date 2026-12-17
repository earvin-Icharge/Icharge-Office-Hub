import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ApprovalTag, ApprovalWaiting, approvalKind } from "@/components/ApprovalTag";
import { BusinessPill } from "@/components/BusinessPill";
import { PriorityLabel, TaskStatusPill, Pill } from "@/components/Pills";
import { createClient } from "@/lib/supabase/server";
import { isOverdue, type TaskRow } from "@/lib/tasks";

export type TaskGroup = { key: string; label: string; rows: TaskRow[] };

// From 700 px a card has two sides: what the task is on the left; due date, priority and status on the right.
// From 1280 px: one set of columns for the heading line and every row, so each kind of fact has one fixed place (owner's request, 17 Dec 2026).
const COLS = "min-[1280px]:grid min-[1280px]:grid-cols-[minmax(0,2.4fr)_minmax(110px,1fr)_minmax(110px,1fr)_122px_64px_minmax(120px,0.9fr)] min-[1280px]:gap-x-4";
const TONE: Record<string, string> = { overdue: "text-danger", review: "text-leaf" };

/**
 * The list of the Tasks page: a table with fixed columns on a computer, a tidy card per task on smaller screens (one markup for both).
 * `who` says which person the person column names: the one a task is assigned to, or (on "My tasks") the one who assigned it.
 */
export async function TaskTable({ groups, me, who }: { groups: TaskGroup[]; me: string; who: "to" | "from" }) {
  const t = await getTranslations("tasks");
  const format = await getFormatter();
  const tasks = groups.flatMap((g) => g.rows);
  const year = format.dateTime(new Date(), { year: "numeric" });
  // A task I gave to someone else shows that person's team head, so I know who to coordinate with (version 1.0.24).
  const given = (task: TaskRow) => task.assigned_by === me && task.owner_id !== me;
  const people = [...new Set(tasks.filter(given).map((task) => task.owner_id))];
  const heads = new Map<string, string[]>();
  let headsRead = false;
  if (people.length) {
    const { data, error } = await (await createClient()).rpc("team_heads", { p_people: people });
    if (error) console.error("team_heads:", error.message);
    else {
      headsRead = true;
      for (const h of (data ?? []) as { person_id: string; head_name: string }[]) heads.set(h.person_id, [...(heads.get(h.person_id) ?? []), h.head_name]);
    }
  }
  const whoLabel = who === "from" ? t("assignedBy") : t("owner");
  const small = "text-[13px] text-muted min-[1280px]:hidden";

  return (
    <div data-task-list>
      <div data-task-head aria-hidden className={`hidden border-t border-line bg-paper px-4 py-2 text-xs font-bold text-muted ${COLS}`}>
        <span>{t("list.colTask")}</span><span>{whoLabel}</span><span>{t("project")}</span><span>{t("due")}</span><span>{t("f.priority")}</span><span>{t("list.colStatus")}</span>
      </div>
      {groups.map((g) => (
        <div key={g.key} role="group" data-task-group={g.key} data-n={g.rows.length} aria-label={g.label || undefined}>
          {g.label && (
            <h2 className={`flex items-center gap-2 border-t border-line bg-paper px-4 py-2 text-[13px] font-bold ${TONE[g.key] ?? "text-forest"}`}>
              {g.label}<span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold ring-1 ring-line">{g.rows.length}</span>
            </h2>
          )}
          <ul>
            {g.rows.map((task) => {
              const due = new Date(task.due_at);
              const late = isOverdue(task);
              const open = task.status !== "done" && task.status !== "cancelled";
              const otherYear = format.dateTime(due, { year: "numeric" }) !== year;
              return (
                <li key={task.id} data-task={task.ref} className={`flex flex-col gap-1.5 border-t border-line px-4 py-3 min-[700px]:grid min-[700px]:grid-cols-[minmax(0,1fr)_minmax(0,250px)] min-[700px]:gap-x-4 min-[1280px]:items-start ${COLS}`}>
                  <div data-cell="task" className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <Link href={`/tasks/${task.id}`} className="min-w-0 text-[15px] leading-snug font-semibold text-forest [overflow-wrap:anywhere] hover:underline">{task.title}</Link>
                      <span data-task-ref className="text-xs whitespace-nowrap text-muted">T-{task.ref}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                      <BusinessPill business={task.business} />
                      {open && <ApprovalTag kind={approvalKind(task)} name={task.assigner?.name} />}
                      {given(task) && headsRead && (
                        <span data-row-head={heads.get(task.owner_id)?.length ?? 0}>
                          {heads.get(task.owner_id)?.length ? t("rowHead", { names: heads.get(task.owner_id)!.join(", ") }) : t("rowNoHead")}
                        </span>
                      )}
                      {given(task) && !task.acknowledged_at && task.assign_state === "accepted" && open && (
                        <span data-row-noack className="text-[#92400E]">{t("notAcknowledged")}</span>
                      )}
                    </span>
                    {task.status === "waiting" && task.waiting_on && <span data-row-waiting className="text-[13px] text-[#92400E] [overflow-wrap:anywhere]">{t("waitingLabel", { what: task.waiting_on })}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] min-[700px]:col-start-1 min-[1280px]:contents">
                    <span data-cell="who" className="min-w-0 [overflow-wrap:anywhere]">
                      <span className={small}>{whoLabel}{t("list.colon")}</span>
                      <span data-row-who={who} className="text-ink-2">{(who === "from" ? task.assigner?.name : task.owner?.name) ?? "—"}</span>
                    </span>
                    <span data-cell="project" className={`min-w-0 text-ink-2 [overflow-wrap:anywhere] ${task.project?.name ? "" : "hidden min-[1280px]:inline"}`}>
                      <span className={small}>{t("project")}{t("list.colon")}</span>{task.project?.name ?? "—"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-[700px]:col-start-2 min-[700px]:row-span-2 min-[700px]:row-start-1 min-[700px]:content-start min-[700px]:justify-end min-[1280px]:contents">
                    <span data-cell="due" className={`text-[13px] ${late ? "font-semibold text-danger" : "text-ink-2"}`}>
                      <span className="whitespace-nowrap">{format.dateTime(due, { weekday: "short", day: "numeric", month: "short", ...(otherYear ? { year: "numeric" } : {}) })}</span>
                      <span className="min-[1280px]:hidden"> · </span>
                      <span className={`whitespace-nowrap min-[1280px]:block min-[1280px]:text-xs ${late ? "" : "min-[1280px]:text-muted"}`}>{format.dateTime(due, { hour: "numeric", minute: "2-digit" })}</span>
                    </span>
                    <span data-cell="priority"><PriorityLabel priority={task.priority} /></span>
                    <span data-cell="status" className="min-w-0">
                      {task.assign_state === "requested" ? <Pill tone="wait" wrap>{t("requested")}</Pill>
                        : task.status === "done" && task.approval_state === "pending" ? <span data-approval-waiting={task.owner_id === task.assigned_by ? "leader" : "assigner"}><Pill tone="wait" wrap><ApprovalWaiting own={task.owner_id === task.assigned_by} name={task.assigner?.name} /></Pill></span>
                        : <TaskStatusPill status={task.status} overdue={late} unacknowledged={!task.acknowledged_at && task.owner_id === me} wrap />}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
