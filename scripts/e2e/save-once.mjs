// Builder screen test for version 1.0.28 (owner's report, 17 Dec 2026: on a slow connection one internal note on a customer service
// case was saved three times). A save must be sent once, however often its button is pressed while it is on its way:
//   - the form itself takes no second press (SaveForm) and dims its buttons meanwhile,
//   - a case message that still arrives twice is saved once (one-time key in the database),
//   - after the save the reply box is empty again, and the next message saves as usual (the form is not stuck).
// Tried on two forms: the message form of a customer service case and the comment form of a task.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/save-once.mjs
// Signs in as TEST-CS only (ask the owner before switching it on).
// Its made-up data: one case (number -9701) and one task (number -9702), both owned by Test CS, so no real number is used up
// (LESSONS L-037) and no real person is told anything. Each pass removes them before the next (L-044).
// CLEAN_TRIAL=1 needs no sign-in: it proves the set-up, every look-up of the timed run and the clean-up (L-017).
// The page hooks it uses are in the old pages too, so the test can be watched failing on the old version.
import { execFileSync } from "child_process";
import { admin, chromium, openExact, redrawn, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const cs = await testAccount("TEST-CS");
const CASE = -9701, TASK = -9702, SLOW = 1500;
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
// The case type comes from the table itself, never from memory (LESSONS L-017).
const TYPE = (await must(admin.from("cs_case_types").select("code, fix_minutes").order("fix_minutes", { ascending: false }).limit(1)))[0].code;
// every row names every field the table needs (LESSONS L-017)
const caseRow = () => ({ ref: CASE, channel: "hotline", customer_name: "TEST customer", customer_mobile: null, customer_uid: null, order_no: null, kiosk_id: null, location: null, amount: null, business: "icharge",
  type_code: TYPE, status: "open", owner_id: cs.id, issue_id: null, created_at: iso(Date.now()), first_reply_at: null, solved_at: null, waiting_since: null });
const taskRow = () => ({ ref: TASK, title: "TEST save once", owner_id: cs.id, assigned_by: cs.id, business: "icharge", due_at: iso(now + 5 * DAY), status: "todo", assign_state: "accepted",
  acknowledged_at: iso(Date.now()), created_at: iso(Date.now()), updated_at: iso(Date.now()), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null });
const caseId = async () => (await must(admin.from("cs_cases").select("id").eq("ref", CASE)))[0]?.id ?? null;
const taskId = async () => (await must(admin.from("tasks").select("id").eq("ref", TASK)))[0]?.id ?? null;
const setUp = async () => {
  await must(admin.from("cs_cases").insert(caseRow()).select("id"));
  await must(admin.from("tasks").insert(taskRow()).select("id"));
  return { kase: await caseId(), task: await taskId() };
};
// The trail of a case is locked against deletion (a rule of the app), so the made-up case goes through the builder's clean-up script.
const clean = async () => {
  if (await caseId()) console.log(execFileSync("bash", [new URL("./clean-test-cases.sh", import.meta.url).pathname, String(CASE)], { encoding: "utf8" }).trim());
  if (await caseId()) throw new Error("The made-up case is still there.");
  const t = await taskId();
  if (t) {
    await must(admin.from("notifications").delete().eq("entity_id", t).select("id"));
    await must(admin.from("reminder_log").delete().eq("entity_id", t).select("entity_id"));
    await must(admin.from("tasks").delete().eq("id", t).select("id"));
  }
  if (await taskId()) throw new Error("The made-up task is still there.");
};
const notes = async (kase, text) => count(admin.from("cs_case_events").select("id", { count: "exact", head: true }).eq("case_id", kase).eq("kind", "note").eq("text", text));
const comments = async (task, body) => count(admin.from("task_comments").select("id", { count: "exact", head: true }).eq("task_id", task).eq("body", body));
const others = async (task) => count(admin.from("notifications").select("id", { count: "exact", head: true }).eq("entity_id", task).neq("profile_id", cs.id));
// What Test CS owns. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  cases: await count(admin.from("cs_cases").select("id", { count: "exact", head: true }).eq("owner_id", cs.id)),
  trail: await count(admin.from("cs_case_events").select("id", { count: "exact", head: true }).eq("actor_id", cs.id)),
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("owner_id", cs.id)),
  comments: await count(admin.from("task_comments").select("id", { count: "exact", head: true }).eq("author_id", cs.id)),
});

await clean();
const before = await real(), stoodTasks = await standing("tasks"), stoodTrail = await standing("cs_case_events", "id", "text");
console.log("before:", JSON.stringify(before), "| case type:", TYPE);

