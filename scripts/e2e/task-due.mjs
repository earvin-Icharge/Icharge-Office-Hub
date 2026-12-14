// Builder screen test for version 1.0.21 (the team's request and the owner's answer, 14 Dec 2026): the person doing a task can change
// its due date on the task's page; the one who assigned it is told; the history keeps the old and the new date.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/task-due.mjs
// Signs in as TEST-STF (the made-up task's owner) and TEST-LDR (who assigned it) only (ask the owner before switching them on).
// Its made-up data: one task (number -9501, so no real task number is used up, LESSONS L-037), given by TEST-LDR to TEST-STF, so the
// only notice goes to a test account. Each pass removes what it made before the next pass starts (L-044).
// CLEAN_TRIAL=1 needs no sign-in: it makes the task and a notice directly, then removes them, to prove the clean-up (L-051).
import { admin, chromium, clickAndWaitResult, openExact, outsideOf, redrawn, seenText, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const who = Object.fromEntries((await must(admin.from("profiles").select("id, name").in("id", [ldr.id, stf.id]))).map((p) => [p.id, p.name]));
const REF = -9501, TASK = "TEST due date task";
const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
const D0 = new Date(Math.floor(now / 60000) * 60000 + 5 * 86400000).toISOString();          // the due date it starts with (whole minute)
const TYPED = "2027-01-15T14:30", D1 = "2027-01-15T06:30:00.000Z";                            // typed in Manila time (UTC+8) = this moment
const same = (a, b) => new Date(a).getTime() === new Date(b).getTime();
const clean = async () => {
  const t = await must(admin.from("tasks").select("id").eq("ref", REF));
  if (t.length) {
    await must(admin.from("notifications").delete().in("entity_id", t.map((x) => x.id)).select("id"));
    await must(admin.from("tasks").delete().eq("ref", REF).select("id"));
  }
};
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true })),
  notifications: await count(admin.from("notifications").select("id", { count: "exact", head: true })),
});
// every row names every field the table needs (LESSONS L-017)
const makeTask = async () => (await must(admin.from("tasks").insert({ ref: REF, title: TASK, owner_id: stf.id, assigned_by: ldr.id, business: "icharge", due_at: D0, status: "todo", assign_state: "accepted",
  acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null }).select("id")))[0];
const notices = (taskId) => must(admin.from("notifications").select("profile_id, kind, title, body").eq("entity_id", taskId).eq("kind", "task_due_changed"));
const dueOf = async (taskId) => (await must(admin.from("tasks").select("due_at").eq("id", taskId)))[0].due_at;

