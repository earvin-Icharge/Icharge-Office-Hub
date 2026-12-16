import { isOverdue } from "@/lib/tasks";

/** Remembers on this device that the Calendar colours tasks by status (version 1.0.23). */
export const CAL_STATUS_COOKIE = "oh_cal_status";

/** How a task looks on the Calendar when "Colour tasks by status" is on. Waiting counts as ongoing; overdue wins over both. */
export type TaskLook = "new" | "ongoing" | "overdue" | "done";
export const TASK_LOOKS: TaskLook[] = ["new", "ongoing", "overdue", "done"];

export function taskLook(t: { status: string; due_at: string }): TaskLook {
  if (t.status === "done") return "done";
  if (isOverdue(t)) return "overdue";   // the same rule as the task lists
  return t.status === "todo" ? "new" : "ongoing";
}
