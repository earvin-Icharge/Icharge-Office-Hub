import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ApprovalTag, ApprovalWaiting, approvalKind } from "@/components/ApprovalTag";
import { BusinessPill } from "@/components/BusinessPill";
import { PriorityLabel, TaskStatusPill, Pill } from "@/components/Pills";
import { createClient } from "@/lib/supabase/server";
import { isOverdue, type TaskRow } from "@/lib/tasks";

/** Task rows used on My day and the Tasks page. */
export async function TaskList({ tasks, me, empty }: { tasks: TaskRow[]; me: string; empty: React.ReactNode }) {
  const t = await getTranslations("tasks");
  const format = await getFormatter();
  if (!tasks.length) return <>{empty}</>;
  // A task I gave to someone else shows that person's team head, so I know who to coordinate with (a teammate's request, version 1.0.24).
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
  return (
    <ul>
      {tasks.map((task) => (
        <li key={task.id} data-task={task.ref} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3.5">
          <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
            <Link href={`/tasks/${task.id}`} className="text-[15px] font-semibold text-forest hover:underline">{task.title}</Link>
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <BusinessPill business={task.business} />
              <span data-row-who={task.owner_id === me ? "from" : "to"}>
                {task.project?.name ? `${task.project.name} · ` : ""}
                {task.owner_id === me ? t("from", { name: task.assigner?.name ?? "—" }) : `${t("owner")}: ${task.owner?.name ?? "—"}`}
              </span>
              {given(task) && headsRead && (
                <span data-row-head={heads.get(task.owner_id)?.length ?? 0}>
                  {heads.get(task.owner_id)?.length ? t("rowHead", { names: heads.get(task.owner_id)!.join(", ") }) : t("rowNoHead")}
                </span>
              )}
              {given(task) && !task.acknowledged_at && task.assign_state === "accepted" && !["done", "cancelled"].includes(task.status) && (
                <span data-row-noack className="text-[#92400E]">{t("notAcknowledged")}</span>
              )}
              {task.status !== "done" && task.status !== "cancelled" && <ApprovalTag kind={approvalKind(task)} name={task.assigner?.name} />}
            </span>
            {task.status === "waiting" && task.waiting_on && <span className="text-[13px] text-[#92400E]">{t("waitingLabel", { what: task.waiting_on })}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="min-w-[120px] text-[13px] text-muted">{format.dateTime(new Date(task.due_at), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            <PriorityLabel priority={task.priority} />
            {task.assign_state === "requested" ? <Pill tone="wait">{t("requested")}</Pill>
              : task.status === "done" && task.approval_state === "pending" ? <span data-approval-waiting={task.owner_id === task.assigned_by ? "leader" : "assigner"}><Pill tone="wait" wrap><ApprovalWaiting own={task.owner_id === task.assigned_by} name={task.assigner?.name} /></Pill></span>
              : <TaskStatusPill status={task.status} overdue={isOverdue(task)} unacknowledged={!task.acknowledged_at && task.owner_id === me} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
