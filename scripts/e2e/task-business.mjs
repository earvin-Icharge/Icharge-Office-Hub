// Builder screen test for version 1.0.25 (owner's report and answer "Task choice wins", 17 Dec 2026): on the New task form a chosen
// project fills the Business box, the person can change it, and a line under the box says where the task will be filed; "Edit task"
// has a Business box, and the task history keeps the old and the new business.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/task-business.mjs
// Signs in as TEST-MGR only (ask the owner before switching it on).
// Its made-up data: one iCharge project "TEST business project" and one task in it (number -9631, so no real task number is used up,
// LESSONS L-037), both owned by TEST-MGR. NOBODY REAL IS TOLD: the task is given by Test Manager to Test Manager.
// For the time of the test, Test Manager's own business switch is set to iScreen (and put back at the end of each pass): the project is
// an iCharge project, so a Business box that shows iCharge can only have it from the project, never from the person's own switch.
// THE NEW TASK FORM IS NOT SENT: sending it would take the next real task number. The test reads what the form would send (project
// and business); that a task is then saved with the chosen business is proven by the database trial scripts/db-tests/task-business.sql.
// The "Edit task" save is pressed for real, on the made-up task. Each pass removes what it made (L-044).
// CLEAN_TRIAL=1 needs no sign-in: it proves the set-up, every look-up of the timed run and the clean-up (L-017).
import { readFileSync } from "fs";
import { admin, chromium, clickAndWaitResult, openExact, outsideOf, redrawn, seenText, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const mgr = await testAccount("TEST-MGR");
const REF = -9631, PROJECT = "TEST business project";
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
const START = (await must(admin.from("profiles").select("default_business").eq("id", mgr.id).single())).default_business;   // put back by clean()
const me = async () => (await must(admin.from("profiles").select("name, language, default_business").eq("id", mgr.id).single()));
const texts = (language) => JSON.parse(readFileSync(new URL(`../../messages/${language}.json`, import.meta.url), "utf8"));   // the app's own texts
const projectId = async () => (await must(admin.from("projects").select("id").eq("name", PROJECT).eq("owner_id", mgr.id)))[0]?.id ?? null;
const taskRow = async () => (await must(admin.from("tasks").select("id, business, project_id, owner_id, assigned_by, status").eq("ref", REF)))[0] ?? null;
// every row names every field the table needs (LESSONS L-017)
const setUp = async () => {
  await must(admin.from("profiles").update({ default_business: "iscreen" }).eq("id", mgr.id).select("id"));
  const p = (await must(admin.from("projects").insert({ name: PROJECT, business: "icharge", owner_id: mgr.id, created_by: mgr.id, status: "active", priority: "normal", kind: "normal",
    description: null, start_date: null, due_date: null, created_at: iso(now), updated_at: iso(now) }).select("id")))[0].id;
  await must(admin.from("tasks").insert({ ref: REF, title: "TEST business task", owner_id: mgr.id, assigned_by: mgr.id, business: "icharge", project_id: p, due_at: iso(now + 5 * DAY),
    status: "todo", assign_state: "accepted", acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none",
    completion_note: null, completed_at: null }).select("id"));
  return p;
};
const clean = async () => {
  await must(admin.from("profiles").update({ default_business: START }).eq("id", mgr.id).select("id"));   // as it was before the test
  const t = await taskRow();
  if (t) {
    await must(admin.from("notifications").delete().eq("entity_id", t.id).select("id"));
    await must(admin.from("reminder_log").delete().eq("entity_id", t.id).select("entity_id"));
    await must(admin.from("tasks").delete().eq("id", t.id).select("id"));            // first: a task points at its project
  }
  await must(admin.from("projects").delete().eq("name", PROJECT).eq("owner_id", mgr.id).select("id"));
};
// What the test account owns. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("owner_id", mgr.id)),
  given: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("assigned_by", mgr.id)),
  projects: await count(admin.from("projects").select("id", { count: "exact", head: true }).eq("owner_id", mgr.id)),
  ownSwitch: (await me()).default_business,
});
const others = async (taskId) => count(admin.from("notifications").select("id", { count: "exact", head: true }).eq("entity_id", taskId).neq("profile_id", mgr.id));