if (process.env.CLEAN_TRIAL) {
  const { kase, task } = await setUp();
  check("trial: the made-up case and task are there, owned by Test CS", !!kase && !!task);
  // Every look-up the timed run does outside the browser is run here once too (L-017).
  await must(admin.from("cs_case_events").insert({ case_id: kase, actor_id: cs.id, kind: "note", text: "TEST trial note" }).select("id"));
  await must(admin.from("task_comments").insert({ task_id: task, author_id: cs.id, body: "TEST trial comment", mentions: [] }).select("id"));
  check("trial: every look-up of the timed run works without a sign-in (notes, comments, notices to others)",
    (await notes(kase, "TEST trial note")) === 1 && (await comments(task, "TEST trial comment")) === 1 && (await others(task)) === 0);
  await clean();
  const after = await real();
  check("trial: the clean-up leaves nothing behind (case with its trail line, task with its comment)", JSON.stringify(after) === JSON.stringify(before) && sinceThen(stoodTasks, await standing("tasks")).changed === 0
    && sinceThen(stoodTrail, await standing("cs_case_events", "id", "text")).changed === 0, JSON.stringify(after));
  console.log(bad ? `TRIAL FAILED (${bad})` : "TRIAL PASS");
  process.exit(bad ? 1 : 0);
}

