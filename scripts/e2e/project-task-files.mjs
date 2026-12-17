// Builder screen test for version 1.0.27 (owner's request, 17 Dec 2026: "Uploaded items in the tasks should automatically reflect in
// its project umbrella and no need to reupload. ... Suggest to employees when uploading a document in project to upload in task if any."):
// the Files card of a project lists the files uploaded on the project itself and, under them, the files uploaded on the project's
// tasks, filed under their task; the hint under "Upload file" suggests the task and offers the project's tasks to jump to.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/project-task-files.mjs
// Signs in as TEST-MGR only. TEST-STF is only named as the person two made-up tasks are assigned to.
// Ask the owner before switching test accounts on.
// Its made-up data: two projects ("TEST files project", "TEST files empty project", Test Manager's), 5 tasks (numbers -9651 to -9655,
// so no real task number is used up, LESSONS L-037) and 7 file lines. The file lines are put in directly and point at no stored file:
// the test never opens or uploads a file. NOBODY REAL IS TOLD: no notice is sent, and the test presses only the hint's fold and one
// link to a task, which save nothing. Each pass removes what it made (L-044). CLEAN_TRIAL=1 needs no sign-in (L-017). SHOTS=<folder>
// saves screenshots.
import { readFileSync } from "fs";
import { randomUUID } from "crypto";
import { admin, chromium, openExact, outsideOf, seenText, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const mgr = await testAccount("TEST-MGR"), stf = await testAccount("TEST-STF");
const TEST_IDS = [mgr.id, stf.id];
const me = (await must(admin.from("profiles").select("language, name").eq("id", mgr.id)))[0], lang = me.language;
const PROJECT = "TEST files project", EMPTY = "TEST files empty project";
const REFS = { A: -9651, B: -9652, C: -9653, D: -9654, E: -9655 };
const ALL = Object.values(REFS);
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
const LONG = "TEST a very long file name for the quarterly partner contract renewal with annex B (final, signed copy) 2026-12-17.xlsx";
// every row names every field the table needs (LESSONS L-017)
const task = (ref, title, owner, due, more = {}) => ({ ref, title, owner_id: owner, assigned_by: mgr.id, business: "icharge", project_id: null, due_at: iso(due), priority: "normal",
  status: "todo", assign_state: "accepted", acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none",
  completion_note: null, completed_at: null, deleted_at: null, ...more });
const rows = (p) => [
  task(REFS.A, "TEST files A: Staff's task, due later", stf.id, now + 5 * DAY, { project_id: p }),
  task(REFS.B, "TEST files B: Manager's task, due first", mgr.id, now + 2 * DAY, { project_id: p }),
  task(REFS.C, "TEST files C: finished, no files", mgr.id, now + DAY, { project_id: p, status: "done", completion_note: "TEST closed", completed_at: iso(now) }),
  task(REFS.D, "TEST files D: in the Trash", stf.id, now + 3 * DAY, { project_id: p, deleted_at: iso(now) }),
  task(REFS.E, "TEST files E: in no project", mgr.id, now + 3 * DAY),
];
const ids = async () => Object.fromEntries((await must(admin.from("tasks").select("id, ref").in("ref", ALL))).map((t) => [t.ref, t.id]));
const projectIds = async () => (await must(admin.from("projects").select("id, name").in("name", [PROJECT, EMPTY]).eq("owner_id", mgr.id)));
const file = (entity, id, name, by, more = {}) => ({ entity, entity_id: id, path: `${entity}/${id}/TEST-${randomUUID()}`, name, size_bytes: 2048, mime: "application/test", uploaded_by: by, ...more });
const setUp = async () => {
  const proj = (n) => ({ name: n, business: "icharge", owner_id: mgr.id, created_by: mgr.id, status: "active", priority: "normal", kind: "normal",
    description: null, start_date: null, due_date: null, created_at: iso(now), updated_at: iso(now) });
  const p = (await must(admin.from("projects").insert(proj(PROJECT)).select("id")))[0].id;
  const e = (await must(admin.from("projects").insert(proj(EMPTY)).select("id")))[0].id;
  await must(admin.from("project_members").upsert([{ project_id: p, profile_id: mgr.id }, { project_id: e, profile_id: mgr.id }], { onConflict: "project_id,profile_id", ignoreDuplicates: true }).select("project_id"));
  await must(admin.from("tasks").insert(rows(p)).select("id"));
  const t = await ids(), key = randomUUID();
  await must(admin.from("attachments").insert([
    file("task", t[REFS.A], "TEST one.xlsx", stf.id, { file_key: key, version: 1, superseded_at: iso(now), created_at: iso(now - 3600000) }),   // the older version of the long file
    file("task", t[REFS.A], LONG, stf.id, { file_key: key, version: 2, superseded_at: null, created_at: iso(now - 1800000) }),
    file("task", t[REFS.A], "TEST removed.pdf", stf.id, { file_key: randomUUID(), version: 1, superseded_at: null, created_at: iso(now), deleted_at: iso(now) }),
    file("task", t[REFS.B], "TEST two.pdf", mgr.id, { file_key: randomUUID(), version: 1, superseded_at: null, created_at: iso(now) }),
    file("task", t[REFS.D], "TEST in the trash.pdf", stf.id, { file_key: randomUUID(), version: 1, superseded_at: null, created_at: iso(now) }),
    file("task", t[REFS.E], "TEST loose.pdf", mgr.id, { file_key: randomUUID(), version: 1, superseded_at: null, created_at: iso(now) }),
    file("project", p, "TEST project file.pdf", mgr.id, { file_key: randomUUID(), version: 1, superseded_at: null, created_at: iso(now) }),
  ].map((f) => ({ deleted_at: null, ...f }))).select("id"));
  return { p, e, t };
};
const clean = async () => {
  const mine = Object.values(await ids()), projs = (await projectIds()).map((x) => x.id);
  if (mine.length + projs.length) await must(admin.from("attachments").delete().in("entity_id", [...mine, ...projs]).select("id"));
  if (mine.length) {
    await must(admin.from("notifications").delete().in("entity_id", mine).select("id"));
    await must(admin.from("reminder_log").delete().in("entity_id", mine).select("entity_id"));
    await must(admin.from("tasks").delete().in("id", mine).select("id"));          // first: a task points at its project
  }
  if (projs.length) await must(admin.from("projects").delete().in("id", projs).select("id"));
};
// What the test accounts own. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).in("owner_id", TEST_IDS)),
  projects: await count(admin.from("projects").select("id", { count: "exact", head: true }).eq("owner_id", mgr.id)),
  files: await count(admin.from("attachments").select("id", { count: "exact", head: true }).in("uploaded_by", TEST_IDS)),
});
const others = async () => count(admin.from("notifications").select("id", { count: "exact", head: true }).in("entity_id", Object.values(await ids())).not("profile_id", "in", `(${TEST_IDS.join(",")})`));
// What the reader gives for the made-up project, asked with the app's server rights (the page asks as the signed-in person).
const reader = async (p) => must(admin.rpc("project_task_files", { p_project: p }));