await clean();
const before = await real(), stood = { tasks: await standing("tasks"), projects: await standing("projects") };   // the real rows that stand now must stand unchanged at the end
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  const p = await setUp(), t = await taskRow();
  check("trial: the made-up project and its task are there, the task filed under iCharge, and Test Manager's own switch is on iScreen", !!p && t?.project_id === p && t.business === "icharge" && (await me()).default_business === "iscreen");
  // Every look-up the timed run does outside the browser is run here once too, so a refused call shows before the test window (L-017).
  const m = await me(), w = texts(m.language);
  check("trial: every look-up of the timed run works without a sign-in (the account's language and switch, the app's texts, notices to others)",
    ["en", "zh-Hans"].includes(m.language) && typeof w.tasks.f.businessFromProject === "string" && typeof w.tasks.f.businessDiffers === "string" && typeof w.tasks.h.business === "string"
    && typeof w.business.iscreen === "string" && (await others(t.id)) === 0 && (await projectId()) === p, `${m.language} / ${m.default_business}`);
  await clean();
  check("trial: the clean-up removed the task and the project", (await taskRow()) === null && (await projectId()) === null);
  const after = await real();
  check("trial: nothing of the test is left (what the test account owns is as before)", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    try {
      const P = await setUp(), T = (await taskRow()).id;
      const m = await me(), w = texts(m.language), names = w.business;
      const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
      const pg = await ctx.newPage();
      const errors = [], dialogs = [];
      pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); });
      const out = await signIn(ctx, pg, mgr);
      try {
        const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${n}-${W}.png`, fullPage: true }); };
        const one = async (sel) => (await seenText(pg, sel)).join(" ").replace(/\s+/g, " ").trim();
        const BOX = "select[data-task-business]", PRO = "select[data-task-project]", NOTE = "[data-business-note]", FORM = `form:has(${BOX})`;
        const value = (sel) => pg.locator(sel).inputValue();
        // The two boxes answer to the page's own script; wait until that script has taken them over, then choose (never a fixed pause, L-015).
        const ready = () => pg.waitForFunction((sel) => { const el = document.querySelector(sel); return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps")); }, BOX, { timeout: 20000 });
        const sends = () => pg.evaluate((sel) => { const f = new FormData(document.querySelector(sel).form); return `${f.get("project_id")} / ${f.get("business")}`; }, BOX);

        // ── New task, opened from the project ──
        await openExact(pg, `/tasks/new?project_id=${P}`, BOX);
        await ready();
        check(`${W} the test's own ground: Test Manager's business switch is on iScreen, the project is an iCharge project`, m.default_business === "iscreen");
        check(`${W} new task from an iCharge project: the project is chosen and the Business box is filled with iCharge (from the project, not from the person's switch)`, (await value(PRO)) === P && (await value(BOX)) === "icharge", `${(await value(PRO)) === P} / ${await value(BOX)}`);
        const n1 = await one(NOTE);
        check(`${W} the line under the box says the business is taken from the project (the app's own words)`, await pg.locator(`${NOTE}[data-business-note="project"]`).count() === 1 && n1 === w.tasks.f.businessFromProject, n1);
        await pg.selectOption(BOX, "iscreen");
        await pg.waitForSelector(`${NOTE}[data-business-note="own"]`, { timeout: 10000 });
        const n2 = await one(NOTE), want2 = w.tasks.f.businessDiffers.replace("{business}", names.iscreen).replace("{project}", names.icharge);
        check(`${W} iScreen chosen: the box keeps iScreen and the line says where the task and its project are filed`, (await value(BOX)) === "iscreen" && n2 === want2, n2);
        const s2 = await sends();
        check(`${W} the form would send this project with iScreen (the choice is no longer dropped)`, s2 === `${P} / iscreen`, s2.replace(P, "the project"));
        const out1 = await outsideOf(pg, `${FORM} select, ${FORM} input, ${FORM} textarea, ${FORM} ${NOTE}, ${FORM} button`, FORM);
        check(`${W} new task: every box and the line stay inside the form; nothing scrolls sideways`, out1.length === 0 && !(await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), out1.join(" | ").slice(0, 200));
        await shot("new-task-own-choice");
        await pg.selectOption(PRO, "");
        await pg.waitForSelector(NOTE, { state: "detached", timeout: 10000 });
        check(`${W} "No project" chosen: the Business choice stays, and the line is gone`, (await value(BOX)) === "iscreen" && await pg.locator(NOTE).count() === 0, await value(BOX));
        await pg.selectOption(PRO, P);
        await pg.waitForSelector(`${NOTE}[data-business-note="project"]`, { timeout: 10000 });
        check(`${W} the project chosen again: the Business box follows the project (iCharge)`, (await value(BOX)) === "icharge", await value(BOX));

        // ── New task, without a project ──
        await openExact(pg, "/tasks/new", BOX);
        await ready();
        const wantOwn = m.default_business === "all" ? "" : m.default_business;      // the person's own switch, read from the table (L-017)
        check(`${W} new task without a project: the box starts from the person's own business switch, and there is no line`, (await value(PRO)) === "" && (await value(BOX)) === wantOwn && await pg.locator(NOTE).count() === 0, `"${await value(BOX)}" (switch: ${m.default_business})`);
        // ── New task, a link that names both (also the way back after a save that was refused) ──
        await openExact(pg, `/tasks/new?project_id=${P}&business=company`, BOX);
        await ready();
        check(`${W} a link that names the project and Company: the named business is kept`, (await value(BOX)) === "company" && await pg.locator(`${NOTE}[data-business-note="own"]`).count() === 1, await value(BOX));

        // ── Edit task ──
        const FOLD = "details[data-edit-fold]", EBOX = "select[data-edit-business]", EDIT = `${FOLD} form:has(${EBOX})`, PILL = "span[data-business]";   // the Edit form is the one that holds the Business box
        await openExact(pg, `/tasks/${T}`, FOLD);
        const pill0 = await pg.locator(PILL).evaluateAll((els) => els.map((e) => e.getAttribute("data-business")).join());
        check(`${W} task page: the business tag says iCharge`, pill0 === "icharge", pill0);
        await pg.locator(`${FOLD} > summary`).click();                              // open the fold, then read inside it (LESSONS L-044)
        await pg.waitForSelector(EBOX, { state: "visible", timeout: 10000 });
        const opts = await pg.locator(`${EBOX} option`).evaluateAll((els) => els.map((e) => e.value).join());
        check(`${W} Edit task has a Business box with the three businesses, showing iCharge`, (await value(EBOX)) === "icharge" && opts === "icharge,iscreen,company", `${await value(EBOX)} of ${opts}`);
        const out2 = await outsideOf(pg, `${EDIT} select, ${EDIT} input, ${EDIT} textarea, ${EDIT} button`, FOLD);
        check(`${W} Edit task: every box stays inside its card`, out2.length === 0, out2.join(" | ").slice(0, 200));
        await pg.selectOption(EBOX, "iscreen");
        await shot("edit-task-business");
        const saved = await clickAndWaitResult(pg, `${EDIT} > button`);
        check(`${W} Save: the server says saved`, saved.get("ok") === "saved" && !saved.get("error"), saved.toString());
        check(`${W} the page itself shows the result without a reload`, await redrawn(pg));
        await pg.waitForSelector(`${PILL}[data-business="iscreen"]`, { timeout: 10000 });
        const row = await taskRow();
        check(`${W} the task is saved under iScreen, still in its project, with the same people and status`, row.business === "iscreen" && row.project_id === P && row.owner_id === mgr.id && row.assigned_by === mgr.id && row.status === "todo", `${row.business} / in the project: ${row.project_id === P}`);
        const pBiz = (await must(admin.from("projects").select("business").eq("id", P).single())).business;
        check(`${W} the project itself stays an iCharge project`, pBiz === "icharge", pBiz);
        const hist = await seenText(pg, 'li[data-history="business"]');
        const line = (hist[0] ?? "").replace(/\s+/g, " "), wantLine = `${w.tasks.h.business}: ${names.icharge} → ${names.iscreen}`;
        check(`${W} the history has one line about it: who, and iCharge → iScreen in the app's own words`, hist.length === 1 && line.includes(wantLine) && line.startsWith(m.name), line.slice(0, 120));
        await shot("task-after-edit");

        // ── the project page still lists the task ──
        await openExact(pg, `/projects/${P}`, `a[href="/tasks/${T}"]`);
        check(`${W} the project page still lists the task`, await pg.locator(`a[href="/tasks/${T}"]`).first().isVisible());

        check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join());
        check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
        check(`${W} nobody but the test account got a notice about the made-up task`, (await others(T)) === 0);
      } finally { await out(); await ctx.close(); }
    } finally {
      await clean();
      console.log(`${W} made-up task and project removed, Test Manager's own switch put back`);
    }
  }
} finally { await b.close(); }

const after = await real();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what the test account owns is as before", JSON.stringify(after) === JSON.stringify(before));
const movedT = sinceThen(stood.tasks, await standing("tasks")), movedP = sinceThen(stood.projects, await standing("projects"));
const moved = movedT.changed + movedP.changed;
if (moved) console.log(`RUN AGAIN: ${movedT.changed} real task(s) and ${movedP.changed} real project(s) were changed while the test ran (somebody is working in the app). The test cannot prove in this run that it left them alone.`);
else check("every real task and project that stood before the test stands unchanged", true, `added by real people meanwhile: ${movedT.added} task(s), ${movedP.added} project(s)`);
console.log(bad ? `${bad} FAILED` : moved ? "RUN AGAIN" : "ALL PASS");
process.exit(bad ? 1 : moved ? 2 : 0);
