import Image from "next/image";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ApprovalTag, ApprovalWaiting } from "@/components/ApprovalTag";
import { BusinessPill } from "@/components/BusinessPill";
import { BusinessSwitch } from "@/components/BusinessSwitch";
import { Flash } from "@/components/Flash";
import { Pill } from "@/components/Pills";
import { FOLLOW_FILTERS, inFilter, leaderDay, readStamp, type FollowFilter, type FollowReason, type FollowRow, type PersonRow, type ProjectHealth, type ProjectRow, type UpdateRow } from "@/lib/leader-day";
import type { BusinessFilter } from "@/lib/viewer";
import { nudgeTask } from "./actions";
import { SaveForm } from "@/components/SaveForm";

const card = "flex min-w-0 flex-col gap-3 rounded-[14px] border border-line bg-white p-[18px]";
const more = "min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-leaf";
const EDGE: Record<FollowReason, string> = { overdue: "border-l-danger", stale: "border-l-warn", waiting: "border-l-warn", requested: "border-l-warn", unack: "border-l-warn", review: "border-l-sage" };
const HEALTH: Record<ProjectHealth, string> = { late: "bg-danger-soft text-danger", risk: "bg-warn-soft text-warn", ok: "bg-charge-soft text-leaf", empty: "bg-company-soft text-ink-2", hold: "bg-company-soft text-ink-2" };
const HEALTH_RANK: Record<ProjectHealth, number> = { late: 0, risk: 1, ok: 2, empty: 3, hold: 4 };
/** How many lines stay open before "Show N more". */
const OPEN_FOLLOW = 8, OPEN_PROJECTS = 6, OPEN_PEOPLE = 8, OPEN_UPDATES = 6;

/**
 * My day for a Leader (spec 4.5, since version 1.0.13): everybody's work, with what needs follow-up first.
 * Leaders only: the database refuses anyone else. Managers and staff keep their own My day.
 */