await clean();
const before = await real(), stoodT = await standing("tasks"), stoodP = await standing("projects"), stoodF = await standing("attachments", "id", "superseded_at");
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  const { p, t } = await setUp();
  check("trial: the two made-up projects, five tasks and seven file lines are there", Object.keys(t).length === 5 && (await projectIds()).length === 2
    && await count(admin.from("attachments").select("id", { count: "exact", head: true }).in("entity_id", [...Object.values(t), p])) === 7);
  // Every look-up the timed run does outside the browser is run here once too, so a refused call shows before the test window (L-017).
  const got = await reader(p);
  check("trial: every look-up of the timed run works without a sign-in (the reader, notices to others)", got.length === 3 && (await others()) === 0,
    got.map((f) => `${f.name.slice(0, 12)} v${f.version}`).join(" | "));
  check("trial: the reader leaves out the removed file, the task in the Trash, the task in no project and the project's own file",
    got.every((f) => [t[REFS.A], t[REFS.B]].includes(f.task_id)) && !got.some((f) => /removed|trash|loose|project file/.test(f.name)));
  await clean();
  check("trial: the clean-up removed the file lines, the tasks and the projects", Object.keys(await ids()).length === 0 && (await projectIds()).length === 0);
  const after = await real();
  check("trial: nothing of the test is left (what the test accounts own is as before)", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const words = JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url), "utf8"));   // the app's own texts, in Test Manager's language
