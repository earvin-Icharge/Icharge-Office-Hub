// Builder screen test for version 1.0.23 (owner's request of 16 Dec 2026): the Calendar switch "Colour tasks by status" shows each task
// as new, ongoing, overdue or done, in its own colour; with the switch off the Calendar is as before (open tasks only, one colour).
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/calendar-colours.mjs
// Signs in as TEST-STF only (ask the owner before switching it on).
// Its made-up data: 5 tasks (numbers -9611 to -9615, so no real task number is used up, LESSONS L-037), owned by TEST-STF.
// NOBODY REAL IS TOLD: the test presses only the Calendar switch. The late task is one day late (no escalation yet), the finished one
// needs no approval, and the three open ones are due on a far day (10 Feb 2029), a day with nothing real on it, so the Calendar's
// "first three of a day" shows exactly them. Each pass removes what it made (L-044). CLEAN_TRIAL=1 needs no sign-in (L-017).
import { admin, chromium, openExact, outsideOf, seenText, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const stf = await testAccount("TEST-STF");
const REFS = { N: -9611, W: -9612, P: -9613, O: -9614, D: -9615 };
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
const manilaDay = (ms) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const YESTERDAY = manilaDay(now - DAY), FAR = "2029-02-10";
const at = (day, hour) => `${day}T${hour}:00:00+08:00`;
// every row names every field the table needs (LESSONS L-017): a waiting task says what it waits on, a done task has its note
const task = (ref, title, more = {}) => ({ ref, title, owner_id: stf.id, assigned_by: stf.id, business: "icharge", due_at: at(FAR, "09"), status: "todo", assign_state: "accepted",
  acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null, ...more });
const TASKS = [
  task(REFS.N, "TEST colour N new"),
  task(REFS.W, "TEST colour W waiting", { status: "waiting", waiting_on: "TEST a reply", due_at: at(FAR, "10") }),
  task(REFS.P, "TEST colour P in progress", { status: "in_progress", due_at: at(FAR, "11") }),
  task(REFS.O, "TEST colour O late", { due_at: at(YESTERDAY, "12") }),
  task(REFS.D, "TEST colour D done", { status: "done", completion_note: "TEST finished", completed_at: iso(now), due_at: at(YESTERDAY, "13") }),
];
const WANT = { N: "new", W: "ongoing", P: "ongoing", O: "overdue", D: "done" };
// the checked colours (src/app/(app)/calendar/page.tsx): chips, and the small dots of the phone view
const CHIP = { new: "rgb(191, 219, 254)", ongoing: "rgb(29, 78, 216)", overdue: "rgb(185, 28, 28)", done: "rgb(134, 239, 172)" };
const DOT = { new: "rgb(96, 165, 250)", ongoing: "rgb(30, 58, 138)", overdue: "rgb(220, 38, 38)", done: "rgb(74, 222, 128)" };
const ALL = Object.values(REFS);
const ids = async () => Object.fromEntries((await must(admin.from("tasks").select("id, ref").in("ref", ALL))).map((t) => [t.ref, t.id]));
const clean = async () => {
  const mine = Object.values(await ids());
  if (!mine.length) return;
  await must(admin.from("notifications").delete().in("entity_id", mine).select("id"));
  await must(admin.from("reminder_log").delete().in("entity_id", mine).select("entity_id"));
  await must(admin.from("tasks").delete().in("id", mine).select("id"));
};
// What Test Staff owns. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("owner_id", stf.id)),
  comments: await count(admin.from("task_comments").select("id", { count: "exact", head: true }).eq("author_id", stf.id)),
});
const others = async () => count(admin.from("notifications").select("id", { count: "exact", head: true }).in("entity_id", Object.values(await ids())).neq("profile_id", stf.id));

