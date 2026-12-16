import { useTranslations } from "next-intl";

/**
 * Who checks and approves a task when it is done (owner's answer, 16 Dec 2026, version 1.0.22):
 * nobody (a normal task), a Leader (the owner made the task for themselves) or the one who assigned it.
 * The database decides with the same rule (task_approvers).
 */
export type ApprovalKind = "none" | "leader" | "assigner";

export function approvalKind(t: { needs_approval: boolean; owner_id: string; assigned_by: string }): ApprovalKind {
  return !t.needs_approval ? "none" : t.owner_id === t.assigned_by ? "leader" : "assigner";
}

/** The tag on a task that needs approval when done. A normal task gets no tag. The text wraps, a person's name can be long. */
export function ApprovalTag({ kind, name }: { kind: ApprovalKind; name: string | null | undefined }) {
  const t = useTranslations("tasks");
  if (kind === "none") return null;
  return (
    <span data-approval={kind} className="inline-block max-w-full rounded-xl bg-charge-soft px-2.5 py-1 text-xs leading-snug font-semibold text-leaf ring-1 ring-charge-ring [overflow-wrap:anywhere]">
      {kind === "leader" ? t("approvalLeader") : t("approvalBy", { name: name ?? "—" })}
    </span>
  );
}

/** The words for a finished task that waits for approval: by a Leader (own task) or by the one who assigned it. */
export function ApprovalWaiting({ own, name }: { own: boolean; name: string | null | undefined }) {
  const t = useTranslations("tasks");
  return <>{own ? t("reviewPendingLeader") : t("reviewPending", { name: name ?? "—" })}</>;
}
