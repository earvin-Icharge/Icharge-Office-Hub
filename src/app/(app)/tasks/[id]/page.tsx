import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { BusinessPill } from "@/components/BusinessPill";
import { ConfirmButton } from "@/components/ConfirmButton";
import { FILE_COLS, FileList } from "@/components/FileList";
import { FileUpload } from "@/components/FileUpload";
import { Flash } from "@/components/Flash";
import { ApprovalTag, ApprovalWaiting, approvalKind } from "@/components/ApprovalTag";
import { Pill, PriorityLabel, TaskStatusPill } from "@/components/Pills";
import { createClient } from "@/lib/supabase/server";
import { getPeople } from "@/lib/people";
import { isOverdue } from "@/lib/tasks";
import { toManilaInput } from "@/lib/time";
import { getViewer } from "@/lib/viewer";
import {
  acknowledgeTask, addChecklistItem, addComment, decideTaskRequest, deleteTask, reviewTask, setTaskDue, setTaskStatus, toggleChecklist, updateTask,
} from "../actions";
import { SaveForm } from "@/components/SaveForm";

export const metadata = { title: "Task" };
const card = "flex flex-col gap-3 rounded-[14px] border border-line bg-white p-[18px]";
const btn = "h-10 rounded-[10px] px-4 text-sm font-semibold";
const primary = `${btn} bg-charge font-bold text-forest`;
const plain = `${btn} border border-field bg-white`;
const danger = `${btn} border border-[#FCA5A5] bg-white text-danger`;
const field = "h-10 rounded-[10px] border border-field bg-white px-3 text-sm min-w-0";

