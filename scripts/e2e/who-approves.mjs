// Builder screen test for version 1.0.22 (owner's answer "Any Leader", 16 Dec 2026): a task an employee made for themselves and ticked
// "needs checking and approval" is checked by a Leader, never by the employee; Leaders see on every task whether it needs approval
// (and by whom) or is a normal task.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/who-approves.mjs
// Signs in as TEST-LDR (a Leader) and TEST-STF (the made-up tasks' owner) only (ask the owner before switching them on).
// Its made-up data: 5 tasks (numbers -9601 to -9605, so no real task number is used up, LESSONS L-037), owned by TEST-STF.
// NOBODY REAL MAY BE ASKED: finishing an own task with the tick asks every Leader, the real ones too. So this test never presses
// "Mark done" and never presses "Nudge" on these tasks: the two finished tasks are made finished directly, dated today (the daily
// reminder only looks at tasks finished before today), and the overdue ones are one day late (no escalation yet). The only notices
// it causes go to TEST-STF (approved, reopened). The database trial scripts/db-tests/who-approves.sql covers the asking of Leaders.
// Each pass removes what it made before the next pass starts (L-044). CLEAN_TRIAL=1 needs no sign-in: it proves the clean-up (L-051).
import { admin, chromium, clickAndWaitResult, openExact, outsideOf, redrawn, seenText, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const mgr = (await must(admin.from("profiles").select("id, name, employee_id").eq("employee_id", "TEST-MGR")))[0];   // only named as the one who gave a task; never signed in here
const who = Object.fromEntries((await must(admin.from("profiles").select("id, name").in("id", [ldr.id, stf.id, mgr.id]))).map((p) => [p.id, p.name]));
const REFS = { P: -9601, Q: -9602, R: -9603, S: -9604, U: -9605 };
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
const manilaDay = (ms) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const yesterdayNoon = `${manilaDay(now - DAY)}T12:00:00+08:00`, later = iso(now + 5 * DAY);
// every row names every field the table needs (LESSONS L-017); "own" = owner and assigner are the same person
const task = (ref, title, more = {}) => ({ ref, title, owner_id: stf.id, assigned_by: stf.id, business: "icharge", due_at: later, status: "todo", assign_state: "accepted",
  acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null, ...more });
const finished = { status: "done", needs_approval: true, approval_state: "pending", completion_note: "TEST finished", completed_at: iso(now) };
const TASKS = [
  task(REFS.P, "TEST approve P own, finished, to approve", finished),
  task(REFS.Q, "TEST approve Q own, with the tick, late", { needs_approval: true, due_at: yesterdayNoon }),
  task(REFS.R, "TEST approve R own, normal, late", { due_at: yesterdayNoon }),
  task(REFS.S, "TEST approve S given, with the tick, late", { assigned_by: mgr.id, needs_approval: true, due_at: yesterdayNoon }),
  task(REFS.U, "TEST approve U own, finished, to reopen", finished),
];
const ALL = Object.values(REFS);
const ids = async () => Object.fromEntries((await must(admin.from("tasks").select("id, ref").in("ref", ALL))).map((t) => [t.ref, t.id]));
const clean = async () => {
  const mine = Object.values(await ids());
  if (!mine.length) return;
  await must(admin.from("notifications").delete().in("entity_id", mine).select("id"));
  await must(admin.from("reminder_log").delete().in("entity_id", mine).select("entity_id"));
  await must(admin.from("tasks").delete().in("id", mine).select("id"));           // history and comments go with them
};
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true })),
  comments: await count(admin.from("task_comments").select("id", { count: "exact", head: true })),
  // only the kinds this test can cause: the reminder job writes other notices for real tasks at any minute
  notifications: await count(admin.from("notifications").select("id", { count: "exact", head: true }).in("kind", ["task_review", "task_accepted", "task_reopened", "review_reminder", "nudge"])),
});
const state = async (id) => (await must(admin.from("tasks").select("status, approval_state").eq("id", id)))[0];
const notices = (id) => must(admin.from("notifications").select("profile_id, kind, title").eq("entity_id", id));

