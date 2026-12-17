import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileList, type FileRow } from "@/components/FileList";
import { FileUpload } from "@/components/FileUpload";

export type TaskFileRow = FileRow & { task_id: string };
type TaskLine = { id: string; ref: number; title: string; status: string };

const card = "flex flex-col gap-3 rounded-[14px] border border-line bg-white p-[18px]";
const sub = "text-xs font-bold uppercase tracking-wide text-muted";

/**
 * The Files card of a project (version 1.0.27, owner's request): the files uploaded on the project itself, and under them
 * the files uploaded on the project's tasks, filed under their task. A task's file is uploaded once, on the task, and shows
 * here by itself; nothing is copied. The person sees a task's files here only when that person can see the task (the
 * database decides, see `project_task_files`). A new version of a task's file is uploaded on the task, so it stays clear
 * which task a file belongs to; that is also what the hint under "Upload file" suggests when the project has tasks.
 */
export async function ProjectFiles({ projectId, files, taskFiles, taskFilesFailed, tasks, names }: {
  projectId: string;
  files: FileRow[];
  taskFiles: TaskFileRow[];
  /** The task files could not be read: say so instead of showing an empty list. */
  taskFilesFailed: boolean;
  /** The project's tasks this person can see, in the order of the page's task list. */
  tasks: TaskLine[];
  names: Map<string, string>;
}) {
  const t = await getTranslations("projects");
  const byTask = new Map<string, FileRow[]>();
  for (const f of taskFiles) byTask.set(f.task_id, [...(byTask.get(f.task_id) ?? []), f]);
  const withFiles = tasks.filter((x) => byTask.has(x.id));
  const open = (x: TaskLine) => x.status !== "done" && x.status !== "cancelled";
  const pick = [...tasks.filter(open), ...tasks.filter((x) => !open(x))];   // tasks still being worked on first
  const taskLine = (x: TaskLine) => (<><span className="font-normal text-muted">T-{x.ref}</span> {x.title}</>);

  return (
    <section className={card} aria-label={t("files")} data-project-files>
      <h2 className="text-base font-bold">{t("files")}</h2>
      <div className="flex flex-col gap-3" data-files-here>
        <h3 className={sub}>{t("filesHere")}</h3>
        <FileList entity="project" entityId={projectId} files={files} names={names} canReplace empty={t("noProjectFiles")} />
        <FileUpload entity="project" entityId={projectId} />
        {tasks.length > 0 && (
          <div className="flex flex-col gap-2 rounded-[10px] bg-charge-soft px-3 py-2.5" data-task-upload-hint>
            <p className="text-sm">{t("fileHint")}</p>
            <details data-task-upload-pick={pick.length}>
              <summary className="w-fit cursor-pointer text-sm font-semibold text-leaf">{t("fileHintPick")}</summary>
              <ul className="mt-2 flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                {pick.map((x) => (
                  <li key={x.id} className="min-w-0">
                    <Link href={`/tasks/${x.id}#files`} data-upload-on-task={x.ref} className="text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:underline">{taskLine(x)}</Link>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}
      </div>
      {(withFiles.length > 0 || taskFilesFailed) && (
        <div className="flex flex-col gap-3 border-t border-line pt-3" data-files-from-tasks={withFiles.length}>
          <h3 className={sub}>{t("filesFromTasks")}</h3>
          {taskFilesFailed
            ? <p role="alert" className="text-sm text-danger" data-task-files-error>{t("taskFilesError")}</p>
            : <p className="text-xs text-muted">{t("filesFromTasksNote")}</p>}
          {withFiles.map((x) => (
            <div key={x.id} className="flex min-w-0 flex-col gap-2" data-task-files={x.ref}>
              <Link href={`/tasks/${x.id}#files`} data-task-files-link className="w-fit text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:underline">{taskLine(x)}</Link>
              <div className="flex min-w-0 flex-col gap-3 border-l-2 border-line pl-3">
                <FileList entity="task" entityId={x.id} files={byTask.get(x.id) ?? []} names={names} canReplace={false} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