await clean();
const before = await real();
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  const task = await makeTask();
  await must(admin.from("notifications").insert({ profile_id: ldr.id, kind: "task_due_changed", title: "TEST notice", body: null, url: `/tasks/${task.id}`, entity: "task", entity_id: task.id, urgent: false }).select("id"));
  check("trial: the made-up task and its notice are there", (await must(admin.from("tasks").select("id").eq("ref", REF))).length === 1 && (await notices(task.id)).length === 1);
  await clean();
  check("trial: the clean-up removed the task and its notice", (await must(admin.from("tasks").select("id").eq("ref", REF))).length === 0 && (await notices(task.id)).length === 0);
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
    const fold = "[data-due-fold]", form = "[data-due-form]", box = `${form} input[name=due_at]`, shown = "[data-task-due]";
    try {
      const task = await makeTask();
      const page = `/tasks/${task.id}`;

      // ── Test Staff, the task's owner ──
      await openExact(pS, page, shown);
      check(`${W} owner: "Change due date" is there, once, and closed`, await pS.locator(fold).count() === 1 && !(await pS.locator(fold).evaluate((d) => d.open)));
      check(`${W} owner: still no "Edit task" (the rest of the task is not theirs to edit)`, await pS.locator("main input[name=title]").count() === 0);
      await pS.locator(`${fold} > summary`).click();           // open the fold, then read inside it (LESSONS L-044)
      await pS.waitForSelector(box);
      check(`${W} owner: the box starts with the task's own due date`, same(`${await pS.inputValue(box)}:00+08:00`, D0), await pS.inputValue(box));
      const help = (await seenText(pS, `${form} p`)).join(" ");
      check(`${W} owner: the help line names who will be told`, help.includes(who[ldr.id]), help.replace(who[ldr.id], "<Test Leader>"));
      // the card that holds the fold; only what is shown is measured (the form's hidden id box has no place on the page, L-044)
      const out = await outsideOf(pS, `${form} input, ${form} button, ${form} p, ${form} label`, "section:has([data-due-fold])");
      const fit = await pS.locator(form).evaluate((el) => ({ button: [...el.querySelectorAll("button")].every((x) => x.scrollWidth <= x.clientWidth + 1), sideways: document.documentElement.scrollWidth > innerWidth + 1 }));
      check(`${W} owner: the box, help line and button stay inside the card, nothing scrolls sideways`, out.length === 0 && fit.button && !fit.sideways, `${out.join()} ${JSON.stringify(fit)}`);
      await shot(pS, "due-open");
      await pS.fill(box, TYPED);
      const saved = await clickAndWaitResult(pS, `${form} button`);
      check(`${W} owner: the save answers "due date changed"`, saved.get("ok") === "due" && !saved.get("error"), saved.toString());
      check(`${W} owner: the page itself shows the result without a reload`, await redrawn(pS));
      await pS.waitForFunction(([q, d]) => new Date(document.querySelector(q)?.dataset.taskDue ?? 0).getTime() === new Date(d).getTime(), [shown, D1]);
      check(`${W} owner: the Due line on the page is the new date`, same(await pS.locator(shown).getAttribute("data-task-due"), D1));
      check(`${W} the new date is saved (typed 15 Jan 2027, 2:30 pm Manila)`, same(await dueOf(task.id), D1), await dueOf(task.id));
      let n = await notices(task.id);
      check(`${W} one notice, to the one who assigned it, naming the owner`, n.length === 1 && n[0].profile_id === ldr.id && n[0].title === `Due date changed: ${TASK}` && (n[0].body ?? "").startsWith(`${who[stf.id]} moved it from `), `${n.length} / ${(n[0]?.body ?? "").replace(who[stf.id], "<Test Staff>")}`);
      const hist = await must(admin.from("task_history").select("old_value, new_value, actor_id").eq("task_id", task.id).eq("field", "due_at"));
      check(`${W} the history keeps the old and the new date, and who changed it`, hist.length === 1 && same(hist[0].old_value, D0) && same(hist[0].new_value, D1) && hist[0].actor_id === stf.id, `${hist.length} lines`);
      await shot(pS, "due-saved");

      // ── the same date saved again: nobody is told a second time ──
      await openExact(pS, page, shown);
      await pS.locator(`${fold} > summary`).click();
      await pS.waitForSelector(box);
      check(`${W} owner: the box now starts with the new date`, (await pS.inputValue(box)) === TYPED, await pS.inputValue(box));
      const again = await clickAndWaitResult(pS, `${form} button`);
      check(`${W} the same date again: saved quietly, still one notice and one history line`, again.get("ok") === "due" && (await notices(task.id)).length === 1
        && (await must(admin.from("task_history").select("id").eq("task_id", task.id).eq("field", "due_at"))).length === 1);

      // ── Test Leader, who assigned it: sees the new date; changes dates under "Edit task", so no second control ──
      await openExact(pL, page, shown);
      check(`${W} assigner: sees the new due date`, same(await pL.locator(shown).getAttribute("data-task-due"), D1));
      check(`${W} assigner: no owner's "Change due date" here; "Edit task" has the date box`, await pL.locator(fold).count() === 0 && await pL.locator("main form input[name=title]").count() === 1 && await pL.locator("main form:has(input[name=title]) input[name=due_at]").count() === 1);

      // ── a closed task: the owner can no longer move the date ──
      await must(admin.from("tasks").update({ status: "done", completion_note: "TEST finished", completed_at: iso(Date.now()) }).eq("id", task.id).select("id"));
      await openExact(pS, page, shown);
      check(`${W} owner, task done: "Change due date" is gone`, await pS.locator(fold).count() === 0);

      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join(","));
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await outS(); await outL(); await ctxS.close(); await ctxL.close(); await clean(); console.log(`${W} made-up task and its notices removed`); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (tasks, notifications)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