await clean();
const before = await real();
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  await must(admin.from("tasks").insert(TASKS).select("id"));
  const id = await ids();
  await must(admin.from("task_comments").insert({ task_id: id[REFS.U], author_id: stf.id, body: "TEST comment" }).select("id"));
  await must(admin.from("notifications").insert({ profile_id: stf.id, kind: "task_accepted", title: "TEST notice", body: null, url: `/tasks/${id[REFS.P]}`, entity: "task", entity_id: id[REFS.P], urgent: false }).select("id"));
  check("trial: the made-up tasks, a comment and a notice are there", Object.keys(id).length === 5 && (await notices(id[REFS.P])).length === 1);
  await clean();
  check("trial: the clean-up removed them", Object.keys(await ids()).length === 0 && (await notices(id[REFS.P])).length === 0);
  const after = await real();
  check("trial: the real data is as before", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const opts = { viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 };
    const ctxS = await b.newContext(opts), ctxL = await b.newContext(opts);
    const pS = await ctxS.newPage(), pL = await ctxL.newPage();
    const errors = [], dialogs = [];
    for (const pg of [pS, pL]) { pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); }); }
    const outS = await signIn(ctxS, pS, stf), outL = await signIn(ctxL, pL, ldr);
    const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png`, fullPage: true }); };
    const sideways = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const openAll = (pg) => pg.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
    const noName = (s) => s.replace(who[mgr.id], "<Test Manager>").replace(who[stf.id], "<Test Staff>").replace(who[ldr.id], "<Test Leader>");
    try {
      await must(admin.from("tasks").insert(TASKS).select("id"));
      const id = await ids();
      const row = (k) => `[data-leader-follow] [data-follow="${REFS[k]}"]`;
      const line = (k) => `li[data-task="${REFS[k]}"]`;

      // ── Test Staff, the owner: sees which of their tasks a Leader must approve, and cannot approve their own work ──
      await openExact(pS, "/tasks?tab=mine", "main h1");
      await pS.waitForSelector(line("Q"));
      check(`${W} staff, Tasks: the own task with the tick is tagged "for Leader approval"`, (await seenText(pS, `${line("Q")} [data-approval="leader"]`)).length === 1, (await seenText(pS, `${line("Q")} [data-approval]`)).join());
      check(`${W} staff, Tasks: the normal task has no approval tag`, await pS.locator(`${line("R")} [data-approval]`).count() === 0);
      const sTag = (await seenText(pS, `${line("S")} [data-approval="assigner"]`)).join();
      check(`${W} staff, Tasks: the given task names who approves it`, sTag.includes(who[mgr.id]), noName(sTag));
      check(`${W} staff, Tasks: the finished own task stays on the list, waiting for a Leader`, (await seenText(pS, `${line("P")} [data-approval-waiting="leader"]`)).length === 1);
      check(`${W} staff, Tasks: the tags stay inside their lines, nothing scrolls sideways`, (await outsideOf(pS, `${line("Q")} [data-approval], ${line("S")} [data-approval], ${line("P")} [data-approval-waiting]`, "main section:has(li[data-task])")).length === 0 && !(await sideways(pS)));
      await shot(pS, "approve-staff-tasks");
      await openExact(pS, `/tasks/${id[REFS.P]}`, "[data-approval-line]");
      check(`${W} staff, own finished task: it says a Leader must approve, and offers the owner no Approve button`, (await seenText(pS, '[data-approval-waiting="leader"]')).length === 1 && await pS.locator('[data-approval-line="leader"]').count() === 1 && await pS.locator("[data-review-form]").count() === 0, `${await pS.locator("[data-approval-waiting]").count()} lines`);
      await openExact(pS, `/tasks/${id[REFS.Q]}`, "[data-approval-line]");
      check(`${W} staff, own open task with the tick: the details say a Leader approves; the tag is under the title`, await pS.locator('[data-approval-line="leader"]').count() === 1 && (await seenText(pS, 'main [data-approval="leader"]')).length === 1);
      await openExact(pS, `/tasks/${id[REFS.R]}`, "[data-approval-line]");
      check(`${W} staff, normal task: the details say no approval is needed, and there is no tag`, await pS.locator('[data-approval-line="none"]').count() === 1 && await pS.locator("main [data-approval]").count() === 0);
      await openExact(pS, "/tasks/new", "[data-approval-choice]");
      const help = (await seenText(pS, "[data-approval-choice] span")).join(" ");
      check(`${W} staff, New task: the tick explains who approves (yourself never; a Leader for an own task)`, help.length > 20 && (await outsideOf(pS, "[data-approval-choice] label, [data-approval-choice] span", "form:has([data-approval-choice])")).length === 0, help.slice(0, 60));
      await shot(pS, "approve-new-task");

      // ── Test Leader: My day shows what waits for approval and which tasks are normal ──
      await openExact(pL, "/today", "[data-leader-story]");
      await openAll(pL);
      const tile = Number(await pL.locator('[data-leader-tiles] [data-tile="review"] [data-n]').textContent());
      const listed = await pL.locator('[data-leader-follow] [data-follow][data-why~="review"]').count();
      check(`${W} Leader, My day: the "waiting for approval" tile counts what the list shows (L-046), our two included`, tile === listed && tile >= 2, `${tile} / ${listed}`);
      check(`${W} Leader, My day: the finished own task reads "waiting for a Leader" and has "Check and approve", no Nudge`, (await seenText(pL, `${row("P")} [data-approval-waiting="leader"]`)).length === 1
        && (await pL.locator(`${row("P")} [data-approve]`).getAttribute("href")) === `/tasks/${id[REFS.P]}` && await pL.locator(`${row("P")} [data-nudge]`).count() === 0);
      check(`${W} Leader, My day: the open own task with the tick is tagged "for Leader approval"`, (await seenText(pL, `${row("Q")} [data-approval="leader"]`)).length === 1);
      check(`${W} Leader, My day: the normal task has no approval tag`, await pL.locator(row("R")).count() === 1 && await pL.locator(`${row("R")} [data-approval]`).count() === 0);
      const lTag = (await seenText(pL, `${row("S")} [data-approval="assigner"]`)).join();
      check(`${W} Leader, My day: the given task names who approves it`, lTag.includes(who[mgr.id]), noName(lTag));
      check(`${W} Leader, My day: a line explains the tags`, (await seenText(pL, "[data-leader-follow] [data-approval-help]")).join().length > 40);
      for (const k of ["P", "Q", "S"]) check(`${W} Leader, My day: row ${k} keeps its tags and button inside the row`, (await outsideOf(pL, `${row(k)} [data-approval], ${row(k)} [data-approval-waiting], ${row(k)} [data-approve]`, row(k))).length === 0);
      check(`${W} Leader, My day does not scroll sideways`, !(await sideways(pL)));
      await shot(pL, "approve-leader-day");
      await openExact(pL, "/today?why=review", "[data-leader-follow]");
      await openAll(pL);
      const only = await pL.locator("[data-leader-follow] [data-follow]").evaluateAll((els) => els.map((e) => e.getAttribute("data-why")));
      check(`${W} Leader, the tile's choice shows only tasks waiting for approval, all of them`, only.length === tile && only.every((w) => w === "review") && await pL.locator(row("P")).count() === 1 && await pL.locator(row("U")).count() === 1 && await pL.locator(row("Q")).count() === 0, `${only.length} / ${tile}`);

      // ── Test Leader approves the first one from the list ──
      await pL.click(`${row("P")} [data-approve]`);
      await pL.waitForSelector("[data-review-form]");
      check(`${W} Leader: "Check and approve" opens the task, with Approve and Reopen`, new URL(pL.url()).pathname === `/tasks/${id[REFS.P]}` && await pL.locator("[data-review-form] button[name=decision]").count() === 2);
      await shot(pL, "approve-leader-task");
      const okd = await clickAndWaitResult(pL, "[data-review-form] button[value=accept]");
      check(`${W} Leader approves: the save answers "done"`, okd.get("ok") === "reviewed" && !okd.get("error"), okd.toString());
      check(`${W} Leader approves: the page itself shows the result`, await redrawn(pL));
      await pL.waitForSelector('[data-approval-line="approved"]');
      const sP = await state(id[REFS.P]), nP = await notices(id[REFS.P]);
      check(`${W} approved: saved, and the only notice goes to the owner`, sP.approval_state === "accepted" && sP.status === "done" && nP.length === 1 && nP[0].profile_id === stf.id && nP[0].kind === "task_accepted" && nP[0].title === `Approved: ${TASKS[0].title}`, `${sP.approval_state} / ${nP.length} notices`);
      check(`${W} approved: the Approve buttons are gone`, await pL.locator("[data-review-form]").count() === 0);

      // ── Test Leader reopens the other one with a reason ──
      await openExact(pL, `/tasks/${id[REFS.U]}`, "[data-review-form]");
      await pL.fill("[data-review-form] input[name=reason]", "TEST not complete yet");
      const re = await clickAndWaitResult(pL, "[data-review-form] button[value=reopen]");
      const sU = await state(id[REFS.U]), nU = await notices(id[REFS.U]);
      check(`${W} Leader reopens with a reason: open again, and the only notice goes to the owner`, !re.get("error") && sU.status === "in_progress" && sU.approval_state === "none" && nU.length === 1 && nU[0].profile_id === stf.id && nU[0].kind === "task_reopened", `${re.toString()} / ${sU.status} / ${nU.length} notices`);

      // ── the owner trying to approve their own work is refused by the database too (the page offers no button) ──
      await must(admin.from("tasks").update({ status: "done", approval_state: "pending", completion_note: "TEST finished again", completed_at: iso(Date.now()) }).eq("id", id[REFS.U]).select("id"));
      await openExact(pS, `/tasks/${id[REFS.U]}`, "[data-approval-line]");
      check(`${W} staff: still no Approve button on their own finished task`, await pS.locator("[data-review-form]").count() === 0 && (await state(id[REFS.U])).approval_state === "pending");

      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join(","));
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await outS(); await outL(); await ctxS.close(); await ctxL.close(); await clean(); console.log(`${W} made-up tasks and their notices removed`); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (tasks, comments, notifications)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
