import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Why a task is on the Leader's follow-up list (most urgent first). */
export type FollowReason = "overdue" | "stale" | "waiting" | "requested" | "unack" | "review";
/** The filter chips above the list: "accept" = waiting for the team head, or not acknowledged after a working day. */
export type FollowFilter = "overdue" | "stale" | "waiting" | "accept" | "review";
export const FOLLOW_FILTERS: FollowFilter[] = ["overdue", "stale", "waiting", "accept", "review"];

export type FollowRow = {
  id: string; ref: number; title: string; business: "icharge" | "iscreen" | "company"; owner_id: string; owner: string | null; assigner: string | null;
  project_id: string | null; project: string | null; due_at: string; status: string; priority: string; waiting_on: string | null; last_at: string;
  reasons: FollowReason[]; late_days: number | null; quiet_days: number;
  /** Who checks and approves it when done: nobody (a normal task), a Leader (the owner made it for themselves) or the one who assigned it. */
  approval: "none" | "leader" | "assigner";
  /** Finished, waiting for approval, and the Leader looking at the page may approve it (never their own task). */
  can_approve: boolean;
  /** Who a nudge goes to (names); null when there is nobody else to ask (the Leader's own task). */
  ask: string | null; asked_today: boolean; asked_at: string | null; asked_by: string | null;
};
export type ProjectHealth = "late" | "risk" | "empty" | "ok" | "hold";
export type ProjectRow = {
  id: string; name: string; business: "icharge" | "iscreen" | "company"; status: string; due_date: string | null; owner: string | null;
  total: number; done: number; open: number; overdue: number; last_at: string; quiet_days: number; health: ProjectHealth;
};
export type PersonRow = { id: string; name: string; level: string; dept: string | null; open: number; overdue: number; stale: number; done_week: number; last_at: string | null };
export type UpdateKind = "created" | "done" | "started" | "waiting" | "cancelled" | "reopened" | "moved" | "reassigned" | "comment";
export type UpdateRow = { at: string; who: string; kind: UpdateKind; task_id: string; ref: number; title: string; detail: string | null };
export type LeaderDay = {
  as_of: string; business: string; stale_days: number; since: string;
  sum: { people: number; open: number; due_today: number; overdue: number; stale: number; waiting: number; requested: number; unack: number; review: number; follow: number;
         done_today: number; done_week: number; projects: number; projects_late: number; projects_risk: number };
  follow: FollowRow[]; projects: ProjectRow[]; people: PersonRow[]; updates: UpdateRow[];
};

/** Everything the Leader's My day shows, in one answer from the database (Leaders only; the database checks). */
export async function leaderDay(business: string): Promise<{ data: LeaderDay | null; error: string | null }> {
  const { data, error } = await (await createClient()).rpc("leader_day", { p_business: business });
  return { data: (data as LeaderDay | null) ?? null, error: error?.message ?? null };
}

export function inFilter(row: FollowRow, f: FollowFilter) {
  return f === "accept" ? row.reasons.includes("requested") || row.reasons.includes("unack") : row.reasons.includes(f);
}

/** The database writes a moved due date as text ("2026-12-16 10:00:00+00"). null when it cannot be read. */
export function readStamp(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v.trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? null : d;
}