const W_ = words.projects;
const b = await chromium.launch();
try {
  for (const W of [360, 1000, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = [], dialogs = [];
    pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); });
    const out = await signIn(ctx, pg, mgr);
    try {
      const { p, e, t } = await setUp();
      const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${n}-${W}.png`, fullPage: true }); };
      const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      const CARD = "[data-project-files]", HERE = `${CARD} [data-files-here]`, FROM = `${CARD} [data-files-from-tasks]`, HINT = `${CARD} [data-task-upload-hint]`;
      const one = async (sel) => (await seenText(pg, sel)).join(" ").replace(/\s+/g, " ").trim();
      const n = (sel) => pg.locator(sel).count();

      await openExact(pg, `/projects/${p}`, CARD);
      // ---- the project's own files: as before, with "Upload file" and "Upload new version"
      check(`${W} the project's own files: one file, the one uploaded on the project`, await n(`${HERE} li[data-file]`) === 1 && (await one(`${HERE} li[data-file] [data-file-open]`)) === "TEST project file.pdf");
      check(`${W} the project's own files keep "Upload file" and "Upload new version"`, await n(`${HERE} [data-file-add]`) === 1 && await n(`${HERE} [data-file-replace]`) === 1);
      // ---- the files from the tasks
      check(`${W} "From this project's tasks": the two tasks that have files, the one due first on top`, (await pg.locator(FROM).getAttribute("data-files-from-tasks")) === "2"
        && JSON.stringify(await pg.locator(`${FROM} [data-task-files]`).evaluateAll((x) => x.map((y) => y.getAttribute("data-task-files")))) === JSON.stringify([String(REFS.B), String(REFS.A)]));
      check(`${W} the heading and the note are the app's own texts`, (await one(`${FROM} h3`)).toLowerCase() === W_.filesFromTasks.toLowerCase() && (await one(`${FROM} > p`)) === W_.filesFromTasksNote, await one(`${FROM} h3`));
      const A = `${FROM} [data-task-files="${REFS.A}"]`, B = `${FROM} [data-task-files="${REFS.B}"]`;
      check(`${W} each group is headed by its task (number and title) and leads to that task's files`, (await one(`${A} [data-task-files-link]`)) === `T-${REFS.A} TEST files A: Staff's task, due later`
        && (await pg.locator(`${A} [data-task-files-link]`).getAttribute("href")) === `/tasks/${t[REFS.A]}#files` && (await pg.locator(`${B} [data-task-files-link]`).getAttribute("href")) === `/tasks/${t[REFS.B]}#files`,
        await one(`${A} [data-task-files-link]`));
      check(`${W} task A: one file, its current version 2 with the long name; the older version sits in the fold; the removed file is not there`,
        await n(`${A} li[data-file]`) === 1 && (await pg.locator(`${A} li[data-file]`).getAttribute("data-file-version")) === "2" && (await one(`${A} li[data-file] > div [data-file-open]`)) === LONG
        && (await pg.locator(`${A} details[data-file-older]`).getAttribute("data-file-older")) === "1" && !(await pg.locator(A).innerText()).includes("TEST removed.pdf"));
      check(`${W} task B: its one file`, await n(`${B} li[data-file]`) === 1 && (await one(`${B} li[data-file] [data-file-open]`)) === "TEST two.pdf");
      const all = await pg.locator(CARD).innerText();
      check(`${W} not listed: the file of the task in the Trash, the file of the task in no project`, !all.includes("TEST in the trash.pdf") && !all.includes("TEST loose.pdf"));
      check(`${W} a task's file has no "Upload new version" here (that is done on the task), and no second "Upload file"`, await n(`${FROM} [data-file-replace]`) === 0 && await n(`${FROM} [data-file-add]`) === 0);
      check(`${W} the uploader's name shows on a task's file`, (await one(`${B} [data-file-meta]`)).includes(me.name), await one(`${B} [data-file-meta]`));
      // ---- the hint
      check(`${W} the hint under "Upload file" is the app's own text`, (await one(`${HINT} > p`)) === W_.fileHint && (await one(`${HINT} summary`)) === W_.fileHintPick);
      check(`${W} the hint's task list is folded at first`, !(await pg.locator(`${HINT} [data-upload-on-task]`).first().isVisible()));
      await pg.locator(`${HINT} summary`).click();
      await pg.locator(`${HINT} [data-upload-on-task]`).first().waitFor({ state: "visible", timeout: 10000 });
      check(`${W} the hint offers the project's tasks: the open ones first (due first on top), the finished one last; not the one in the Trash`,
        JSON.stringify(await pg.locator(`${HINT} [data-upload-on-task]`).evaluateAll((x) => x.map((y) => y.getAttribute("data-upload-on-task")))) === JSON.stringify([REFS.B, REFS.A, REFS.C].map(String))
        && (await pg.locator(`${HINT} [data-task-upload-pick]`).getAttribute("data-task-upload-pick")) === "3");
      const items = `${CARD} a, ${CARD} button, ${CARD} p, ${CARD} summary, ${CARD} h3, ${CARD} label`;
      check(`${W} everything stays inside the Files card; nothing scrolls sideways`, (await outsideOf(pg, items, CARD)).length === 0 && !(await sideways()), (await outsideOf(pg, items, CARD)).join(" "));
      await shot("project-files");
      // ---- the hint's link leads to the task's own Files card, where the upload is
      await pg.locator(`${HINT} [data-upload-on-task="${REFS.A}"]`).click();
      await pg.waitForURL((u) => u.pathname === `/tasks/${t[REFS.A]}`, { timeout: 20000 });
      await pg.locator("section#files").waitFor({ state: "visible", timeout: 20000 });
      check(`${W} the link opens the task at its Files card, which has "Upload file" and the same current file`, new URL(pg.url()).hash === "#files" && await n("section#files [data-file-add]") === 1
        && (await one("section#files li[data-file] > div [data-file-open]")) === LONG && await pg.locator("section#files").evaluate((x) => { const r = x.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; }));
      await shot("task-files");
      // ---- a project without tasks: no hint, no "from tasks" part
      await openExact(pg, `/projects/${e}`, CARD);
      check(`${W} a project with no tasks: no hint, no "From this project's tasks", and the "no files" line`, await n(HINT) === 0 && await n(FROM) === 0 && (await one(`${HERE} > p`)) === W_.noProjectFiles && await n(`${HERE} [data-file-add]`) === 1);
      await shot("project-files-empty");
      check(`${W} no page errors, no browser dialogs`, errors.length === 0 && dialogs.length === 0, [...errors, ...dialogs].join(" | "));
      check(`${W} nobody outside the test accounts got a notice`, (await others()) === 0);
    } finally {
      await clean();
      await out(); await ctx.close();
    }
  }
} finally { await b.close(); await clean(); }

const after = await real();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what the test accounts own is as before", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
const tNow = sinceThen(stoodT, await standing("tasks")), pNow = sinceThen(stoodP, await standing("projects")), fNow = sinceThen(stoodF, await standing("attachments", "id", "superseded_at"));
if (tNow.changed || pNow.changed || fNow.changed) { console.log(`RUN AGAIN: ${tNow.changed} real task(s), ${pNow.changed} real project(s) and ${fNow.changed} real file(s) were changed by someone while the test ran; the test only adds and removes its own made-up rows.`); process.exit(2); }
check("every real task, project and file that stood before the test stands unchanged", true, `added by real people meanwhile: ${tNow.added} task(s), ${pNow.added} project(s), ${fNow.added} file(s)`);
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