export async function LeaderDayView({ business, sp }: { business: BusinessFilter; sp: { why?: string; nudged?: string; again?: string; error?: string } }) {
  const t = await getTranslations("today.l");
  const tt = await getTranslations("tasks");
  const tp = await getTranslations("projects");
  const tl = await getTranslations("levels");
  const format = await getFormatter();
  const { data: d, error } = await leaderDay(business);
  if (!d) return <Flash error={error ?? t("noData")} />;

  const s = d.sum, days = d.stale_days;
  const why = FOLLOW_FILTERS.includes(sp.why as FollowFilter) ? (sp.why as FollowFilter) : null;
  const shown = why ? d.follow.filter((f) => inFilter(f, why)) : d.follow;
  const count: Record<FollowFilter, number> = { overdue: s.overdue, stale: s.stale, waiting: s.waiting, accept: d.follow.filter((f) => inFilter(f, "accept")).length, review: s.review };
  const day = (v: string | Date) => format.dateTime(typeof v === "string" ? new Date(v) : v, { day: "numeric", month: "short" });
  const dayTime = (v: string | Date) => format.dateTime(typeof v === "string" ? new Date(v) : v, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  // The story: one verdict, then a few sentences.
  const verdict = s.overdue > 0 || s.projects_late > 0 ? "act" : s.follow > 0 || s.projects_risk > 0 ? "watch" : "good";
  const chip = { act: "bg-danger-soft text-danger", watch: "bg-warn-soft text-warn", good: "bg-charge text-forest" }[verdict];
  const parts = [
    s.overdue > 0 && t("pOverdue", { n: s.overdue }), s.stale > 0 && t("pStale", { n: s.stale, days }), s.waiting > 0 && t("pWaiting", { n: s.waiting }),
    count.accept > 0 && t("pAccept", { n: count.accept }), s.review > 0 && t("pReview", { n: s.review }),
  ].filter(Boolean) as string[];
  const lines = [
    s.follow > 0 ? t("head", { n: s.follow }) : t("headNone"),
    parts.length > 0 && t("among", { list: parts.join(t("comma")) }),
    t("team", { open: s.open, people: s.people }),
    t("finished", { week: s.done_week, today: s.done_today }),
    s.projects > 0 ? t("projects", { n: s.projects, late: s.projects_late, risk: s.projects_risk, ok: d.projects.filter((p) => p.health === "ok").length, empty: d.projects.filter((p) => p.health === "empty").length }) : t("projectsNone"),
  ].filter(Boolean) as string[];

  const tiles: { key: string; n: number; label: string; href?: string; tone: string }[] = [
    { key: "follow", n: s.follow, label: t("tFollow"), href: "/today#follow", tone: "border-t-forest" },
    { key: "overdue", n: s.overdue, label: t("tOverdue"), href: "/today?why=overdue#follow", tone: s.overdue ? "border-t-danger bg-danger-soft text-danger" : "border-t-charge" },
    { key: "stale", n: s.stale, label: t("tStale", { days }), href: "/today?why=stale#follow", tone: s.stale ? "border-t-warn bg-warn-soft text-warn" : "border-t-charge" },
    { key: "waiting", n: s.waiting, label: t("tWaiting"), href: "/today?why=waiting#follow", tone: "border-t-charge" },
    { key: "review", n: s.review, label: t("tReview"), href: "/today?why=review#follow", tone: s.review ? "border-t-leaf bg-charge-soft text-leaf" : "border-t-charge" },
    { key: "done", n: s.done_week, label: t("tDoneWeek"), tone: "border-t-charge" },
  ];

  const reasonPill = (f: FollowRow, r: FollowReason) =>
    r === "overdue" ? <Pill key={r} tone="bad" wrap>{t("rLate", { n: f.late_days ?? 0 })}</Pill>
    : r === "stale" ? <Pill key={r} tone="wait" wrap>{t("rStale", { n: f.quiet_days })}</Pill>
    : r === "waiting" ? <Pill key={r} tone="wait" wrap>{tt("waitingLabel", { what: f.waiting_on ?? "—" })}</Pill>
    : r === "requested" ? <Pill key={r} tone="wait" wrap>{tt("requested")}</Pill>
    : r === "unack" ? <Pill key={r} tone="new" wrap>{tt("notAcknowledged")}</Pill>
    : <span key={r} data-approval-waiting={f.approval === "leader" ? "leader" : "assigner"}><Pill tone="info" wrap><ApprovalWaiting own={f.approval === "leader"} name={f.assigner} /></Pill></span>;

  const followLine = (f: FollowRow) => (
    <li key={f.id} data-follow={f.ref} data-why={f.reasons.join(" ")} className={`flex flex-wrap items-start justify-between gap-3 rounded-[12px] border border-l-4 border-line bg-white p-3.5 ${EDGE[f.reasons[0]]}`}>
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1.5">
        <Link href={`/tasks/${f.id}`} className="text-[15px] font-semibold text-forest [overflow-wrap:anywhere] hover:underline">{f.title}</Link>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
          <BusinessPill business={f.business} />
          <span className="min-w-0 [overflow-wrap:anywhere]"><b className="text-forest">{f.owner ?? "—"}</b>{f.project ? ` · ${f.project}` : ""}</span>
        </span>
        <span className="flex flex-wrap gap-1.5">{f.reasons.map((r) => reasonPill(f, r))}{f.reasons[0] !== "review" && <ApprovalTag kind={f.approval} name={f.assigner} />}</span>
        <span className="text-xs text-muted [overflow-wrap:anywhere]">{tp("due", { date: dayTime(f.due_at) })}{f.reasons[0] !== "review" && ` · ${t("quietSince", { date: day(f.last_at) })}`}</span>
      </div>
      {f.can_approve && f.approval === "leader"
        ? <Link href={`/tasks/${f.id}`} data-approve className="inline-flex min-h-11 items-center rounded-[10px] bg-charge px-3.5 py-2 text-sm font-bold text-forest [overflow-wrap:anywhere]">{t("approve")}</Link>
        : (f.ask || f.asked_at) && (
        <div className="flex min-w-0 flex-col items-start gap-1">
          {f.asked_today
            ? <span data-asked className="inline-flex min-h-11 items-center rounded-[10px] bg-charge-soft px-3 py-2 text-sm font-semibold text-leaf">✓ {t("askedToday")}</span>
            : f.ask && (
              <SaveForm action={nudgeTask}>
                <input type="hidden" name="id" value={f.id} />
                <input type="hidden" name="why" value={why ?? ""} />
                <button data-nudge className="min-h-11 rounded-[10px] border border-charge-ring bg-charge-soft px-3.5 py-2 text-left text-sm font-bold text-leaf [overflow-wrap:anywhere]">{t("nudge", { name: f.ask })}</button>
              </SaveForm>
            )}
          {!f.asked_today && f.asked_at && <span className="text-xs text-muted [overflow-wrap:anywhere]">{t("askedBy", { date: day(f.asked_at), name: f.asked_by ?? "—" })}</span>}
        </div>
      )}
    </li>
  );

  // Projects, small and filed under each project owner (owner's request, 14 Dec 2026): one short line per project, its title and a small status tag.
  // Owners with a late or at-risk project come first, then by name; projects with no owner last. Inside an owner the database's order stays (late and at risk first).
  const projectLine = (p: ProjectRow) => (
    <li key={p.id} data-project={p.health} className="flex items-start justify-between gap-2 border-t border-line py-2 first:border-t-0 first:pt-0 last:pb-0">
      <Link href={`/projects/${p.id}`} className="min-w-0 text-sm font-semibold text-forest [overflow-wrap:anywhere] hover:underline">{p.name}</Link>
      <span data-project-tag className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-bold ${HEALTH[p.health]}`}>{t(`h.${p.health}`)}</span>
    </li>
  );
  const owners = [...d.projects.reduce((m, p) => m.set(p.owner ?? "", [...(m.get(p.owner ?? "") ?? []), p]), new Map<string, ProjectRow[]>())]
    .map(([owner, list]) => ({ owner, list, worst: Math.min(...list.map((p) => HEALTH_RANK[p.health])) }))
    .sort((x, y) => (x.owner === "" ? 1 : 0) - (y.owner === "" ? 1 : 0) || x.worst - y.worst || x.owner.localeCompare(y.owner));

  const stat = (key: string, n: number, label: string, tone: string) => <span className={`inline-flex items-baseline gap-1 rounded-md px-2 py-1 text-xs ${tone}`}><b data-stat={key} className="text-sm">{n}</b>{label}</span>;
  const personLine = (p: PersonRow) => (
    <li key={p.id} data-person={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0">
      <span className="flex min-w-0 flex-[1_1_220px] flex-col">
        <b className="text-[15px] [overflow-wrap:anywhere]">{p.name}</b>
        <span className="text-xs text-muted [overflow-wrap:anywhere]">{[p.dept, tl(p.level)].filter(Boolean).join(" · ")}</span>
        <span className="text-xs text-muted">{p.last_at ? t("lastAct", { date: day(p.last_at) }) : t("noAct")}</span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        {stat("open", p.open, t("cOpen"), "bg-company-soft text-ink-2")}
        {stat("overdue", p.overdue, t("cOverdue"), p.overdue ? "bg-danger-soft text-danger" : "bg-company-soft text-ink-2")}
        {stat("stale", p.stale, t("cStale"), p.stale ? "bg-warn-soft text-warn" : "bg-company-soft text-ink-2")}
        {stat("done", p.done_week, t("cDone"), p.done_week ? "bg-charge-soft text-leaf" : "bg-company-soft text-ink-2")}
      </span>
    </li>
  );

  const updateLine = (u: UpdateRow, i: number) => {
    const moved = u.kind === "moved" ? readStamp(u.detail) : null;
    const detail = u.kind === "moved" ? (moved ? t("movedTo", { date: dayTime(moved) }) : null) : u.kind === "reassigned" ? null : u.detail;
    return (
      <li key={`${u.task_id}-${u.at}-${i}`} data-update={u.kind} className="flex flex-col gap-0.5 border-t border-line py-2.5 first:border-t-0 first:pt-0">
        <span className="text-sm [overflow-wrap:anywhere]"><b>{u.who || "—"}</b> {t(`u.${u.kind}`, { name: u.detail ?? "—" })} <Link href={`/tasks/${u.task_id}`} className="font-semibold text-leaf hover:underline">{u.title}</Link></span>
        {detail && <span className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{detail}</span>}
        <span className="text-xs text-muted">{dayTime(u.at)}</span>
      </li>
    );
  };

  const fold = <T,>(list: T[], open: number, line: (x: T, i: number) => React.ReactNode, cls: string, label: (n: number) => string, hook: string) => (
    <>
      <ul className={cls}>{list.slice(0, open).map(line)}</ul>
      {list.length > open && (
        <details {...{ [hook]: list.length - open }}><summary className={more}>{label(list.length - open)}</summary>
          <ul className={`mt-2 ${cls}`}>{list.slice(open).map((x, i) => line(x, i + open))}</ul>
        </details>
      )}
    </>
  );

  return (
    <>
      <section data-leader-story data-verdict={verdict} aria-label={t("story")} className="flex flex-col gap-3 rounded-[14px] border border-charge-line bg-gradient-to-br from-charge-soft to-white p-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-leaf">{t("story")}</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${chip}`}>{t(`verdict.${verdict}`)}</span>
          </span>
          <BusinessSwitch value={business} />
        </div>
        <p className="text-[15px] leading-relaxed [overflow-wrap:anywhere]">{lines.map((line, i) => <span key={i} className={i === 0 ? "font-semibold" : ""}>{line} </span>)}</p>
      </section>

      <div className="flex flex-wrap gap-3" data-leader-tiles>
        {tiles.map((x) => {
          const body = <><span data-n className="font-display text-[30px] font-bold leading-none">{x.n}</span><span className="text-sm [overflow-wrap:anywhere]">{x.label}</span></>;
          const cls = `flex min-w-0 flex-[1_1_140px] flex-col items-start gap-1.5 rounded-[14px] border border-t-4 border-line bg-white px-4 py-3.5 ${x.tone}`;
          return x.href ? <Link key={x.key} href={x.href} data-tile={x.key} className={cls}>{body}</Link> : <div key={x.key} data-tile={x.key} className={cls}>{body}</div>;
        })}
      </div>

      <section id="follow" data-leader-follow aria-label={t("follow")} className={`${card} scroll-mt-20`}>
        <h2 className="font-display text-[17px] font-bold">{t("follow")}</h2>
        <p className="text-sm text-muted">{t("followHelp", { days })}</p>
        <p data-approval-help className="text-sm text-muted">{t("approvalHelp")}</p>
        <Flash ok={sp.nudged ? t("nudged", { name: sp.nudged }) : sp.again ? t("again", { name: sp.again }) : null} error={sp.error} />
        {d.follow.length > 0 && (
          <nav aria-label={t("filter")} className="flex flex-wrap gap-2">
            <Link href="/today#follow" aria-current={why ? undefined : "true"} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] ${why ? "border border-[#D5DCCB] bg-white font-medium text-forest" : "bg-forest font-semibold text-white"}`}>{t("f.all")}<span className={`rounded-full px-1.5 text-[11px] ${why ? "bg-company-soft" : "bg-charge text-forest"}`}>{d.follow.length}</span></Link>
            {FOLLOW_FILTERS.filter((k) => count[k] > 0).map((k) => (
              <Link key={k} href={`/today?why=${k}#follow`} data-filter={k} aria-current={why === k ? "true" : undefined} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] ${why === k ? "bg-forest font-semibold text-white" : "border border-[#D5DCCB] bg-white font-medium text-forest"}`}>{t(`f.${k}`)}<span className={`rounded-full px-1.5 text-[11px] ${why === k ? "bg-charge text-forest" : "bg-company-soft"}`}>{count[k]}</span></Link>
            ))}
          </nav>
        )}
        {shown.length === 0
          ? <div className="flex items-center gap-3.5"><Image src="/mascot/thumbs-up.png" alt="" width={56} height={56} className="h-14 w-14 flex-none object-contain" /><span className="text-sm text-muted">{d.follow.length === 0 ? t("followNone") : t("filterNone")}</span></div>
          : fold(shown, OPEN_FOLLOW, followLine, "flex flex-col gap-2", (n) => t("more", { n }), "data-follow-more")}
      </section>

      <section id="projects" data-leader-projects aria-label={t("projectsTitle")} className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-[17px] font-bold">{t("projectsTitle")}</h2><Link href="/projects" className="text-sm font-semibold text-leaf">{t("allProjects")} →</Link></div>
        <p className="text-sm text-muted">{t("projectsHelp", { days })}</p>
        {d.projects.length === 0 ? <p className="text-sm text-muted">{t("projectsNone")}</p>
          : (
            <ul className="grid grid-cols-1 items-start gap-2.5 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-3">
              {owners.map((g) => (
                <li key={g.owner} data-owner={g.owner} data-owner-n={g.list.length} className="flex min-w-0 flex-col gap-2 rounded-[12px] border border-line bg-paper p-3.5">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <b className="min-w-0 text-[15px] [overflow-wrap:anywhere]">{g.owner || t("noOwner")}</b>
                    <span className="text-xs text-muted">{t("ownerCount", { n: g.list.length })}</span>
                  </span>
                  <div className="rounded-[10px] bg-white px-3 py-2.5">{fold(g.list, OPEN_PROJECTS, projectLine, "flex flex-col", (n) => t("moreProjects", { n }), "data-projects-more")}</div>
                </li>
              ))}
            </ul>
          )}
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <section id="people" data-leader-people aria-label={t("people")} className={`${card} flex-[3_1_420px]`}>
          <h2 className="font-display text-[17px] font-bold">{t("people")}</h2>
          <p className="text-sm text-muted">{t("peopleHelp", { days })}</p>
          {fold(d.people, OPEN_PEOPLE, personLine, "flex flex-col", (n) => t("morePeople", { n }), "data-people-more")}
        </section>
        <section id="updates" data-leader-updates aria-label={t("updates")} className={`${card} flex-[2_1_320px]`}>
          <h2 className="font-display text-[17px] font-bold">{t("updates")}</h2>
          <p className="text-sm text-muted">{d.updates.length ? t("updatesHelp", { date: day(d.since) }) : t("noUpdates", { date: day(d.since) })}</p>
          {d.updates.length > 0 && fold(d.updates, OPEN_UPDATES, updateLine, "flex flex-col", (n) => t("moreUpdates", { n }), "data-updates-more")}
        </section>
      </div>
    </>
  );
}
