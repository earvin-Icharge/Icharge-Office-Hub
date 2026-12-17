"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

type Project = { id: string; name: string; business: string };
const BUSINESSES = ["icharge", "iscreen", "company"] as const;

/**
 * The Project and Business boxes of the New task form (version 1.0.25, owner's answer "Task choice wins", 17 Dec 2026).
 * Choosing a project fills the Business box with the project's business; the person can still change it, and the chosen
 * business is what the task is saved with. A line under the box says where the task will be filed, so nothing is changed
 * without a word (before 1.0.25 the choice was dropped when a project was chosen).
 */
export function ProjectBusiness({ projects, project, business, labelCls, fieldCls }: {
  projects: Project[]; project: string; business: string; labelCls: string; fieldCls: string;
}) {
  const t = useTranslations("tasks");
  const tb = useTranslations("business");
  const [pid, setPid] = useState(project);
  const [biz, setBiz] = useState(business);
  const ofProject = projects.find((p) => p.id === pid)?.business ?? null;

  return (
    <>
      <label className={labelCls}>{t("f.project")}
        <select name="project_id" value={pid} className={fieldCls} data-task-project
          onChange={(e) => {
            const next = e.target.value;
            setPid(next);
            const b = projects.find((p) => p.id === next)?.business;
            if (b) setBiz(b);   // a chosen project fills the Business box; "No project" leaves the choice as it is
          }}>
          <option value="">{t("f.noProject")}</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className={labelCls}>{t("f.business")}
        <select name="business" value={biz} onChange={(e) => setBiz(e.target.value)} className={fieldCls} data-task-business>
          <option value="">{t("f.choose")}</option>
          {BUSINESSES.map((b) => <option key={b} value={b}>{tb(b)}</option>)}
        </select>
        {ofProject && (BUSINESSES as readonly string[]).includes(ofProject) && (
          <span className="text-xs font-normal text-muted" data-business-note={biz === ofProject || !biz ? "project" : "own"}>
            {biz === ofProject || !biz
              ? t("f.businessFromProject")
              : t("f.businessDiffers", { business: tb(biz as (typeof BUSINESSES)[number]), project: tb(ofProject as (typeof BUSINESSES)[number]) })}
          </span>
        )}
      </label>
    </>
  );
}