await clean();
const before = await real(), stood = await standing("tasks");   // the real tasks that stand now must stand unchanged at the end
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  await must(admin.from("tasks").insert(TASKS).select("id"));
  const id = await ids();
  await must(admin.from("notifications").insert({ profile_id: stf.id, kind: "task_accepted", title: "TEST notice", body: null, url: `/tasks/${id[REFS.O]}`, entity: "task", entity_id: id[REFS.O], urgent: false }).select("id"));
  check("trial: the five made-up tasks and a notice are there", Object.keys(id).length === 5 && (await must(admin.from("notifications").select("id").eq("entity_id", id[REFS.O]))).length === 1);
  await clean();
  check("trial: the clean-up removed them", Object.keys(await ids()).length === 0 && (await must(admin.from("notifications").select("id").eq("entity_id", id[REFS.O]))).length === 0);
  const after = await real();
  check("trial: nothing of the test is left (what Test Staff owns is as before)", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = [], dialogs = [];
    pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); });
    const out = await signIn(ctx, pg, stf);
    const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png`, fullPage: true }); };
    const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const bg = (sel) => pg.locator(sel).evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    const day = (d) => `/calendar?m=${d.slice(0, 7)}&d=${d}`;
    const cell = (d) => `main a[href="${day(d)}"]`;
    try {
      await must(admin.from("tasks").insert(TASKS).select("id"));
      const id = await ids();
      const row = (k) => `[data-day-panel] li:has(a[href="/tasks/${id[REFS[k]]}"])`;
      const flip = async (to) => { await pg.click("form[data-status-switch] button[role=switch]"); await pg.waitForSelector(`form[data-status-switch="${to}"]`); };

      // ── switch off (the start for everybody): as before, open tasks only, no status colours ──
      await openExact(pg, day(YESTERDAY), "form[data-status-switch]");
      check(`${W} the switch starts off; the key shows no status colours`, (await pg.locator("form[data-status-switch]").getAttribute("data-status-switch")) === "off" && (await pg.locator("form[data-status-switch] button[role=switch]").getAttribute("aria-checked")) === "false" && await pg.locator("[data-look-legend]").count() === 0);
      check(`${W} off: the late task is listed without a status, the finished task is not listed (as before)`, await pg.locator(row("O")).count() === 1 && await pg.locator(`${row("O")} [data-day-look]`).count() === 0 && await pg.locator(row("D")).count() === 0);
      check(`${W} off: the switch stays inside the page`, (await outsideOf(pg, "form[data-status-switch] button", "main")).length === 0 && !(await sideways()));
      await shot("calendar-off");

      // ── switch on: back on the same day; key, help and four statuses ──
      await flip("on");
      const where = new URL(pg.url());
      check(`${W} on: the page comes back to the same day`, where.pathname === "/calendar" && where.searchParams.get("d") === YESTERDAY, where.search);
      const key = await pg.locator("[data-look-legend]").evaluateAll((els) => els.map((e) => e.getAttribute("data-look-legend")).join());
      check(`${W} on: the key names the four statuses, each with words`, key === "new,ongoing,overdue,done" && (await seenText(pg, "[data-look-legend]")).every((x) => x.trim().length > 2), key);
      const keyDots = (await bg("[data-look-legend] span")).join(" / ");
      check(`${W} on: the key's four colours are the checked ones`, keyDots === [DOT.new, DOT.ongoing, DOT.overdue, DOT.done].join(" / "), keyDots);
      check(`${W} on: a line explains the statuses; switch, line and key stay inside the page`, (await seenText(pg, "[data-status-help]")).join().length > 40 && (await outsideOf(pg, "form[data-status-switch] button, [data-status-help], [data-look-legend]", "main")).length === 0 && !(await sideways()));
      const late = await pg.locator(`${row("O")} [data-day-look]`).getAttribute("data-day-look"), done = await pg.locator(`${row("D")} [data-day-look]`).getAttribute("data-day-look");
      check(`${W} on, yesterday: the late task reads "overdue" and the finished task is now listed as "done"`, late === WANT.O && done === WANT.D, `${late} / ${done}`);
      const dayBg = [(await bg(`${row("O")} [data-day-look]`))[0], (await bg(`${row("D")} [data-day-look]`))[0]].join(" / ");
      check(`${W} on, yesterday: their labels have the overdue and the done colour, and say the status in words`, dayBg === `${CHIP.overdue} / ${CHIP.done}` && (await seenText(pg, `${row("O")} [data-day-look], ${row("D")} [data-day-look]`)).every((x) => x.trim().length > 5), dayBg);
      if (W < 700) {
        const dots = await pg.locator(`${cell(YESTERDAY)} [data-look-dot]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-look-dot")));
        check(`${W} on, phone: yesterday's box has an overdue dot and a done dot`, dots.includes("overdue") && dots.includes("done"), dots.join());
      }
      await shot("calendar-on-yesterday");

      // ── a far day with only the made-up tasks: new, waiting and in progress ──
      await openExact(pg, day(FAR), 'form[data-status-switch="on"]');
      check(`${W} another month: the switch is still on (remembered on this device)`, (await pg.locator("form[data-status-switch] button[role=switch]").getAttribute("aria-checked")) === "true");
      const looks = []; for (const k of ["N", "W", "P"]) looks.push(await pg.locator(`${row(k)} [data-day-look]`).getAttribute("data-day-look"));
      check(`${W} on, far day: new task = new; waiting and in progress = ongoing`, looks.join() === [WANT.N, WANT.W, WANT.P].join(), looks.join());
      if (W < 700) {
        const dots = await pg.locator(`${cell(FAR)} [data-look-dot]`).evaluateAll((els) => els.map((e) => `${e.getAttribute("data-look-dot")}=${getComputedStyle(e).backgroundColor}`).join(" / "));
        check(`${W} on, phone: the day's box has one dot for new and one for ongoing, in the checked colours`, dots === `new=${DOT.new} / ongoing=${DOT.ongoing}`, dots);
      } else {
        const chips = await pg.locator(`${cell(FAR)} [data-look]`).evaluateAll((els) => els.map((e) => `${e.getAttribute("data-look")}=${getComputedStyle(e).backgroundColor}`).join(" / "));
        check(`${W} on, computer: the day's box shows the three tasks as chips in the checked colours`, chips === `new=${CHIP.new} / ongoing=${CHIP.ongoing} / ongoing=${CHIP.ongoing}`, chips);
        check(`${W} on, computer: the chips stay inside the day's box`, (await outsideOf(pg, `${cell(FAR)} [data-look]`, cell(FAR))).length === 0);
      }
      check(`${W} on: nothing scrolls sideways`, !(await sideways()));
      await shot("calendar-on-far");

      // ── switch off again: as before ──
      await flip("off");
      await openExact(pg, day(YESTERDAY), 'form[data-status-switch="off"]');
      check(`${W} off again: no status colours, the finished task is hidden again, nothing is kept on the device`, await pg.locator("[data-look-legend], [data-day-look], [data-look], [data-look-dot]").count() === 0 && await pg.locator(row("D")).count() === 0 && !(await ctx.cookies()).some((c) => c.name === "oh_cal_status"));

      check(`${W} nobody but Test Staff got a notice about the made-up tasks`, (await others()) === 0);
      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join(","));
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await out(); await ctx.close(); await clean(); console.log(`${W} made-up tasks and their notices removed`); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what Test Staff owns is as before (tasks, comments)", JSON.stringify(after) === JSON.stringify(before));
const moved = sinceThen(stood, await standing("tasks"));
if (moved.changed) console.log(`RUN AGAIN: ${moved.changed} real task(s) were changed while the test ran (somebody is working in the app). The test cannot prove in this run that it left them alone.`);
else check("every real task that stood before the test stands unchanged", true, `added by real people meanwhile: ${moved.added}`);
console.log(bad ? `${bad} FAILED` : moved.changed ? "RUN AGAIN" : "ALL PASS");
process.exit(bad ? 1 : moved.changed ? 2 : 0);
