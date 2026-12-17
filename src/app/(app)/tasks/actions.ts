"use server";

import { randomUUID } from "crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fromManilaInput } from "@/lib/time";
import { getPeople } from "@/lib/people";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, r: { error: { message: string } | null }, ok: string): never => {
  revalidatePath(`/tasks/${id}`);
  redirect(`/tasks/${id}?${r.error ? `error=${encodeURIComponent(r.error.message)}` : `ok=${ok}`}`);
};

export async function createTask(f: FormData) {
  const supabase = await createClient();
  const payload = {
    title: s(f, "title"), description: s(f, "description"), owner_id: s(f, "owner_id"), project_id: s(f, "project_id"),
    business: s(f, "business"), due_at: fromManilaInput(s(f, "due_at")), priority: s(f, "priority") || "normal",
    needs_approval: f.get("needs_approval") === "on", follow_up_at: fromManilaInput(s(f, "follow_up_at")),
    recurrence_rule: s(f, "recurrence_rule"), watchers: f.getAll("watchers").map(String).filter(Boolean),
    checklist: s(f, "checklist").split("\n").map((x) => x.trim()).filter(Boolean),
    meeting_id: s(f, "meeting_id"), issue_id: s(f, "issue_id"),
  };
  const { data, error } = await supabase.rpc("create_task", { p: payload });
  if (error) {
    const q = new URLSearchParams({ error: error.message, ...Object.fromEntries([...f.entries()].filter(([k, v]) => typeof v === "string" && k !== "watchers" && !k.startsWith("$")).map(([k, v]) => [k, String(v)])) });
    redirect(`/tasks/new?${q.toString()}`);
  }
  // Spec 5.3: warn when the task is due during the owner's approved leave.
  const { data: warn } = await supabase.rpc("leave_conflict", { p_owner: payload.owner_id, p_due: payload.due_at });
  const w = warn ? `&warn=${encodeURIComponent(String(warn))}` : "";
  const next = s(f, "return_to");
  redirect(next.startsWith("/") ? `${next}${next.includes("?") ? "&" : "?"}ok=created${w}` : `/tasks/${data}?ok=created${w}`);
}

export async function updateTask(f: FormData) {
  const id = s(f, "id");
  const supabase = await createClient();
  const { data: warn } = await supabase.rpc("leave_conflict", { p_owner: s(f, "owner_id"), p_due: fromManilaInput(s(f, "due_at")) });
  const r = await supabase.rpc("update_task", { p_id: id, p: {
    title: s(f, "title"), description: s(f, "description"), owner_id: s(f, "owner_id"), due_at: fromManilaInput(s(f, "due_at")),
    priority: s(f, "priority"), needs_approval: f.get("needs_approval") === "on", follow_up_at: fromManilaInput(s(f, "follow_up_at")),
    recurrence_rule: s(f, "recurrence_rule"), business: s(f, "business"),
  } });
  if (!r.error && warn) redirect(`/tasks/${id}?ok=saved&warn=${encodeURIComponent(String(warn))}`);
  back(id, r, "saved");
}

/**
 * The task's owner moves the due date (the team's request and the owner's answer, 14 Dec 2026; version 1.0.21). The one who
 * assigned it is told and the history keeps both dates. The one who assigned it, and a Leader, change it under "Edit task".
 */
export async function setTaskDue(f: FormData) {
  const id = s(f, "id");
  const due = fromManilaInput(s(f, "due_at"));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: warn } = user && due ? await supabase.rpc("leave_conflict", { p_owner: user.id, p_due: due }) : { data: null };
  const r = await supabase.rpc("set_task_due", { p_id: id, p_due: due });
  if (!r.error && warn) { revalidatePath(`/tasks/${id}`); redirect(`/tasks/${id}?ok=due&warn=${encodeURIComponent(String(warn))}`); }
  back(id, r, "due");
}

export async function acknowledgeTask(f: FormData) {
  const id = s(f, "id");
  back(id, await (await createClient()).rpc("acknowledge_task", { p_id: id }), "ack");
}

export async function setTaskStatus(f: FormData) {
  const id = s(f, "id");
  back(id, await (await createClient()).rpc("set_task_status", { p_id: id, p_status: s(f, "status"), p_note: s(f, "note"), p_waiting_on: s(f, "waiting_on") }), "status");
}

export async function reviewTask(f: FormData) {
  const id = s(f, "id");
  back(id, await (await createClient()).rpc("review_task", { p_id: id, p_accept: s(f, "decision") === "accept", p_reason: s(f, "reason") }), "reviewed");
}

export async function decideTaskRequest(f: FormData) {
  const id = s(f, "id");
  back(id, await (await createClient()).rpc("decide_task_request", { p_id: id, p_accept: s(f, "decision") === "accept", p_reason: s(f, "reason") }), "reviewed");
}

