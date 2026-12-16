"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { FINISH_DRAFT_COOKIE } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const payload = (f: FormData) => ({
  name: s(f, "name"), business: s(f, "business"), kind: s(f, "kind"), owner_id: s(f, "owner_id"), status: s(f, "status"), priority: s(f, "priority"),
  description: s(f, "description"), start_date: s(f, "start_date"), due_date: s(f, "due_date"),
  members: f.getAll("members").map(String).filter(Boolean), departments: f.getAll("departments").map(String).filter(Boolean),
});

export async function saveProject(f: FormData) {
  const id = s(f, "id") || null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_project", { p_id: id, p: payload(f) });
  if (error) redirect(id ? `/projects/${id}?error=${encodeURIComponent(error.message)}` : `/projects/new?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/projects");
  // A client project is finished through the done-deal step (version 1.0.23): everything else is saved, then the question is asked.
  if (s(f, "kind") === "client" && s(f, "status") === "done") {
    const { data: now } = await supabase.from("projects").select("status").eq("id", data).maybeSingle();
    if (now && now.status !== "done") redirect(`/projects/${data}/finish`);
  }
  redirect(`/projects/${data}?ok=${id ? "saved" : "created"}`);
}

export async function moveProject(f: FormData) {
  const supabase = await createClient();
  if (s(f, "status") === "done") {
    // A client project asks "done deal or not?" first; somebody who may not finish it gets the database's own refusal below.
    const [{ data: p }, { data: mine }] = await Promise.all([
      supabase.from("projects").select("kind, status").eq("id", s(f, "id")).is("deleted_at", null).maybeSingle(),
      supabase.rpc("can_edit_project", { p_project: s(f, "id") }),
    ]);
    if (p?.kind === "client" && p.status !== "done" && mine) redirect(`/projects/${s(f, "id")}/finish`);
  }
  const { error } = await supabase.rpc("set_project_status", { p_id: s(f, "id"), p_status: s(f, "status") });
  revalidatePath("/projects");
  redirect(`${s(f, "back") || "/projects"}${error ? `${s(f, "back").includes("?") ? "&" : "?"}error=${encodeURIComponent(error.message)}` : ""}`);
}

export async function deleteProject(f: FormData) {
  const { error } = await (await createClient()).rpc("delete_project", { p_id: s(f, "id") });
  if (error) redirect(`/projects/${s(f, "id")}?error=${encodeURIComponent(error.message)}`);
  redirect("/projects?ok=deleted");
}

export async function addMilestone(f: FormData) {
  const id = s(f, "id");
  const { error } = await (await createClient()).rpc("save_milestone", { p_project: id, p_title: s(f, "title"), p_due: s(f, "due_date") });
  redirect(`/projects/${id}?${error ? `error=${encodeURIComponent(error.message)}` : "ok=saved"}`);
}

export async function toggleMilestone(f: FormData) {
  const id = s(f, "id");
  await (await createClient()).rpc("set_milestone_done", { p_id: s(f, "milestone"), p_done: s(f, "done") === "1" });
  redirect(`/projects/${id}`);
}

/** The done-deal step of a client project (version 1.0.23): "No deal" with a reason, or "Done deal" with what the Clients page needs. */
export async function finishClientProject(f: FormData) {
  const id = s(f, "id");
  const won = s(f, "won") === "1";
  const typed = won
    ? { client_id: s(f, "client_id"), name: s(f, "name"), type: s(f, "type"), contact_name: s(f, "contact_name"), contact_phone: s(f, "contact_phone"),
        amount: s(f, "amount"), start_date: s(f, "start_date"), end_date: s(f, "end_date"), kiosks: s(f, "kiosks").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean) }
    : { reason: s(f, "reason") };
  const { data, error } = await (await createClient()).rpc("close_client_project", { p_id: id, p: { won, ...typed } });
  const jar = await cookies();
  if (error) {
    // What was typed comes back in the boxes. It travels in a short-lived cookie, never in the page address (a contact's name and phone are personal data).
    jar.set(FINISH_DRAFT_COOKIE, JSON.stringify({ id, won, ...typed }), { path: "/projects", maxAge: 600, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    const where = won ? `a=won&m=${s(f, "client_id") ? `old&c=${s(f, "client_id")}` : "new"}` : "a=lost";
    redirect(`/projects/${id}/finish?${where}&error=${encodeURIComponent(error.message)}`);
  }
  jar.delete({ name: FINISH_DRAFT_COOKIE, path: "/projects" });
  revalidatePath("/projects");
  if (data) revalidatePath("/clients");
  redirect(`/projects/${id}?ok=${won ? "deal_won" : "deal_lost"}`);
}
