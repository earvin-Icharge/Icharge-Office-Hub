// Builder screen test for version 1.0.26 (owner's request, 17 Dec 2026: "it looks very messy and hard to look for task. Add a filter."):
// the Tasks page is a table with fixed columns on a computer and a tidy card per task on smaller screens, grouped by due date
// (Overdue, Today, This week, Later, Finished and waiting for approval), with a filter row (person, project, status, priority, due,
// sort), a search that also finds the T-number and the project's name, a count line and "Clear filters".
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/task-list.mjs
// Signs in as TEST-MGR only. TEST-STF and TEST-HR are only named as the people the made-up tasks are assigned to.
// Ask the owner before switching test accounts on.
// Its made-up data: one project ("TEST list project", Test Manager's) and 8 tasks (numbers -9641 to -9648, so no real task number is
// used up, LESSONS L-037), all given by TEST-MGR. NOBODY REAL IS TOLD: the rows are put in directly, so no notice is sent, and the
// test presses only "Filters", the filter boxes, "Apply" and "Clear filters", which save nothing. Each pass removes what it made
// (L-044). CLEAN_TRIAL=1 needs no sign-in (L-017). SHOTS=<folder> saves screenshots.
import { readFileSync } from "fs";
import { admin, chromium, openExact, outsideOf, seenText, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const mgr = await testAccount("TEST-MGR"), stf = await testAccount("TEST-STF"), hr = await testAccount("TEST-HR");
const TEST_IDS = [mgr.id, stf.id, hr.id];
const who = Object.fromEntries((await must(admin.from("profiles").select("id, name, language, default_business").in("id", TEST_IDS))).map((p) => [p.id, p]));
const name = (p) => who[p].name;
const PROJECT = "TEST list project";
const REFS = { A: -9641, B: -9642, C: -9643, D: -9644, E: -9645, F: -9646, G: -9647, H: -9648 };
const ALL = Object.values(REFS);
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000, HOUR = 3600000;
// The same day and week limits as the app (Manila time; a week ends on Sunday night), worked out here, never typed (LESSONS L-053).
const manilaDay = new Date(now + 8 * HOUR).toISOString().slice(0, 10);
const todayStart = new Date(`${manilaDay}T00:00:00+08:00`).getTime(), todayEnd = todayStart + DAY;
const weekEnd = todayEnd + ((7 - new Date(now + 8 * HOUR).getUTCDay()) % 7) * DAY;
// every row names every field the table needs (LESSONS L-017)
const task = (ref, title, owner, due, more = {}) => ({ ref, title, owner_id: owner, assigned_by: mgr.id, business: "icharge", project_id: null, due_at: iso(due), priority: "normal",
  status: "todo", assign_state: "accepted", acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none",
  completion_note: null, completed_at: null, ...more });
const rows = (p) => [
  task(REFS.A, "TEST list A late", stf.id, now - 2 * DAY, { priority: "high", project_id: p }),
  task(REFS.B, "TEST list B due today", stf.id, todayEnd - 30000, { priority: "urgent", status: "in_progress" }),
  task(REFS.C, "TEST list C due tomorrow (call)", hr.id, todayEnd + HOUR),
  task(REFS.D, "TEST list D next year, waiting", hr.id, now + 400 * DAY, { priority: "low", status: "waiting", waiting_on: "TEST partner reply" }),
  task(REFS.E, "TEST list E next week", stf.id, weekEnd + 2 * DAY, { project_id: p, needs_approval: true }),
  task(REFS.F, "TEST list F finished", stf.id, now - DAY, { status: "done", needs_approval: true, approval_state: "pending", completion_note: "TEST finished", completed_at: iso(now) }),
  task(REFS.G, "TEST list G own", mgr.id, now + 3 * DAY),
  task(REFS.H, "TEST list H closed", stf.id, now - 3 * DAY, { status: "done", completion_note: "TEST closed", completed_at: iso(now - HOUR) }),
];
// Where the app must file each task of the "Assigned by me" list, by the app's own rule: finished ones last, then late, today, this week, later.
const bucket = (t) => (t.status === "done" ? "review" : new Date(t.due_at).getTime() < now ? "overdue" : new Date(t.due_at).getTime() < todayEnd ? "today" : new Date(t.due_at).getTime() < weekEnd ? "week" : "later");
const ORDER = ["overdue", "today", "week", "later", "review"];
const GIVEN = ["A", "B", "C", "D", "E", "F"];                                   // given to others and still open, or finished and waiting for approval
const ids = async () => Object.fromEntries((await must(admin.from("tasks").select("id, ref").in("ref", ALL))).map((t) => [t.ref, t.id]));
const projectId = async () => (await must(admin.from("projects").select("id").eq("name", PROJECT).eq("owner_id", mgr.id)))[0]?.id ?? null;
const setUp = async () => {
  const p = (await must(admin.from("projects").insert({ name: PROJECT, business: "icharge", owner_id: mgr.id, created_by: mgr.id, status: "active", priority: "normal", kind: "normal",
    description: null, start_date: null, due_date: null, created_at: iso(now), updated_at: iso(now) }).select("id")))[0].id;
  await must(admin.from("tasks").insert(rows(p)).select("id"));
  return p;
};
const clean = async () => {
  const mine = Object.values(await ids());
  if (mine.length) {
    await must(admin.from("notifications").delete().in("entity_id", mine).select("id"));
    await must(admin.from("reminder_log").delete().in("entity_id", mine).select("entity_id"));
    await must(admin.from("tasks").delete().in("id", mine).select("id"));          // first: a task points at its project
  }
  await must(admin.from("projects").delete().eq("name", PROJECT).eq("owner_id", mgr.id).select("id"));
};
// What the test accounts own. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).in("owner_id", TEST_IDS)),
  given: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("assigned_by", mgr.id)),
  projects: await count(admin.from("projects").select("id", { count: "exact", head: true }).eq("owner_id", mgr.id)),
});
const others = async () => count(admin.from("notifications").select("id", { count: "exact", head: true }).in("entity_id", Object.values(await ids())).not("profile_id", "in", `(${TEST_IDS.join(",")})`));
// How many tasks the "Assigned by me" tab holds for Test Manager before any filter, read from the table with the page's rule.
const inTab = async () => {
  let q = admin.from("tasks").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("assigned_by", mgr.id).neq("owner_id", mgr.id)
    .or("status.in.(todo,in_progress,waiting),and(status.eq.done,approval_state.eq.pending)");
  if (who[mgr.id].default_business !== "all") q = q.eq("business", who[mgr.id].default_business);
  return count(q);
};