const CASE_FORM = "form:has(button[name=kind][value=note])", NOTE_BTN = `${CASE_FORM} button[name=kind][value=note]`, CASE_BOX = `${CASE_FORM} textarea[name=text]`;
const TASK_FORM = "form:has(> textarea[name=body])", TASK_BTN = `${TASK_FORM} button`, TASK_BOX = `${TASK_FORM} textarea[name=body]`;

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const tag = `${W}`;
    const { kase, task } = await setUp();
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    const out = await signIn(ctx, pg, cs);
    // Every save of the page is held back for a moment, as on a slow connection, and counted.
    let sends = 0, last = null, slow = true;
    await ctx.route("**/*", async (route) => {
      const r = route.request();
      if (r.method() !== "POST" || !r.headers()["next-action"]) return route.continue();
      sends++; last = r;
      if (slow) await new Promise((done) => setTimeout(done, SLOW));
      await route.continue();
    });
    const saved = () => pg.waitForResponse((r) => r.request().method() === "POST" && r.headers()["x-action-redirect"] !== undefined, { timeout: 30000 });
    /** Press a button three times in one go, then twice more a moment later, while the first save is still on its way. */
    const hammer = async (button, form) => {
      await pg.evaluate((sel) => { const el = document.querySelector(sel); el.click(); el.click(); el.click(); }, button);
      await pg.waitForTimeout(300);
      const during = await pg.evaluate(([f, bt]) => ({ sending: document.querySelector(f)?.hasAttribute("data-sending") ?? false, press: getComputedStyle(document.querySelector(bt)).pointerEvents,
        dim: Number(getComputedStyle(document.querySelector(bt)).opacity) }), [form, button]);
      await pg.evaluate((sel) => { const el = document.querySelector(sel); el.click(); el.click(); }, button);
      return during;
    };
    try {
      // ---- the message form of a customer service case
      await openExact(pg, `/cs/${kase}`, NOTE_BTN);
      const key1 = await pg.locator(`${CASE_FORM} input[name=send_key]`).getAttribute("value").catch(() => null);
      const N1 = `TEST note one ${W}`, N2 = `TEST note two ${W}`;
      await pg.fill(CASE_BOX, N1);
      sends = 0;
      let answer = saved();
      const d1 = await hammer(NOTE_BTN, CASE_FORM);
      await answer;
      // A second send would be held back as long as the first was, so "none followed" can only be seen after that time has passed.
      // (Without this wait the line passed on the old version too: its other four sends were still waiting their turn.)
      await pg.waitForTimeout(SLOW + 800);
      check(`${tag} case note: five presses while the save is on its way send the form once`, sends === 1, `sends ${sends}`);
      check(`${tag} case note: while it is on its way the form says so, and its buttons are dimmed and take no press`, d1.sending && d1.press === "none" && d1.dim < 1, JSON.stringify(d1));
      check(`${tag} case note: the page shows the result without a reload`, await redrawn(pg));
      check(`${tag} case note: saved once in the trail`, (await notes(kase, N1)) === 1, `lines ${await notes(kase, N1)}`);
      const shown = await pg.locator("ol li p").evaluateAll((els, text) => els.filter((e) => e.textContent === text && e.getClientRects().length > 0).length, N1);
      check(`${tag} case note: shown once on the page`, shown === 1, `shown ${shown}`);
      await pg.waitForFunction((f) => !document.querySelector(f)?.hasAttribute("data-sending"), CASE_FORM, { timeout: 10000 }).catch(() => {});
      const after1 = await pg.evaluate(([f, box, bt]) => ({ sending: document.querySelector(f).hasAttribute("data-sending"), text: document.querySelector(box).value, press: getComputedStyle(document.querySelector(bt)).pointerEvents }), [CASE_FORM, CASE_BOX, NOTE_BTN]);
      check(`${tag} case note: after the save the box is empty and the buttons work again`, !after1.sending && after1.text === "" && after1.press !== "none", JSON.stringify(after1));
      const key2 = await pg.locator(`${CASE_FORM} input[name=send_key]`).getAttribute("value").catch(() => null);
      check(`${tag} case note: the form carries a one-time key, and a new one after the save`, /^[0-9a-f-]{36}$/.test(key1 ?? "") && /^[0-9a-f-]{36}$/.test(key2 ?? "") && key1 !== key2, `${key1?.slice(0, 8)} / ${key2?.slice(0, 8)}`);
      // the next message saves as usual: the form is not stuck
      slow = false; sends = 0;
      await pg.fill(CASE_BOX, N2);
      answer = saved();
      await pg.click(NOTE_BTN);
      await answer;
      check(`${tag} case note: the next note saves as usual, once`, sends === 1 && (await notes(kase, N2)) === 1 && (await notes(kase, N1)) === 1, `sends ${sends}, lines ${await notes(kase, N2)}`);
      // The very same form arriving a second time (a connection that sends again by itself): the database saves nothing more.
      const again = await ctx.request.fetch(last, { maxRedirects: 0 });
      check(`${tag} case note: the same form arriving a second time is answered and saves nothing more`, again.status() < 400 && (await notes(kase, N2)) === 1, `answer ${again.status()}, lines ${await notes(kase, N2)}`);

      // ---- the comment form of a task
      await openExact(pg, `/tasks/${task}`, TASK_BTN);
      const C1 = `TEST comment one ${W}`, C2 = `TEST comment two ${W}`;
      await pg.fill(TASK_BOX, C1);
      slow = true; sends = 0;
      answer = saved();
      const d2 = await hammer(TASK_BTN, TASK_FORM);
      await answer;
      await pg.waitForTimeout(SLOW + 800);
      check(`${tag} task comment: five presses while the save is on its way send the form once`, sends === 1, `sends ${sends}`);
      check(`${tag} task comment: while it is on its way the form says so, and its button is dimmed and takes no press`, d2.sending && d2.press === "none" && d2.dim < 1, JSON.stringify(d2));
      check(`${tag} task comment: the page shows the result without a reload`, await redrawn(pg));
      check(`${tag} task comment: saved once`, (await comments(task, C1)) === 1, `comments ${await comments(task, C1)}`);
      await pg.waitForFunction((f) => !document.querySelector(f)?.hasAttribute("data-sending"), TASK_FORM, { timeout: 10000 }).catch(() => {});
      const after2 = await pg.evaluate(([f, box]) => ({ sending: document.querySelector(f).hasAttribute("data-sending"), text: document.querySelector(box).value }), [TASK_FORM, TASK_BOX]);
      check(`${tag} task comment: after the save the box is empty and the form is free again`, !after2.sending && after2.text === "", JSON.stringify(after2));
      slow = false; sends = 0;
      await pg.fill(TASK_BOX, C2);
      answer = saved();
      await pg.click(TASK_BTN);
      await answer;
      check(`${tag} task comment: the next comment saves as usual, once`, sends === 1 && (await comments(task, C2)) === 1, `sends ${sends}, comments ${await comments(task, C2)}`);
      check(`${tag} no real person was told anything about the made-up task`, (await others(task)) === 0, `notices ${await others(task)}`);
      check(`${tag} no page error`, errors.length === 0, errors.join(" | "));
    } finally {
      await out();
      await ctx.close();
      await clean();   // each pass removes what it made before the next starts (L-044)
    }
  }
} finally {
  await b.close();
  await clean();
}
const after = await real(), movedTasks = sinceThen(stoodTasks, await standing("tasks")), movedTrail = sinceThen(stoodTrail, await standing("cs_case_events", "id", "text"));
if (movedTasks.changed || movedTrail.changed) console.log(`RUN AGAIN: ${movedTasks.changed} real task(s) and ${movedTrail.changed} real trail line(s) changed while the test ran; nobody can tell from here who did it.`);
else check("what Test CS owns is as before, and no real task or trail line was changed", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
console.log(bad ? `FAILED (${bad})` : "ALL PASS");
process.exit(bad || movedTasks.changed || movedTrail.changed ? 1 : 0);
