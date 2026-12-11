"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FOLLOW_FILTERS, type FollowFilter } from "@/lib/leader-day";
import { createClient } from "@/lib/supabase/server";

/** A Leader asks for an update on a task from My day. One reminder a day per task: a second tap sends nothing (the database decides). */
export async function nudgeTask(f: FormData) {
  const why = String(f.get("why") ?? "");
  const q = new URLSearchParams();
  if (FOLLOW_FILTERS.includes(why as FollowFilter)) q.set("why", why);
  const { data, error } = await (await createClient()).rpc("nudge_task", { p_task: String(f.get("id") ?? "") });
  if (error) q.set("error", error.message);
  else {
    const r = data as { to: string; again: boolean };
    q.set(r.again ? "again" : "nudged", r.to);
    revalidatePath("/today");
  }
  redirect(`/today?${q.toString()}#follow`);
}