await clean();
const before = await real(), stoodT = await standing("tasks"), stoodP = await standing("projects");
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  const p = await setUp();
  check("trial: the made-up project and the eight made-up tasks are there", Object.keys(await ids()).length === 8 && (await projectId()) === p);
  // Every look-up the timed run does outside the browser is run here once too, so a refused call shows before the test window (L-017).
  const n = await inTab();
  check("trial: every look-up of the timed run works without a sign-in (the tab's count, notices to others)", n >= GIVEN.length && (await others()) === 0, `${n} in the tab`);
  check("trial: the made-up tasks fall into more than one group today", new Set(rows(p).filter((t) => GIVEN.some((k) => REFS[k] === t.ref)).map(bucket)).size >= 4, GIVEN.map((k) => `${k}:${bucket(rows(p).find((t) => t.ref === REFS[k]))}`).join(" "));
  await clean();
  check("trial: the clean-up removed the tasks and the project", Object.keys(await ids()).length === 0 && (await projectId()) === null);
  const after = await real();
  check("trial: nothing of the test is left (what the test accounts own is as before)", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const b = await chromium.launch();
try {
  for (const W of [360, 1000, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = [], dialogs = [];
    pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); });
    const out = await signIn(ctx, pg, mgr);
    try {
      const p = await setUp();
      const made = rows(p), byKey = (k) => made.find((t) => t.ref === REFS[k]);
      const words = JSON.parse(readFileSync(new URL(`../../messages/${who[mgr.id].language}.json`, import.meta.url), "utf8")).tasks;   // the app's own texts, in Test Manager's language
      const total = await inTab();
      const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${n}-${W}.png`, fullPage: true }); };
      const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      const line = (k) => `li[data-task="${REFS[k]}"]`;
      const one = async (sel) => (await seenText(pg, sel)).join(" ").replace(/\s+/g, " ").trim();
      const listed = async () => (await pg.locator("li[data-task]").evaluateAll((ls) => ls.map((l) => Number(l.dataset.task)))).map((r) => Object.keys(REFS).find((k) => REFS[k] === r) ?? "?").join("");
      const counted = async () => pg.locator("[data-task-count]").evaluate((c) => `${c.dataset.n}/${c.dataset.total}`);
      const LIST = "[data-task-list], [data-task-none]", TAB = "/tasks?tab=assigned";
      // a shown part of a cell that reaches outside its own cell (a date running into the next column), named by cell
      const spill = () => pg.evaluate(() => { const o = []; for (const cell of document.querySelectorAll("li[data-task] [data-cell]")) { const C = cell.getBoundingClientRect(); if (!C.width) continue;
        for (const x of cell.querySelectorAll("*")) { const r = x.getBoundingClientRect(); if (r.width && (r.right > C.right + 1 || r.left < C.left - 1)) o.push(`${cell.dataset.cell}: ${x.textContent.slice(0, 24)}`); } } return o; });

      // ---- the list as it opens: everything given to others, in groups by due date
      await openExact(pg, TAB, "[data-task-list]");
      check(`${W} the test's own ground: the tab holds only the six made-up tasks given to others`, total === GIVEN.length, `${total}`);
      const want = ORDER.map((g) => GIVEN.filter((k) => bucket(byKey(k)) === g).sort((x, y) => new Date(byKey(x).due_at) - new Date(byKey(y).due_at))).filter((ks) => ks.length);   // inside a group: the sooner due date first
      check(`${W} "Assigned by me" lists the six tasks, late ones first and finished ones last, the sooner due date first inside a group; not the own task, not the closed one`, (await listed()) === want.flat().join(""), `${await listed()} (want ${want.flat().join("")})`);
      const groups = await pg.locator("[data-task-group]").evaluateAll((gs) => gs.map((g) => `${g.dataset.taskGroup}:${g.dataset.n}:${g.querySelectorAll("li[data-task]").length}:${g.querySelector("h2 span")?.textContent ?? ""}`));
      const wantGroups = ORDER.filter((g) => GIVEN.some((k) => bucket(byKey(k)) === g)).map((g) => { const n = GIVEN.filter((k) => bucket(byKey(k)) === g).length; return `${g}:${n}:${n}:${n}`; });
      check(`${W} the groups come in the order overdue, today, this week, later, finished; each heading's number is the number of tasks under it`, groups.join() === wantGroups.join(), groups.join(" "));
      const heads = await seenText(pg, "[data-task-group] h2");
      const labels = { overdue: words.overdue, today: words.list.today, week: words.list.week, later: words.list.later, review: words.list.review };
      check(`${W} the group headings are in the app's own words`, heads.map((h) => h.replace(/\s*\d+\s*$/, "").trim()).join("|") === ORDER.filter((g) => GIVEN.some((k) => bucket(byKey(k)) === g)).map((g) => labels[g]).join("|"), heads.join(" | ").replace(/\n/g, " "));
      check(`${W} the count line says the number of tasks listed, and no "of" while no filter is on`, (await counted()) === `${total}/${total}` && (await one("[data-task-count]")).includes(String(total)) && await pg.locator("li[data-task]").count() === total && await pg.locator("[data-task-clear]").count() === 0, `${await counted()} "${await one("[data-task-count]")}"`);

      // ---- one fixed place for each fact
      const wide = W >= 1280;
      const headShown = await pg.locator("[data-task-head]").isVisible();
      if (wide) {
        const starts = await pg.locator("li[data-task]").evaluateAll((ls) => [...new Set(ls.map((l) => [...l.querySelectorAll("[data-cell]")].map((c) => Math.round(c.getBoundingClientRect().left)).join("/")))]);
        const headStarts = await pg.locator("[data-task-head] span").evaluateAll((ss) => ss.map((s) => Math.round(s.getBoundingClientRect().left)).join("/"));
        check(`${W} computer: a heading line with six columns, and every task has its six facts under those headings`, headShown && starts.length === 1 && starts[0] === headStarts && starts[0].split("/").length === 6, `${starts.join(" ; ")} vs ${headStarts}`);
        check(`${W} computer: the heading line names the columns in the app's own words`, (await one("[data-task-head]")) === [words.list.colTask, words.owner, words.project, words.due, words.f.priority, words.list.colStatus].join(" "), await one("[data-task-head]"));
        check(`${W} computer: line A names the person and the project without a label (the heading says what they are)`, (await one(`${line("A")} [data-cell="who"]`)) === name(stf.id) && (await one(`${line("A")} [data-cell="project"]`)) === PROJECT, `${await one(`${line("A")} [data-cell="who"]`)} / ${await one(`${line("A")} [data-cell="project"]`)}`);
        check(`${W} computer: a task without a project shows a dash in the Project column`, (await one(`${line("B")} [data-cell="project"]`)) === "—");
      } else {
        check(`${W} smaller screen: no heading line; each card labels the person and the project in the app's own words`, !headShown && (await one(`${line("A")} [data-cell="who"]`)) === `${words.owner}${words.list.colon}${name(stf.id)}`.trim() && (await one(`${line("A")} [data-cell="project"]`)) === `${words.project}${words.list.colon}${PROJECT}`, `${await one(`${line("A")} [data-cell="who"]`)} / ${await one(`${line("A")} [data-cell="project"]`)}`);
        check(`${W} smaller screen: a task without a project shows no project line`, !(await pg.locator(`${line("B")} [data-cell="project"]`).isVisible()));
      }
      check(`${W} line A shows its T-number, line D what it waits on, line E its approval tag, line F that it waits for approval`,
        (await one(`${line("A")} [data-task-ref]`)) === `T-${REFS.A}` && (await one(`${line("D")} [data-row-waiting]`)) === words.waitingLabel.replace("{what}", "TEST partner reply")
        && await pg.locator(`${line("E")} [data-approval="assigner"]`).count() === 1 && (await seenText(pg, `${line("F")} [data-approval-waiting="assigner"]`)).length === 1, `${await one(`${line("A")} [data-task-ref]`)} / ${await one(`${line("D")} [data-row-waiting]`)}`);
      const year = new Date(now + 400 * DAY + 8 * HOUR).getUTCFullYear();
      check(`${W} a due date in another year shows the year`, (await one(`${line("D")} [data-cell="due"]`)).includes(String(year)) && !(await one(`${line("C")} [data-cell="due"]`)).includes(String(year)), await one(`${line("D")} [data-cell="due"]`));
      const sp = await spill();
      check(`${W} every fact stays inside its own place and inside the list; nothing scrolls sideways`, sp.length === 0 && (await outsideOf(pg, "li[data-task] [data-cell]", "[data-task-list]")).length === 0 && !(await sideways()), sp.join(" | "));
      await shot("tasks-list");

      if (W !== 1000) {   // the in-between width checks the layout only (LESSONS L-010); the filters are checked at phone and computer size
        // ---- the filter boxes
        const BOXES = "[data-filter-boxes]", TOGGLE = "[data-filter-toggle]", FORM = "form[data-task-filters]";
        if (W < 900) {
          check(`${W} phone: the filter boxes are folded behind a "Filters" button`, !(await pg.locator(BOXES).isVisible()) && (await one(`${TOGGLE} [data-filter-label]`)) === words.list.filters, await one(`${TOGGLE} [data-filter-label]`));
          await pg.locator(TOGGLE).click();
          await pg.locator(BOXES).waitFor({ state: "visible", timeout: 10000 });
        } else check(`${W} computer: the filter boxes are always shown, with no "Filters" button`, await pg.locator(BOXES).isVisible() && !(await pg.locator(TOGGLE).isVisible()));
        check(`${W} the filter row stays inside the card`, (await outsideOf(pg, `${FORM} select, ${FORM} input[type=search], ${FORM} button`, FORM)).length === 0 && !(await sideways()));
        // every choice of every box must fit the box, not only the one shown now (a box set to its longest choice was cut: LESSONS L-010)
        const cutOf = () => pg.evaluate((form) => { const o = [], c = document.createElement("canvas").getContext("2d");
          for (const el of document.querySelectorAll(`${form} select`)) { const s = getComputedStyle(el); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
            const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 20;
            for (const op of el.options) { const w = c.measureText(op.text).width; if (w > room + 2) o.push(`${el.name} "${op.text}" needs ${Math.round(w)} has ${Math.round(room)}`); } }
          return o; }, FORM);
        const cut = await cutOf();
        check(`${W} every choice of every filter box fits its box`, cut.length === 0, cut.join(" | "));
        if (W === 1280) {
          // the sizes in between, right at the points where the number of boxes per line changes
          for (const mid of [560, 700, 899, 900, 1279]) {
            await pg.setViewportSize({ width: mid, height: 800 });
            if (!(await pg.locator(BOXES).isVisible())) await pg.locator(TOGGLE).click();
            await pg.locator(BOXES).waitFor({ state: "visible", timeout: 10000 });
            const at = await cutOf();
            check(`${mid} every choice of every filter box fits its box; the row stays inside the card`, at.length === 0 && (await outsideOf(pg, `${FORM} select, ${FORM} input[type=search], ${FORM} button`, FORM)).length === 0 && !(await sideways()), at.join(" | "));
          }
          await pg.setViewportSize({ width: W, height: 800 });
          // proof that this check sees the fault it is for: boxes forced too narrow for any wording, in any language, must be reported
          await pg.evaluate((q) => { document.querySelector(q).style.gridTemplateColumns = "repeat(6, 70px)"; }, BOXES);
          const forced = await cutOf();
          check(`${W} the check itself reports cut choices when the boxes are forced too narrow`, forced.length > 0, `${forced.length}`);
          await pg.evaluate((q) => { document.querySelector(q).style.gridTemplateColumns = ""; }, BOXES);
        }
        await shot("tasks-filters-open");
        // the person box offers only the people who have a task on this tab
        await pg.locator(`${FORM} button[aria-haspopup=listbox]`).first().click();
        const offered = await seenText(pg, `${FORM} [role=listbox] [role=option]`);
        check(`${W} the "Assigned to" box offers "anyone" and the two people who have a task here, by name`, offered.map((o) => o.trim()).join("|") === [words.list.anyone, ...[name(stf.id), name(hr.id)].sort((a, c) => a.localeCompare(c))].join("|"), offered.join("|").replace(/\n/g, ""));
        await pg.locator(`${FORM} [role=listbox] [role=option]`, { hasText: name(stf.id) }).click();
        await pg.locator(`${FORM} select[name=priority]`).selectOption("high");
        await Promise.all([pg.waitForURL((u) => u.searchParams.get("who") === stf.id, { timeout: 20000 }), pg.locator("[data-task-apply]").click()]);
        await pg.waitForSelector(`${line("A")}`, { timeout: 20000 });
        check(`${W} chosen in the boxes and "Apply" pressed: Test Staff and High leave only task A; the count says 1 of ${total}`, (await listed()) === "A" && (await counted()) === `1/${total}` && new URL(pg.url()).searchParams.get("priority") === "high", `${await listed()} ${await counted()}`);
        check(`${W} the boxes keep what was chosen, and the fold says how many filters are on`, (await pg.locator(`${FORM} select[name=priority]`).inputValue()) === "high" && (await pg.locator(`${FORM} input[name=who]`).inputValue()) === stf.id
          && await pg.locator(BOXES).isVisible() && (W >= 900 || (await one(`${TOGGLE} [data-filter-label]`)) === words.list.filtersOn.replace("{n}", "2")), W < 900 ? await one(`${TOGGLE} [data-filter-label]`) : "");
        await shot("tasks-filtered");
        await Promise.all([pg.waitForURL((u) => u.search === "?tab=assigned", { timeout: 20000 }), pg.locator("[data-task-clear]").click()]);
        await pg.waitForSelector(line("F"), { timeout: 20000 });
        check(`${W} "Clear filters" brings the whole list back`, (await listed()).length === total && (await counted()) === `${total}/${total}`, await listed());

        // ---- each filter by its address (the same address the boxes make)
        const filtered = async (query, wantKeys, what) => {
          await openExact(pg, `${TAB}&${query}`, LIST);
          const got = await listed(), n = wantKeys.length;
          check(`${W} ${what}`, got.split("").sort().join("") === wantKeys.split("").sort().join("") && (await counted()) === `${n}/${total}` && await pg.locator("[data-task-clear]").count() === 1, `${got || "none"} ${await counted()}`);
        };
        const dueKeys = (f) => GIVEN.filter((k) => { const t = byKey(k), d = new Date(t.due_at).getTime(); return f === "overdue" ? t.status !== "done" && d < Date.now() : f === "today" ? d >= todayStart && d < todayEnd : f === "week" ? d >= todayStart && d < weekEnd : d >= weekEnd && d < weekEnd + 7 * DAY; }).join("");
        await filtered(`who=${stf.id}`, "ABEF", `person: only Test Staff's tasks`);
        await filtered(`who=${hr.id}`, "CD", `person: only Test HR's tasks`);
        await filtered("status=waiting", "D", "status Waiting: only the waiting task");
        await filtered("status=review", "F", "status Waiting for approval: only the finished task");
        await filtered("status=in_progress", "B", "status In progress: only the started task");
        await filtered("priority=urgent", "B", "priority Urgent: only the urgent task");
        await filtered("priority=low", "D", "priority Low: only the low one");
        await filtered("due=overdue", dueKeys("overdue"), "due Overdue: only the late task, not the finished one");
        await filtered("due=today", dueKeys("today"), "due Today: what is due today");
        await filtered("due=week", dueKeys("week"), "due This week: from today to Sunday night");
        await filtered("due=next", dueKeys("next"), "due Next week: the seven days after that");
        await filtered(`project=${p}`, "AE", "project: only the tasks of the made-up project");
        await filtered("project=none", "BCDF", `project "No project": only tasks without one`);
        await filtered(`who=${stf.id}&project=${p}&priority=normal`, "E", "three filters together narrow to one task");
        await filtered("q=list+D", "D", "search by a word of the title");
        await filtered(`q=T-${REFS.B}`, "B", "search by the T-number");
        await filtered("q=TEST+list+project", "AE", "search by the project's name");
        await filtered("q=year%2C+waiting", "D", "search with a comma in it finds the title with that comma");
        await filtered("q=tomorrow+%28call%29", "C", "search with brackets in it finds the title with those brackets");
        await filtered("q=%25", "", "a search for a wildcard sign alone finds nothing, not everything");
        await filtered(`q=zz%2C%29%22no+such+task`, "", "a search with commas, brackets and quotes is taken as plain text");
        check(`${W} when nothing matches the page says so in the app's own words`, (await one("[data-task-none]")) === words.list.noneFiltered, await one("[data-task-none]"));
        check(`${W} an unknown filter value in the address is taken as "not chosen"`, await (async () => { await openExact(pg, `${TAB}&status=zzz&due=zzz&who=zzz&project=zzz&priority=zzz&sort=zzz`, LIST); return (await listed()).length === total && (await counted()) === `${total}/${total}`; })());

        // ---- sorting
        await openExact(pg, `${TAB}&sort=priority`, "[data-task-list]");
        const rank = { urgent: 0, high: 1, normal: 2, low: 3 };
        const wantP = [...GIVEN].sort((x, y) => rank[byKey(x).priority] - rank[byKey(y).priority] || new Date(byKey(x).due_at) - new Date(byKey(y).due_at)).join("");
        check(`${W} sorted by priority: urgent first, then by due date; no group headings`, (await listed()) === wantP && await pg.locator("[data-task-group] h2").count() === 0, `${await listed()} (want ${wantP})`);

        // ---- the other tabs
        await openExact(pg, "/tasks?tab=mine&q=TEST+list", "[data-task-list]");
        check(`${W} My tasks: the own task; its person is the one who assigned it`, (await listed()) === "G" && (await one(`${line("G")} [data-row-who="from"]`)) === name(mgr.id)
          && (wide ? (await one("[data-task-head]")).includes(words.assignedBy) : (await one(`${line("G")} [data-cell="who"]`)) === `${words.assignedBy}${words.list.colon}${name(mgr.id)}`), await one(`${line("G")} [data-cell="who"]`));
        await openExact(pg, "/tasks?tab=done&q=TEST+list", "[data-task-list]");
        const doneBoxes = await pg.locator("form[data-task-filters] select").evaluateAll((ss) => ss.map((s) => `${s.name}:${[...s.options].map((o) => o.value).join(",")}`));
        check(`${W} Done: the closed task and the finished one, newest first; the status box offers Done and Cancelled; no due or sort box`, (await listed()) === "FH" && doneBoxes.join(" ") === "status:,done,cancelled priority:,urgent,high,normal,low" && await pg.locator("[data-task-group] h2").count() === 0, `${await listed()} ${doneBoxes.join(" ")}`);
        check(`${W} Done tab: everything stays inside; nothing scrolls sideways`, (await spill()).length === 0 && !(await sideways()));
      }
      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join());
      check(`${W} no page errors`, errors.length === 0, errors.join(" | "));
      check(`${W} nobody but the test accounts got a notice about the made-up tasks`, (await others()) === 0);
    } finally {
      await clean();
      console.log(`${W} made-up tasks and project removed`);
      await out(); await ctx.close();
    }
  }
} finally { await b.close(); await clean(); }

const after = await real();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what the test accounts own is as before", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
const tNow = sinceThen(stoodT, await standing("tasks")), pNow = sinceThen(stoodP, await standing("projects"));
if (tNow.changed || pNow.changed) { console.log(`RUN AGAIN: ${tNow.changed} real task(s) and ${pNow.changed} real project(s) were changed by someone while the test ran; the test only adds and removes its own made-up rows.`); process.exit(2); }
check("every real task and project that stood before the test stands unchanged", true, `added by real people meanwhile: ${tNow.added} task(s), ${pNow.added} project(s)`);
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