/** @mentions: "@Full Name" or a unique "@FirstName". */
export async function addComment(f: FormData) {
  const id = s(f, "id");
  const body = s(f, "body");
  const lower = body.toLowerCase();
  const people = await getPeople();
  const firstCount = new Map<string, number>();
  for (const p of people) { const fn = p.name.split(" ")[0].toLowerCase(); firstCount.set(fn, (firstCount.get(fn) ?? 0) + 1); }
  const mentions = people.filter((p) => {
    const full = `@${p.name.toLowerCase()}`, first = p.name.split(" ")[0].toLowerCase();
    return lower.includes(full) || (firstCount.get(first) === 1 && new RegExp(`@${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower));
  }).map((p) => p.id);
  back(id, await (await createClient()).rpc("add_task_comment", { p_id: id, p_body: body, p_mentions: mentions }), "comment");
}

export async function toggleChecklist(f: FormData) {
  const id = s(f, "id");
  back(id, await (await createClient()).rpc("set_checklist_item", { p_item: s(f, "item"), p_done: s(f, "done") === "1" }), "saved");
}

export async function addChecklistItem(f: FormData) {
  const id = s(f, "id");
  back(id, await (await createClient()).rpc("add_checklist_item", { p_task: id, p_text: s(f, "text") }), "saved");
}

export async function deleteTask(f: FormData) {
  const id = s(f, "id");
  const r = await (await createClient()).rpc("delete_task", { p_id: id });
  if (r.error) back(id, r, "");
  redirect("/tasks?ok=deleted");
}

// ------------------------------------------------------------------ files (private bucket, signed links)

const CAN_SEE: Record<string, [string, string, string]> = {
  task: ["can_see_task", "p_task", "tasks"], project: ["can_see_project", "p_project", "projects"],
  issue: ["can_see_issue", "p_issue", "issues"], meeting: ["can_see_meeting", "p_meeting", "meetings"],
  client: ["can_edit_client", "p_client", "clients"], discipline: ["can_file_discipline_files", "p_case", "hr/discipline"],
};

/** Step 1 of an upload: check access, then hand back a one-time upload link. */
export async function startUpload(entity: string, entityId: string, name: string, size: number) {
  const rule = CAN_SEE[entity];
  if (!rule || size > 20 * 1024 * 1024) return { ok: false as const, error: "File too large (max 20 MB)." };
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc(rule[0], { [rule[1]]: entityId });
  if (!allowed) return { ok: false as const, error: "Not allowed." };
  const path = `${entity}/${entityId}/${randomUUID()}-${name.replace(/[^\w.\-]+/g, "_").slice(-80)}`;
  const { data, error } = await createAdminClient().storage.from("attachments").createSignedUploadUrl(path);
  if (error || !data) return { ok: false as const, error: error?.message ?? "Upload failed." };
  return { ok: true as const, path, token: data.token };
}

/** What the database said about a file that was not saved, as one of the app's own reasons (texts: common.files.err). */
function fileError(message: string) {
  return message.startsWith("This file already") ? "stale" as const : message.startsWith("This file is not") ? "gone" as const
    : message.startsWith("File too large") ? "large" as const : message.startsWith("Not allowed") ? "denied" as const : "failed" as const;
}

/**
 * Step 2: record the uploaded file. The database lists it only when the file sits in that record's own folder and the upload
 * really arrived in storage (version 1.0.20; LESSONS L-009). A file that was not saved gives its reason back, never silence.
 */
export async function finishUpload(entity: string, entityId: string, path: string, name: string, size: number, mime: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const rule = CAN_SEE[entity];
  if (!rule) return { ok: false as const, error: "denied" as const };
  const { data: allowed } = await supabase.rpc(rule[0], { [rule[1]]: entityId });
  if (!user || !allowed) return { ok: false as const, error: "denied" as const };
  const r = await createAdminClient().rpc("add_attachment", { p_entity: entity, p_entity_id: entityId, p_path: path, p_name: name, p_size: size, p_mime: mime, p_by: user.id });
  if (r.error) {
    console.error("Uploaded file not saved:", r.error.message);
    return { ok: false as const, error: fileError(r.error.message) };
  }
  revalidatePath(`/${rule[2]}/${entityId}`);
  return { ok: true as const };
}

/**
 * Step 2 of "Upload new version": the new file takes the place of the current version; older versions are kept (version 1.0.19).
 * Whoever may add a file to the record may replace one. The database checks the rest: the file being replaced is still the
 * current version, the new file sits in that record's folder, and the upload really arrived in storage.
 */
export async function finishReplace(attachmentId: string, path: string, name: string, size: number, mime: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: att } = await supabase.from("attachments").select("entity, entity_id").eq("id", attachmentId).maybeSingle();   // only a file this person can see
  const rule = att ? CAN_SEE[att.entity] : undefined;
  if (!user || !att || !rule) return { ok: false as const, error: "gone" as const };
  const { data: allowed } = await supabase.rpc(rule[0], { [rule[1]]: att.entity_id });
  if (!allowed) return { ok: false as const, error: "denied" as const };
  const r = await createAdminClient().rpc("replace_attachment", { p_old: attachmentId, p_path: path, p_name: name, p_size: size, p_mime: mime, p_by: user.id });
  if (r.error) {
    console.error("File version not saved:", r.error.message);
    return { ok: false as const, error: fileError(r.error.message) };
  }
  revalidatePath(`/${rule[2]}/${att.entity_id}`);
  return { ok: true as const };
}

/** Opens a file through a short-lived signed link (60 s). */
export async function openAttachment(f: FormData) {
  const supabase = await createClient();
  const { data: att } = await supabase.from("attachments").select("path").eq("id", s(f, "attachment_id")).maybeSingle();
  if (!att) redirect("/tasks");
  const { data } = await createAdminClient().storage.from("attachments").createSignedUrl(att.path, 60);
  redirect(data?.signedUrl ?? "/tasks");
}