type Task = {
  id: string; ref: number; title: string; description: string | null; status: string; priority: string; due_at: string; business: "icharge" | "iscreen" | "company";
  owner_id: string; assigned_by: string; project_id: string | null; waiting_on: string | null; needs_approval: boolean; approval_state: string; assign_state: string;
  acknowledged_at: string | null; completion_note: string | null; follow_up_at: string | null; recurrence_rule: string | null; created_at: string;
  owner: { name: string } | null; assigner: { name: string } | null; project: { id: string; name: string } | null;
};

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; warn?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/pending");
  const { id } = await params;
  const sp = await searchParams;
  const t = await getTranslations("tasks");
  const tc = await getTranslations("common.confirm");
  const tb = await getTranslations("business");
  const tl = await getTranslations("leave");
  const format = await getFormatter();
  const when = (d: string) => format.dateTime(new Date(d), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const supabase = await createClient();

  const { data: task } = await supabase.from("tasks")
    .select("*, owner:profiles!tasks_owner_id_fkey(name), assigner:profiles!tasks_assigned_by_fkey(name), project:projects!tasks_project_id_fkey(id, name)")
    .eq("id", id).is("deleted_at", null).maybeSingle<Task>();
  if (!task) notFound();

  const [{ data: checklist }, { data: comments }, { data: history }, { data: files }, { data: watchers }, people, headRows] = await Promise.all([
    supabase.from("task_checklist").select("id, text, done").eq("task_id", id).order("position"),
    supabase.from("task_comments").select("id, body, created_at, author:profiles!task_comments_author_id_fkey(name)").eq("task_id", id).order("created_at"),
    supabase.from("task_history").select("id, field, old_value, new_value, at, actor_id").eq("task_id", id).order("at", { ascending: false }).limit(50),
    supabase.from("attachments").select(FILE_COLS).eq("entity", "task").eq("entity_id", id).is("deleted_at", null).order("created_at"),
    supabase.from("task_watchers").select("profile_id").eq("task_id", id),
    getPeople(),
    // The team head of the person the task is assigned to: who to coordinate with (a teammate's request, version 1.0.24).
    supabase.rpc("team_heads", { p_people: [task.owner_id] }),
  ]);
  if (headRows.error) console.error("team_heads:", headRows.error.message);
  const heads = ((headRows.data ?? []) as { head_name: string }[]).map((h) => h.head_name);
  const name = (pid: string | null) => people.find((p) => p.id === pid)?.name ?? "—";
  const names = new Map(people.map((p) => [p.id, p.name]));   // who uploaded each file
  const isOwner = task.owner_id === viewer.id;
  const isAssigner = task.assigned_by === viewer.id;
  const isLeader = viewer.level === "leader";
  const canEdit = isAssigner || isLeader;
  // Who approves (version 1.0.22): never the owner. An own task with the tick is checked by a Leader, a given task by the one who gave it (a Leader may too).
  const ownTask = task.owner_id === task.assigned_by;
  const canReview = !isOwner && canEdit;
  const approval = approvalKind(task);
  const canWork = (isOwner || canEdit) && task.assign_state === "accepted" && !["done", "cancelled"].includes(task.status);
  // The person doing the task may move its due date (version 1.0.21); whoever can edit the task does that under "Edit task".
  const canMoveDue = isOwner && !canEdit && task.assign_state === "accepted" && !["done", "cancelled"].includes(task.status);
  const historyValue = (field: string, v: string | null) =>
    !v ? "—" : field === "owner_id" ? name(v) : field === "status" ? (t.has(`status.${v}`) ? t(`status.${v}`) : v) : field === "priority" ? t(`priority.${v}`)
      : field === "business" ? (tb.has(v) ? tb(v as "icharge") : v)
      : field.endsWith("_at") ? when(v) : v.length > 60 ? `${v.slice(0, 60)}…` : v;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/tasks" className="text-sm font-semibold text-leaf">← {t("title")}</Link>
        <span className="text-[13px] text-muted">{t("ref", { ref: task.ref })}</span>
        <h1 className="font-display text-[24px] font-bold min-[700px]:text-[28px]">{task.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <BusinessPill business={task.business} />
          {task.assign_state === "requested" ? <Pill tone="wait">{t("requested")}</Pill>
            : <TaskStatusPill status={task.status} overdue={isOverdue(task)} unacknowledged={!task.acknowledged_at} />}
          {task.approval_state === "accepted" && <Pill tone="ok">{t("accepted")}</Pill>}
          {!["done", "cancelled"].includes(task.status) && <ApprovalTag kind={approval} name={task.assigner?.name} />}
          <PriorityLabel priority={task.priority} />
        </div>
      </div>
      <Flash ok={sp.ok ? (t.has(`ok.${sp.ok}`) ? t(`ok.${sp.ok}`) : null) : null} error={sp.error} />
      {sp.warn && <p role="alert" className="rounded-[10px] border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2.5 text-sm font-semibold text-[#92400E]">{tl("warning", { text: sp.warn })}</p>}

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[2_1_480px] flex-col gap-4">
          {task.assign_state === "requested" && (
            <section className={`${card} border-[#FCD34D] bg-[#FFFBEB]`}>
              <h2 className="text-base font-bold">{t("requestTitle")}</h2>
              <p data-request-body={heads.length} className="text-sm">
                {heads.length ? t("requestBody", { name: task.assigner?.name ?? "—", person: task.owner?.name ?? "—", heads: heads.join(", ") })
                  : t("requestBodyLeader", { name: task.assigner?.name ?? "—", person: task.owner?.name ?? "—" })}
              </p>
              {viewer.level !== "staff" && !isAssigner && (
                <SaveForm action={decideTaskRequest} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={task.id} />
                  <button name="decision" value="accept" className={primary}>{t("acceptRequest")}</button>
                  <button name="decision" value="decline" className={danger}>{t("declineRequest")}</button>
                </SaveForm>
              )}
            </section>
          )}

          {(canWork || (isOwner && !task.acknowledged_at && task.assign_state === "accepted")) && (
            <section className={card} aria-label={t("changeStatus")}>
              <div className="flex flex-wrap items-center gap-2">
                {isOwner && !task.acknowledged_at && (
                  <SaveForm action={acknowledgeTask}><input type="hidden" name="id" value={task.id} /><button className={primary}>{t("acknowledge")}</button></SaveForm>
                )}
                {canWork && task.status !== "in_progress" && (
                  <SaveForm action={setTaskStatus}><input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value="in_progress" /><button className={plain}>{t("start")}</button></SaveForm>
                )}
              </div>
              {canWork && (
                <div className="flex flex-wrap items-start gap-2">
                  <details>
                    <summary className={`${plain} inline-flex cursor-pointer list-none items-center`}>{t("markWaiting")}</summary>
                    <SaveForm action={setTaskStatus} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value="waiting" />
                      <label className="flex flex-col gap-1 text-xs font-semibold">{t("waitingOn")}<input name="waiting_on" required className={field} /></label>
                      <button className={plain}>{t("status.waiting")}</button>
                    </SaveForm>
                  </details>
                  <details>
                    <summary className={`${primary} inline-flex cursor-pointer list-none items-center`}>{t("markDone")}</summary>
                    <SaveForm action={setTaskStatus} className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value="done" />
                      <label className="flex flex-col gap-1 text-xs font-semibold">{t("completionNote")}<textarea name="note" required rows={2} className="rounded-[10px] border border-field px-3 py-2 text-sm" /></label>
                      <button className={`${primary} w-fit`}>{t("markDone")}</button>
                    </SaveForm>
                  </details>
                </div>
              )}
            </section>
          )}

          {task.status === "done" && task.approval_state === "pending" && (
            <section className={`${card} border-[#FCD34D] bg-[#FFFBEB]`}>
              <p data-approval-waiting={ownTask ? "leader" : "assigner"} className="text-sm font-semibold"><ApprovalWaiting own={ownTask} name={task.assigner?.name} /></p>
              {canReview && (
                <SaveForm action={reviewTask} data-review-form className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={task.id} />
                  <button name="decision" value="accept" className={primary}>{t("accept")}</button>
                  <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs font-semibold">{t("reopenReason")}<input name="reason" className={field} /></label>
                  <button name="decision" value="reopen" className={danger}>{t("reopen")}</button>
                </SaveForm>
              )}
            </section>
          )}

          {(task.description || task.completion_note) && (
            <section className={card}>
              {task.description && <p className="whitespace-pre-wrap text-sm leading-relaxed">{task.description}</p>}
              {task.completion_note && <p className="text-sm"><b>{t("completion")}:</b> {task.completion_note}</p>}
            </section>
          )}

          <section className={card} aria-label={t("checklistTitle")}>
            <h2 className="text-base font-bold">{t("checklistTitle")}</h2>
            <ul className="flex flex-col gap-1.5">
              {(checklist ?? []).map((c) => (
                <li key={c.id}>
                  <SaveForm action={toggleChecklist} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={task.id} /><input type="hidden" name="item" value={c.id} /><input type="hidden" name="done" value={c.done ? "0" : "1"} />
                    <button aria-pressed={c.done} className={`flex h-6 w-6 items-center justify-center rounded-md border ${c.done ? "border-leaf bg-charge text-forest" : "border-field bg-white"}`}>{c.done ? "✓" : ""}</button>
                    <span className={`text-sm ${c.done ? "text-muted line-through" : ""}`}>{c.text}</span>
                  </SaveForm>
                </li>
              ))}
            </ul>
            <SaveForm action={addChecklistItem} className="flex gap-2">
              <input type="hidden" name="id" value={task.id} />
              <input name="text" required aria-label={t("addItem")} placeholder={t("addItem")} className={`${field} flex-1`} />
              <button className={plain}>{t("addItem")}</button>
            </SaveForm>
          </section>

          <section id="files" className={`${card} scroll-mt-24`} aria-label={t("attachments")}>
            <h2 className="text-base font-bold">{t("attachments")}</h2>
            <FileList entity="task" entityId={task.id} files={files ?? []} names={names} canReplace empty={t("noFiles")} />
            <FileUpload entity="task" entityId={task.id} />
          </section>

          <section className={card} aria-label={t("comments")}>
            <h2 className="text-base font-bold">{t("comments")}</h2>
            {(comments ?? []).length === 0 && <p className="text-sm text-muted">{t("noComments")}</p>}
            <ul className="flex flex-col gap-3">
              {(comments ?? []).map((c) => (
                <li key={c.id} className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted"><b className="text-forest">{(c.author as unknown as { name: string } | null)?.name ?? "—"}</b> · {when(c.created_at)}</span>
                  <p className="whitespace-pre-wrap text-sm">{c.body}</p>
                </li>
              ))}
            </ul>
            <SaveForm action={addComment} className="flex flex-col gap-2">
              <input type="hidden" name="id" value={task.id} />
              <textarea name="body" required rows={2} placeholder={t("commentPlaceholder")} aria-label={t("addComment")} className="rounded-[10px] border border-field px-3 py-2 text-sm" />
              <button className={`${plain} w-fit`}>{t("addComment")}</button>
            </SaveForm>
          </section>
        </div>

        <aside className="flex min-w-0 flex-[1_1_260px] flex-col gap-4">
          <section className={card}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">{t("assignedBy")}</dt><dd data-assigned-by className="font-semibold">{task.assigner?.name}</dd>
              <dt className="text-muted">{t("owner")}</dt><dd data-assigned-to className="font-semibold">{task.owner?.name}</dd>
              {!headRows.error && <><dt className="text-muted">{t("teamHead")}</dt><dd data-team-head={heads.length}>{heads.length ? heads.join(", ") : t("teamHeadNone")}</dd></>}
              <dt className="text-muted">{t("due")}</dt><dd data-task-due={task.due_at} className={isOverdue(task) ? "font-semibold text-danger" : ""}>{when(task.due_at)}</dd>
              <dt className="text-muted">{t("approval")}</dt><dd data-approval-line={task.approval_state === "accepted" ? "approved" : approval}>{task.approval_state === "accepted" ? t("accepted") : task.status === "done" && task.approval_state === "pending" ? <ApprovalWaiting own={ownTask} name={task.assigner?.name} /> : approval === "leader" ? t("approvalLeaderLine") : approval === "assigner" ? t("approvalByLine", { name: task.assigner?.name ?? "—" }) : t("approvalNone")}</dd>
              <dt className="text-muted">{t("project")}</dt><dd>{task.project ? <Link className="text-leaf" href={`/projects/${task.project.id}`}>{task.project.name}</Link> : "—"}</dd>
              <dt className="text-muted">{t("watchers")}</dt><dd>{(watchers ?? []).map((w) => name(w.profile_id)).join(", ") || "—"}</dd>
            </dl>
            {canMoveDue && (
              <details data-due-fold>
                <summary className="w-fit cursor-pointer text-sm font-semibold text-leaf">{t("changeDue")}</summary>
                <SaveForm action={setTaskDue} data-due-form className="mt-2 flex flex-col gap-2">
                  <input type="hidden" name="id" value={task.id} />
                  <label className="flex flex-col gap-1 text-xs font-semibold">{t("newDue")}<input type="datetime-local" name="due_at" required defaultValue={toManilaInput(task.due_at)} className={`${field} min-w-[9.5rem]`} /></label>
                  <p className="text-xs text-muted">{t("changeDueHelp", { name: task.assigner?.name ?? "—" })}</p>
                  <button className={`${plain} w-fit`}>{t("saveDue")}</button>
                </SaveForm>
              </details>
            )}
            <p className="text-xs text-muted">{task.acknowledged_at ? t("acknowledged", { date: when(task.acknowledged_at) }) : t("notAcknowledged")}</p>
            {task.status === "waiting" && task.waiting_on && <p className="text-sm text-[#92400E]">{t("waitingLabel", { what: task.waiting_on })}</p>}
            {task.follow_up_at && <p className="text-xs text-muted">{t("followUp", { date: when(task.follow_up_at) })}</p>}
            {task.recurrence_rule && <p className="text-xs text-muted">{t("repeats", { rule: t(`f.${task.recurrence_rule}`) })}</p>}
          </section>

          {canEdit && (
            <details className={card} data-edit-fold>
              <summary className="cursor-pointer text-sm font-bold">{t("edit")}</summary>
              <SaveForm action={updateTask} className="flex flex-col gap-2.5">
                <input type="hidden" name="id" value={task.id} />
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.title")}<input name="title" defaultValue={task.title} className={field} /></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.description")}<textarea name="description" defaultValue={task.description ?? ""} rows={3} className="rounded-[10px] border border-field px-3 py-2 text-sm" /></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("reassign")}
                  <select name="owner_id" defaultValue={task.owner_id} className={field}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.due")}<input type="datetime-local" name="due_at" defaultValue={toManilaInput(task.due_at)} className={field} /></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.priority")}
                  <select name="priority" defaultValue={task.priority} className={field}>{["low", "normal", "high", "urgent"].map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}</select></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.business")}
                  <select name="business" defaultValue={task.business} className={field} data-edit-business>{(["icharge", "iscreen", "company"] as const).map((b) => <option key={b} value={b}>{tb(b)}</option>)}</select></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.followUp")}<input type="datetime-local" name="follow_up_at" defaultValue={toManilaInput(task.follow_up_at)} className={field} /></label>
                <label className="flex flex-col gap-1 text-xs font-semibold">{t("f.recurrence")}
                  <select name="recurrence_rule" defaultValue={task.recurrence_rule ?? ""} className={field}>
                    <option value="">{t("f.recurNone")}</option><option value="daily">{t("f.daily")}</option><option value="weekly">{t("f.weekly")}</option><option value="monthly">{t("f.monthly")}</option>
                  </select></label>
                <div className="flex flex-col gap-1">
                  <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="needs_approval" defaultChecked={task.needs_approval} className="h-4 w-4 flex-none accent-[#2F6B0A]" />{t("f.needsApproval")}</label>
                  <span className="text-xs text-muted">{t("f.needsApprovalHelp")}</span>
                </div>
                <button className={`${primary} w-fit`}>{t("save")}</button>
              </SaveForm>
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                {!["done", "cancelled"].includes(task.status) && (
                  <SaveForm action={setTaskStatus}><input type="hidden" name="id" value={task.id} /><input type="hidden" name="status" value="cancelled" /><button className={danger}>{t("cancelTask")}</button></SaveForm>
                )}
                <SaveForm action={deleteTask} data-trash-form><input type="hidden" name="id" value={task.id} /><ConfirmButton label={t("delete")} className={danger} title={tc("trashTitle")} body={tc("trashBody", { name: task.title })} yes={tc("trashYes")} no={tc("cancel")} /></SaveForm>
              </div>
            </details>
          )}

          <section className={card} aria-label={t("history")}>
            <h2 className="text-base font-bold">{t("history")}</h2>
            <ul className="flex flex-col gap-1.5 text-xs">
              {(history ?? []).map((h) => (
                <li key={h.id} data-history={h.field}>
                  <b>{name(h.actor_id)}</b>{" "}
                  {h.field === "created" ? t("h.created") : <>{t.has(`h.${h.field}`) ? t(`h.${h.field}`) : h.field}: {historyValue(h.field, h.old_value)} → {historyValue(h.field, h.new_value)}</>}
                  <span className="text-muted"> · {when(h.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
