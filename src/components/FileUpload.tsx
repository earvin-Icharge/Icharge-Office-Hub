"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { finishReplace, finishUpload, startUpload } from "@/app/(app)/tasks/actions";

export type FileEntity = "task" | "project" | "issue" | "meeting" | "client" | "discipline";

/** Uploads straight to the private bucket with a one-time link (max 20 MB). */
export function FileUpload({ entity, entityId }: { entity: FileEntity; entityId: string }) {
  const t = useTranslations("tasks");
  const tf = useTranslations("common.files");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(undefined);
    const start = await startUpload(entity, entityId, file.name, file.size);
    if (!start.ok) { setError(start.error); setBusy(false); return; }
    const { error: upErr } = await createClient().storage.from("attachments").uploadToSignedUrl(start.path, start.token, file, { contentType: file.type || undefined });
    if (upErr) { setError(upErr.message); setBusy(false); return; }
    const done = await finishUpload(entity, entityId, start.path, file.name, file.size, file.type);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (!done.ok) { setError(tf(`err.${done.error}`)); return; }   // not listed: say why (the file did not arrive, or no access)
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1.5" data-file-add data-busy={busy ? "" : undefined}>
      <label className="inline-flex h-10 w-fit cursor-pointer items-center rounded-[10px] border border-field bg-white px-4 text-sm font-semibold">
        {busy ? t("uploading") : t("upload")}
        <input ref={input} type="file" className="sr-only" disabled={busy} onChange={onPick} />
      </label>
      {error && <p role="alert" data-file-error className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/**
 * "Upload new version" on one file (version 1.0.19): the picked file takes that file's place, so there is one current file
 * and no copies side by side. The older version is kept and stays in the fold under the file.
 */
export function FileReplace({ entity, entityId, attachmentId }: { entity: FileEntity; entityId: string; attachmentId: string }) {
  const t = useTranslations("common.files");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const stop = (why: "stale" | "gone" | "large" | "denied" | "failed") => { setError(t(`err.${why}`)); setBusy(false); if (input.current) input.current.value = ""; };
    setBusy(true);
    setError(undefined);
    if (file.size > 20 * 1024 * 1024) return stop("large");
    try {
      const start = await startUpload(entity, entityId, file.name, file.size);
      if (!start.ok) return stop("denied");
      const { error: upErr } = await createClient().storage.from("attachments").uploadToSignedUrl(start.path, start.token, file, { contentType: file.type || undefined });
      if (upErr) { console.error("New file version: upload failed:", upErr.message); return stop("failed"); }
      const done = await finishReplace(attachmentId, start.path, file.name, file.size, file.type);
      if (!done.ok) return stop(done.error);
    } catch (err) {
      console.error("New file version: not saved:", err);
      return stop("failed");
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1" data-file-replace data-busy={busy ? "" : undefined}>
      <label className="inline-flex h-9 w-fit cursor-pointer items-center rounded-[10px] border border-field bg-white px-3 text-xs font-semibold">
        {busy ? t("replacing") : t("replace")}
        <input ref={input} type="file" className="sr-only" disabled={busy} onChange={onPick} />
      </label>
      {error && <p role="alert" data-file-error className="text-sm text-danger">{error}</p>}
    </div>
  );
}
