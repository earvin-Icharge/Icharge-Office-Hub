import { useTranslations } from "next-intl";

const base = "inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold";
const STATUS: Record<string, string> = {
  todo: "bg-company-soft text-ink-2",
  in_progress: "bg-[#DBEAFE] text-[#1E40AF]",
  waiting: "bg-[#FEF3C7] text-[#92400E]",
  done: "bg-[#DCFCE7] text-[#166534]",
  cancelled: "bg-company-soft text-muted line-through",
  overdue: "bg-danger-soft text-danger",
  new: "bg-[#E0E7FF] text-[#3730A3]",
};

const wrapping = "inline-block max-w-full rounded-xl px-2.5 py-1 text-xs leading-snug font-semibold [overflow-wrap:anywhere]";

/** `wrap`: in a narrow table column the longer texts ("New · please acknowledge") go onto two lines instead of running out of the column. */
export function TaskStatusPill({ status, overdue, unacknowledged, wrap = false }: { status: string; overdue?: boolean; unacknowledged?: boolean; wrap?: boolean }) {
  const t = useTranslations("tasks");
  const shape = wrap ? wrapping : base;
  if (overdue) return <span className={`${shape} ${STATUS.overdue}`}>{t("overdue")}</span>;
  if (unacknowledged && status === "todo") return <span className={`${shape} ${STATUS.new}`}>{t("newPleaseAck")}</span>;
  return <span className={`${shape} ${STATUS[status] ?? STATUS.todo}`}>{t(`status.${status}`)}</span>;
}

export function PriorityLabel({ priority }: { priority: string }) {
  const t = useTranslations("tasks");
  const cls = priority === "urgent" ? "text-danger font-bold" : priority === "high" ? "text-[#B45309] font-bold" : "text-muted font-semibold";
  return <span className={`text-xs ${cls}`}>{t(`priority.${priority}`)}</span>;
}

/** `wrap`: for labels that can be long (a department's full name): the text wraps onto more lines instead of running out of the page. */
export function Pill({ children, tone = "plain", wrap = false }: { children: React.ReactNode; tone?: "plain" | "new" | "wait" | "ok" | "bad" | "info"; wrap?: boolean }) {
  const c = { plain: STATUS.todo, new: STATUS.new, wait: STATUS.waiting, ok: STATUS.done, bad: STATUS.overdue, info: STATUS.in_progress }[tone];
  return <span className={`${wrap ? wrapping : base} ${c}`}>{children}</span>;
}
