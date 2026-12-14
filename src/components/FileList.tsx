import { getFormatter, getTranslations } from "next-intl/server";
import { openAttachment } from "@/app/(app)/tasks/actions";
import { FileReplace, type FileEntity } from "./FileUpload";

/** The fields a page reads for its file list: every version of every file on the record. */
export const FILE_COLS = "id, name, size_bytes, created_at, file_key, version, superseded_at, uploaded_by";
export type FileRow = { id: string; name: string; size_bytes: number; created_at: string; file_key: string; version: number; superseded_at: string | null; uploaded_by: string | null };

/**
 * The files on a record (version 1.0.19, owner's choice): one line per file, showing its current version. "Upload new version"
 * puts an edited copy in the file's place, so there is one current file instead of copies side by side; the older versions
 * are kept in a fold under the file and can still be opened.
 */
export async function FileList({ entity, entityId, files, names, canReplace, empty }: {
  entity: FileEntity;
  entityId: string;
  files: FileRow[];
  /** Who uploaded: person id to name. */
  names: Map<string, string>;
  /** Whoever may add a file to the record may replace one. */
  canReplace: boolean;
  /** Text for "no files yet", where the page shows one. */
  empty?: string;
}) {
  const t = await getTranslations("common.files");
  const format = await getFormatter();
  const byFile = new Map<string, FileRow[]>();
  for (const f of files) byFile.set(f.file_key, [...(byFile.get(f.file_key) ?? []), f]);
  const first = (vs: FileRow[]) => vs.reduce((a, b) => (a.created_at < b.created_at ? a : b)).created_at;
  const list = [...byFile.values()].sort((a, b) => first(a).localeCompare(first(b))).map((vs) => [...vs].sort((a, b) => b.version - a.version));   // a file keeps its place in the list; newest version first
  if (list.length === 0) return empty ? <p className="text-sm text-muted">{empty}</p> : null;
  const meta = (f: FileRow) => [
    format.dateTime(new Date(f.created_at), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }),
    `${Math.max(1, Math.round(f.size_bytes / 1024))} KB`,
    f.uploaded_by ? names.get(f.uploaded_by) : undefined,
  ].filter(Boolean).join(" · ");
  const openCls = "text-left text-sm font-semibold text-leaf [overflow-wrap:anywhere] hover:underline";

  return (
    <>
      <ul className="flex flex-col gap-3" data-file-list>
        {list.map(([cur, ...old]) => (
          <li key={cur.file_key} data-file={cur.id} data-file-version={cur.version} className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <form action={openAttachment} className="min-w-0"><input type="hidden" name="attachment_id" value={cur.id} />
                <button data-file-open className={openCls}>{cur.name}</button>
              </form>
              {cur.version > 1 && <span data-file-tag className="flex-none rounded-full bg-charge-soft px-2 py-0.5 text-[11px] font-bold text-leaf">{t("version", { n: cur.version })}</span>}
            </div>
            <p className="text-xs text-muted" data-file-meta>{meta(cur)}</p>
            {canReplace && cur.superseded_at === null && <FileReplace entity={entity} entityId={entityId} attachmentId={cur.id} />}
            {old.length > 0 && (
              <details data-file-older={old.length}>
                <summary className="w-fit cursor-pointer text-xs font-semibold text-leaf">{t("older", { n: old.length })}</summary>
                <ul className="mt-1 flex flex-col gap-2 border-l-2 border-line pl-3">
                  {old.map((o) => (
                    <li key={o.id} data-file-old={o.version} className="flex min-w-0 flex-col gap-0.5">
                      <form action={openAttachment} className="min-w-0"><input type="hidden" name="attachment_id" value={o.id} />
                        <button data-file-open className={openCls}>{o.name}</button>
                      </form>
                      <p className="text-xs text-muted">{t("version", { n: o.version })} · {meta(o)}</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
      {canReplace && <p className="text-xs text-muted" data-file-help>{t("help")}</p>}
    </>
  );
}
